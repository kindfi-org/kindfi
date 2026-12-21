'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
	getWalletTransferConfig,
	type WalletTransferConfig,
	type WalletTransferConfigResult,
} from '~/lib/config/wallet-transfer.config'
import { loadHorizonAccount, WalletSendHorizonError } from '~/lib/wallet-send/horizon/accounts'
import { getWalletBalances } from '~/lib/wallet-send/horizon/balances'
import { createHorizonServer } from '~/lib/wallet-send/horizon/client'
import type { HorizonAccountResponse, WalletSendAssetCode } from '~/lib/wallet-send/types'

export interface WalletSendBalancesState {
	balances: Record<WalletSendAssetCode, { available: string; total: string }> | null
	isLoading: boolean
	error: string | null
}

type LoadDisplayAccount = (
	config: WalletTransferConfig,
	address: string,
) => Promise<HorizonAccountResponse>

interface WalletSendBalancesControllerOptions {
	configResult: WalletTransferConfigResult
	onChange: (state: WalletSendBalancesState, address: string | null) => void
	loadAccount?: LoadDisplayAccount
}

export interface WalletSendBalancesRefreshOptions {
	/** Start a new Horizon read instead of joining one that is already in flight. */
	fresh?: boolean
	/** Wallet the caller acted for. The refresh is skipped once the controller targets another one. */
	address?: string | null
}

export interface WalletSendBalancesController {
	setWallet: (address: string | null) => Promise<void>
	refresh: (options?: WalletSendBalancesRefreshOptions) => Promise<void>
	dispose: () => void
}

const INITIAL_STATE: WalletSendBalancesState = { balances: null, isLoading: false, error: null }

const loadDisplayAccountFromHorizon: LoadDisplayAccount = (config, address) =>
	loadHorizonAccount(createHorizonServer(config), address)

interface DisplayRead {
	promise: Promise<HorizonAccountResponse>
	/** Hands the waiters of this read over to the fresh read that replaced it. */
	supersede: (replacement: Promise<HorizonAccountResponse>) => void
}

// Display reads only. Preflight calls loadHorizonAccount directly so it always sees fresh state.
const inFlightDisplayReads = new Map<string, DisplayRead>()

const readDisplayAccount = (
	config: WalletTransferConfig,
	address: string,
	loadAccount: LoadDisplayAccount,
	fresh: boolean,
): Promise<HorizonAccountResponse> => {
	const key = `${config.networkId}:${address}`
	const existing = inFlightDisplayReads.get(key)
	if (existing && !fresh) return existing.promise

	let resolve!: (value: HorizonAccountResponse | Promise<HorizonAccountResponse>) => void
	let reject!: (reason: unknown) => void
	const promise = new Promise<HorizonAccountResponse>((onResolve, onReject) => {
		resolve = onResolve
		reject = onReject
	})
	const read: DisplayRead = { promise, supersede: resolve }
	// A fresh read replaces the shared entry, so later default reads join it rather than the older
	// one, and every controller still waiting on the older one gets the fresh result instead.
	inFlightDisplayReads.set(key, read)
	existing?.supersede(promise)

	// Released on settle so a refresh after completion always makes a fresh call.
	const release = () => {
		if (inFlightDisplayReads.get(key) === read) inFlightDisplayReads.delete(key)
	}
	// Settling is a no-op once the read was superseded, whatever the older call returns.
	;(async () => loadAccount(config, address))().then(
		(account) => {
			release()
			resolve(account)
		},
		(error: unknown) => {
			release()
			reject(error)
		},
	)
	return promise
}

export const createWalletSendBalancesController = ({
	configResult,
	onChange,
	loadAccount = loadDisplayAccountFromHorizon,
}: WalletSendBalancesControllerOptions): WalletSendBalancesController => {
	let state = INITIAL_STATE
	let address: string | null = null
	let requestToken = 0
	let pending: { token: number; promise: Promise<void> } | null = null
	let disposed = false

	const publish = (next: WalletSendBalancesState) => {
		if (disposed) return
		state = next
		onChange(state, address)
	}

	const invalidate = () => {
		requestToken += 1
		pending = null
	}

	const load = (fresh: boolean = false): Promise<void> => {
		if (disposed) return Promise.resolve()

		if (!address || !configResult.ok) {
			invalidate()
			publish({
				balances: null,
				isLoading: false,
				error: configResult.ok ? null : configResult.error,
			})
			return Promise.resolve()
		}

		// A read that started before a send may hold pre-send balances; a fresh load supersedes it.
		if (pending && !fresh) return pending.promise

		const config = configResult.config
		const requestAddress = address
		const token = ++requestToken
		const isCurrent = () => !disposed && token === requestToken

		publish({ balances: state.balances, isLoading: true, error: null })

		const run = async () => {
			try {
				const account = await readDisplayAccount(config, requestAddress, loadAccount, fresh)
				if (!isCurrent()) return
				publish({ balances: getWalletBalances(account, config), isLoading: false, error: null })
			} catch (loadError) {
				if (!isCurrent()) return
				const message =
					loadError instanceof WalletSendHorizonError
						? loadError.message
						: 'Unable to load wallet balances.'
				publish({ balances: null, isLoading: false, error: message })
			} finally {
				if (pending?.token === token) pending = null
			}
		}

		const promise = run()
		pending = { token, promise }
		return promise
	}

	return {
		setWallet: (nextAddress) => {
			if (nextAddress !== address) {
				address = nextAddress
				invalidate()
				// Never show the previous wallet's balances or error under the new one.
				state = INITIAL_STATE
			}
			return load()
		},
		refresh: (options) => {
			// A caller that acted for another wallet must not interrupt the current wallet's read.
			if (options?.address !== undefined && options.address !== address) return Promise.resolve()
			return load(options?.fresh === true)
		},
		dispose: () => {
			disposed = true
			invalidate()
		},
	}
}

export interface WalletSendBalancesSnapshot {
	address: string | null
	state: WalletSendBalancesState
}

// State published for another wallet must not reach the render that follows an address change,
// which happens before the effect that retargets the controller.
export const selectWalletSendBalancesState = (
	snapshot: WalletSendBalancesSnapshot,
	walletAddress: string | null,
	canLoad: boolean,
): WalletSendBalancesState =>
	snapshot.address === walletAddress
		? snapshot.state
		: { balances: null, isLoading: canLoad && walletAddress !== null, error: null }

export const useWalletSendBalances = (walletAddress: string | null) => {
	const [snapshot, setSnapshot] = useState<WalletSendBalancesSnapshot>({
		address: null,
		state: INITIAL_STATE,
	})
	const controllerRef = useRef<WalletSendBalancesController | null>(null)

	const configResult = useMemo(() => getWalletTransferConfig(), [])

	useEffect(() => {
		const controller = createWalletSendBalancesController({
			configResult,
			onChange: (state, address) => setSnapshot({ address, state }),
		})
		controllerRef.current = controller
		return () => {
			controller.dispose()
			if (controllerRef.current === controller) controllerRef.current = null
		}
	}, [configResult])

	useEffect(() => {
		void controllerRef.current?.setWallet(walletAddress)
	}, [walletAddress])

	const refresh = useCallback(async (options?: WalletSendBalancesRefreshOptions): Promise<void> => {
		await controllerRef.current?.refresh(options)
	}, [])

	const state = selectWalletSendBalancesState(snapshot, walletAddress, configResult.ok)

	return {
		balances: state.balances,
		isLoading: state.isLoading,
		error: state.error,
		config: configResult.ok ? configResult.config : null,
		configError: configResult.ok ? null : configResult.error,
		refresh,
	}
}
