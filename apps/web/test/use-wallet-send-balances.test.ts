import { afterEach, describe, expect, mock, test } from 'bun:test'
import {
	createWalletSendBalancesController,
	selectWalletSendBalancesState,
	type WalletSendBalancesState,
} from '~/hooks/wallet-send/use-wallet-send-balances'
import type {
	WalletTransferConfig,
	WalletTransferConfigResult,
} from '~/lib/config/wallet-transfer.config'
import { TESTNET_USDC_TRUSTLINE_ADDRESS } from '~/lib/constants/escrow'
import { WalletSendHorizonError } from '~/lib/wallet-send/horizon/accounts'
import type { HorizonAccountResponse } from '~/lib/wallet-send/types'

const WALLET_A = 'GBBO453X3XUPUCSEYSLRDA7S4YPUJ7S3NDKCB3W7V3J4K3QY533IQZUE'
const WALLET_B = 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7'

const TESTNET_CONFIG: WalletTransferConfig = {
	networkId: 'testnet',
	networkPassphrase: 'Test SDF Network ; September 2015',
	horizonUrl: 'https://horizon-testnet.stellar.org',
	usdc: { code: 'USDC', issuer: TESTNET_USDC_TRUSTLINE_ADDRESS },
	explorerNetwork: 'testnet',
}

const MAINNET_CONFIG: WalletTransferConfig = {
	...TESTNET_CONFIG,
	networkId: 'mainnet',
	networkPassphrase: 'Public Global Stellar Network ; September 2015',
	horizonUrl: 'https://horizon.stellar.org',
	explorerNetwork: 'mainnet',
}

const TESTNET_OK: WalletTransferConfigResult = { ok: true, config: TESTNET_CONFIG }
const MAINNET_OK: WalletTransferConfigResult = { ok: true, config: MAINNET_CONFIG }

// subentry_count 0 reserves 1 XLM, so a native balance of N leaves N - 1 available.
const accountWith = (address: string, xlm: string, usdc = '5'): HorizonAccountResponse => ({
	id: address,
	account_id: address,
	sequence: '1',
	subentry_count: 0,
	balances: [
		{ asset_type: 'native', balance: xlm, selling_liabilities: '0' },
		{
			asset_type: 'credit_alphanum4',
			asset_code: 'USDC',
			asset_issuer: TESTNET_USDC_TRUSTLINE_ADDRESS,
			balance: usdc,
			limit: '1000000',
			is_authorized: true,
			selling_liabilities: '0',
		},
	],
})

type Deferred<T> = {
	promise: Promise<T>
	resolve: (value: T) => void
	reject: (reason: unknown) => void
}

const createDeferred = <T>(): Deferred<T> => {
	let resolve!: (value: T) => void
	let reject!: (reason: unknown) => void
	const promise = new Promise<T>((onResolve, onReject) => {
		resolve = onResolve
		reject = onReject
	})
	return { promise, resolve, reject }
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

type HorizonCall = {
	networkId: string
	address: string
	deferred: Deferred<HorizonAccountResponse>
}

// Every test must leave the shared in-flight map empty for the next one.
const outstanding: Deferred<HorizonAccountResponse>[] = []

afterEach(async () => {
	for (const deferred of outstanding.splice(0)) {
		deferred.reject(new Error('test cleanup'))
	}
	await flush()
})

const createHorizonMock = () => {
	const calls: HorizonCall[] = []
	const loadAccount = mock((config: WalletTransferConfig, address: string) => {
		const deferred = createDeferred<HorizonAccountResponse>()
		calls.push({ networkId: config.networkId, address, deferred })
		outstanding.push(deferred)
		return deferred.promise
	})
	return { calls, loadAccount }
}

type HorizonMock = ReturnType<typeof createHorizonMock>

const createHarness = (
	horizon: HorizonMock,
	configResult: WalletTransferConfigResult = TESTNET_OK,
) => {
	const states: WalletSendBalancesState[] = []
	const controller = createWalletSendBalancesController({
		configResult,
		onChange: (state) => {
			states.push(state)
		},
		loadAccount: horizon.loadAccount,
	})
	const latest = (): WalletSendBalancesState | undefined => states.at(-1)
	return { controller, states, latest }
}

describe('createWalletSendBalancesController', () => {
	test('concurrent refreshes for the same wallet share one Horizon call', async () => {
		const horizon = createHorizonMock()
		const { controller, latest } = createHarness(horizon)

		const initial = controller.setWallet(WALLET_A)
		const first = controller.refresh()
		const second = controller.refresh()

		// The previous hook issued one Horizon call per trigger: three here.
		expect(horizon.loadAccount).toHaveBeenCalledTimes(1)
		expect(latest()).toEqual({ balances: null, isLoading: true, error: null })

		const settled: string[] = []
		void first.then(() => settled.push('first'))
		void second.then(() => settled.push('second'))
		await flush()
		expect(settled).toEqual([])

		horizon.calls[0].deferred.resolve(accountWith(WALLET_A, '11'))
		await Promise.all([initial, first, second])
		await flush()
		expect(settled.sort()).toEqual(['first', 'second'])

		expect(horizon.loadAccount).toHaveBeenCalledTimes(1)
		expect(latest()?.isLoading).toBe(false)
		expect(latest()?.balances?.XLM.available).toBe('10')

		const third = controller.refresh()
		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)
		expect(latest()?.isLoading).toBe(true)
		expect(latest()?.balances?.XLM.available).toBe('10')

		horizon.calls[1].deferred.resolve(accountWith(WALLET_A, '31'))
		await third

		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)
		expect(latest()).toMatchObject({ isLoading: false, error: null })
		expect(latest()?.balances?.XLM.available).toBe('30')
	})

	test('two hook instances on the same network and wallet share one Horizon call', async () => {
		const horizon = createHorizonMock()
		const first = createHarness(horizon)
		const second = createHarness(horizon)

		const loads = [first.controller.setWallet(WALLET_A), second.controller.setWallet(WALLET_A)]
		expect(horizon.loadAccount).toHaveBeenCalledTimes(1)

		horizon.calls[0].deferred.resolve(accountWith(WALLET_A, '11'))
		await Promise.all(loads)

		expect(horizon.loadAccount).toHaveBeenCalledTimes(1)
		expect(first.latest()?.balances?.XLM.available).toBe('10')
		expect(second.latest()?.balances?.XLM.available).toBe('10')
	})

	test('different wallets or networks do not share Horizon calls', async () => {
		const horizon = createHorizonMock()
		const testnetA = createHarness(horizon)
		const testnetB = createHarness(horizon)
		const mainnetA = createHarness(horizon, MAINNET_OK)

		const loads = [
			testnetA.controller.setWallet(WALLET_A),
			testnetB.controller.setWallet(WALLET_B),
			mainnetA.controller.setWallet(WALLET_A),
		]
		expect(horizon.loadAccount).toHaveBeenCalledTimes(3)
		expect(horizon.calls.map(({ networkId, address }) => `${networkId}:${address}`)).toEqual([
			`testnet:${WALLET_A}`,
			`testnet:${WALLET_B}`,
			`mainnet:${WALLET_A}`,
		])

		horizon.calls[0].deferred.resolve(accountWith(WALLET_A, '11'))
		horizon.calls[1].deferred.resolve(accountWith(WALLET_B, '21'))
		horizon.calls[2].deferred.resolve(accountWith(WALLET_A, '41'))
		await Promise.all(loads)

		expect(testnetA.latest()?.balances?.XLM.available).toBe('10')
		expect(testnetB.latest()?.balances?.XLM.available).toBe('20')
		expect(mainnetA.latest()?.balances?.XLM.available).toBe('40')
	})

	test('switching A to B ignores A when it resolves last', async () => {
		const horizon = createHorizonMock()
		const { controller, states, latest } = createHarness(horizon)

		const loadA = controller.setWallet(WALLET_A)
		const loadB = controller.setWallet(WALLET_B)
		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)
		expect(latest()).toEqual({ balances: null, isLoading: true, error: null })

		horizon.calls[1].deferred.resolve(accountWith(WALLET_B, '21'))
		await loadB
		expect(latest()).toMatchObject({ isLoading: false, error: null })
		expect(latest()?.balances?.XLM.available).toBe('20')

		const publishedBeforeA = states.length
		horizon.calls[0].deferred.resolve(accountWith(WALLET_A, '11'))
		await loadA
		await flush()

		expect(states.length).toBe(publishedBeforeA)
		expect(latest()?.balances?.XLM.available).toBe('20')
		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)
	})

	test('switching A to B ignores A when it rejects last', async () => {
		const horizon = createHorizonMock()
		const { controller, states, latest } = createHarness(horizon)

		const loadA = controller.setWallet(WALLET_A)
		const loadB = controller.setWallet(WALLET_B)

		horizon.calls[1].deferred.resolve(accountWith(WALLET_B, '21'))
		await loadB

		const publishedBeforeA = states.length
		horizon.calls[0].deferred.reject(
			new WalletSendHorizonError('Horizon exploded for A.', 'network_error'),
		)
		await loadA
		await flush()

		expect(states.length).toBe(publishedBeforeA)
		expect(latest()).toMatchObject({ isLoading: false, error: null })
		expect(latest()?.balances?.XLM.available).toBe('20')
	})

	test('A resolving first while B is pending keeps B loading without A balances', async () => {
		const horizon = createHorizonMock()
		const { controller, latest } = createHarness(horizon)

		const loadA = controller.setWallet(WALLET_A)
		const loadB = controller.setWallet(WALLET_B)

		horizon.calls[0].deferred.resolve(accountWith(WALLET_A, '11'))
		await loadA
		await flush()

		expect(latest()).toEqual({ balances: null, isLoading: true, error: null })

		horizon.calls[1].deferred.resolve(accountWith(WALLET_B, '21'))
		await loadB
		expect(latest()?.isLoading).toBe(false)
		expect(latest()?.balances?.XLM.available).toBe('20')
		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)
	})

	test('switching wallets clears the previous wallet balances immediately', async () => {
		const horizon = createHorizonMock()
		const { controller, latest } = createHarness(horizon)

		const loadA = controller.setWallet(WALLET_A)
		horizon.calls[0].deferred.resolve(accountWith(WALLET_A, '11'))
		await loadA
		expect(latest()?.balances?.XLM.available).toBe('10')

		const loadB = controller.setWallet(WALLET_B)
		expect(latest()).toEqual({ balances: null, isLoading: true, error: null })

		horizon.calls[1].deferred.resolve(accountWith(WALLET_B, '21'))
		await loadB
		expect(latest()?.balances?.XLM.available).toBe('20')
	})

	test('disconnecting while a load is pending clears state and ignores the late result', async () => {
		const horizon = createHorizonMock()
		const { controller, states, latest } = createHarness(horizon)

		const loadA = controller.setWallet(WALLET_A)
		expect(horizon.loadAccount).toHaveBeenCalledTimes(1)

		await controller.setWallet(null)
		expect(latest()).toEqual({ balances: null, isLoading: false, error: null })

		const publishedAfterDisconnect = states.length
		horizon.calls[0].deferred.resolve(accountWith(WALLET_A, '11'))
		await loadA
		await flush()

		expect(states.length).toBe(publishedAfterDisconnect)
		expect(latest()).toEqual({ balances: null, isLoading: false, error: null })
		expect(horizon.loadAccount).toHaveBeenCalledTimes(1)

		await controller.refresh()
		expect(horizon.loadAccount).toHaveBeenCalledTimes(1)
	})

	test('a failed load reports the Horizon error and a retry makes a fresh call', async () => {
		const horizon = createHorizonMock()
		const { controller, latest } = createHarness(horizon)

		const failing = controller.setWallet(WALLET_A)
		horizon.calls[0].deferred.reject(
			new WalletSendHorizonError('Unable to reach Horizon.', 'network_error'),
		)
		await failing

		expect(horizon.loadAccount).toHaveBeenCalledTimes(1)
		expect(latest()).toEqual({
			balances: null,
			isLoading: false,
			error: 'Unable to reach Horizon.',
		})

		const retry = controller.refresh()
		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)
		expect(latest()).toEqual({ balances: null, isLoading: true, error: null })

		horizon.calls[1].deferred.resolve(accountWith(WALLET_A, '11'))
		await retry

		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)
		expect(latest()).toMatchObject({ isLoading: false, error: null })
		expect(latest()?.balances?.XLM.available).toBe('10')
	})

	test('an unexpected failure reports the generic message and refresh still resolves', async () => {
		const horizon = createHorizonMock()
		const { controller, latest } = createHarness(horizon)

		const failing = controller.setWallet(WALLET_A)
		horizon.calls[0].deferred.reject(new TypeError('socket hang up'))

		await expect(failing).resolves.toBeUndefined()
		expect(latest()).toEqual({
			balances: null,
			isLoading: false,
			error: 'Unable to load wallet balances.',
		})
	})

	test('a failed shared request is not reused by the next refresh', async () => {
		const horizon = createHorizonMock()
		const first = createHarness(horizon)
		const second = createHarness(horizon)

		const loads = [first.controller.setWallet(WALLET_A), second.controller.setWallet(WALLET_A)]
		expect(horizon.loadAccount).toHaveBeenCalledTimes(1)

		horizon.calls[0].deferred.reject(new WalletSendHorizonError('Horizon down.', 'network_error'))
		await Promise.all(loads)
		expect(first.latest()?.error).toBe('Horizon down.')
		expect(second.latest()?.error).toBe('Horizon down.')

		const retry = second.controller.refresh()
		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)
		horizon.calls[1].deferred.resolve(accountWith(WALLET_A, '11'))
		await retry
		expect(second.latest()?.balances?.XLM.available).toBe('10')
	})

	test('disposing while a load is pending stops updates and leaves no unhandled rejection', async () => {
		const unhandled: unknown[] = []
		const onUnhandled = (reason: unknown) => {
			unhandled.push(reason)
		}
		process.on('unhandledRejection', onUnhandled)

		try {
			const horizon = createHorizonMock()
			const resolved = createHarness(horizon)
			const rejected = createHarness(horizon)

			const loadA = resolved.controller.setWallet(WALLET_A)
			const loadB = rejected.controller.setWallet(WALLET_B)
			expect(horizon.loadAccount).toHaveBeenCalledTimes(2)

			resolved.controller.dispose()
			rejected.controller.dispose()
			const publishedA = resolved.states.length
			const publishedB = rejected.states.length

			horizon.calls[0].deferred.resolve(accountWith(WALLET_A, '11'))
			horizon.calls[1].deferred.reject(new WalletSendHorizonError('Horizon down.', 'network_error'))
			await Promise.all([loadA, loadB])
			await flush()
			await flush()

			expect(resolved.states.length).toBe(publishedA)
			expect(rejected.states.length).toBe(publishedB)
			expect(unhandled).toEqual([])

			await resolved.controller.refresh()
			await resolved.controller.setWallet(WALLET_B)
			expect(resolved.states.length).toBe(publishedA)
			expect(horizon.loadAccount).toHaveBeenCalledTimes(2)
		} finally {
			process.off('unhandledRejection', onUnhandled)
		}
	})

	test('an invalid config publishes the config error without calling Horizon', async () => {
		const horizon = createHorizonMock()
		const { controller, latest } = createHarness(horizon, {
			ok: false,
			error: 'USDC issuer is not configured for the active network.',
		})

		await controller.setWallet(WALLET_A)
		await controller.refresh()

		expect(horizon.loadAccount).toHaveBeenCalledTimes(0)
		expect(latest()).toEqual({
			balances: null,
			isLoading: false,
			error: 'USDC issuer is not configured for the active network.',
		})
	})

	test('the shared request is released after success and after failure', async () => {
		const horizon = createHorizonMock()
		const first = createHarness(horizon)
		const second = createHarness(horizon)

		const success = first.controller.setWallet(WALLET_A)
		horizon.calls[0].deferred.resolve(accountWith(WALLET_A, '11'))
		await success
		expect(horizon.loadAccount).toHaveBeenCalledTimes(1)

		const afterSuccess = second.controller.setWallet(WALLET_A)
		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)
		horizon.calls[1].deferred.reject(new WalletSendHorizonError('Horizon down.', 'network_error'))
		await afterSuccess

		const afterFailure = first.controller.refresh()
		expect(horizon.loadAccount).toHaveBeenCalledTimes(3)
		horizon.calls[2].deferred.resolve(accountWith(WALLET_A, '21'))
		await afterFailure
		expect(first.latest()?.balances?.XLM.available).toBe('20')
	})
})

describe('selectWalletSendBalancesState', () => {
	const loaded: WalletSendBalancesState = {
		balances: {
			XLM: { available: '10', total: '11' },
			USDC: { available: '5', total: '5' },
		},
		isLoading: false,
		error: null,
	}

	test('returns the published state for the rendered wallet', () => {
		expect(
			selectWalletSendBalancesState({ address: WALLET_A, state: loaded }, WALLET_A, true),
		).toBe(loaded)
	})

	test("hides another wallet's state and reports loading until the switch is published", () => {
		expect(
			selectWalletSendBalancesState({ address: WALLET_A, state: loaded }, WALLET_B, true),
		).toEqual({ balances: null, isLoading: true, error: null })
	})

	test('hides a previous error and clears immediately on disconnect', () => {
		const failed: WalletSendBalancesState = { balances: null, isLoading: false, error: 'boom' }

		expect(
			selectWalletSendBalancesState({ address: WALLET_A, state: failed }, WALLET_B, true),
		).toEqual({
			balances: null,
			isLoading: true,
			error: null,
		})
		expect(selectWalletSendBalancesState({ address: WALLET_A, state: loaded }, null, true)).toEqual(
			{
				balances: null,
				isLoading: false,
				error: null,
			},
		)
	})

	test('does not report loading when the config cannot load balances', () => {
		expect(
			selectWalletSendBalancesState({ address: null, state: loaded }, WALLET_A, false),
		).toEqual({ balances: null, isLoading: false, error: null })
	})
})

describe('fresh refresh', () => {
	test('starts a new Horizon call and ignores the read that was already pending', async () => {
		const horizon = createHorizonMock()
		const { controller, latest } = createHarness(horizon)

		const preSend = controller.setWallet(WALLET_A)
		expect(horizon.loadAccount).toHaveBeenCalledTimes(1)

		const postSend = controller.refresh({ fresh: true })
		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)
		expect(latest()).toEqual({ balances: null, isLoading: true, error: null })

		horizon.calls[1].deferred.resolve(accountWith(WALLET_A, '8'))
		await postSend
		expect(latest()?.isLoading).toBe(false)
		expect(latest()?.balances?.XLM.available).toBe('7')

		// The pre-send snapshot resolves last and must not replace the post-send balances.
		horizon.calls[0].deferred.resolve(accountWith(WALLET_A, '11'))
		await preSend
		await flush()
		expect(latest()?.balances?.XLM.available).toBe('7')
		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)
	})

	test('later default refreshes join the fresh read, also after the older read settles', async () => {
		const horizon = createHorizonMock()
		const first = createHarness(horizon)
		const second = createHarness(horizon)

		void first.controller.setWallet(WALLET_A)
		const fresh = first.controller.refresh({ fresh: true })
		const joined = first.controller.refresh()
		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)

		// The older read settling must not release the fresh read's shared entry.
		horizon.calls[0].deferred.resolve(accountWith(WALLET_A, '11'))
		await flush()
		const other = second.controller.setWallet(WALLET_A)
		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)

		horizon.calls[1].deferred.resolve(accountWith(WALLET_A, '8'))
		await Promise.all([fresh, joined, other])
		expect(first.latest()?.balances?.XLM.available).toBe('7')
		expect(second.latest()?.balances?.XLM.available).toBe('7')

		void first.controller.refresh()
		expect(horizon.loadAccount).toHaveBeenCalledTimes(3)
	})

	test('behaves like a normal refresh when nothing is pending or the wallet is disconnected', async () => {
		const horizon = createHorizonMock()
		const { controller, latest } = createHarness(horizon)

		await controller.refresh({ fresh: true })
		expect(horizon.loadAccount).toHaveBeenCalledTimes(0)
		expect(latest()).toEqual({ balances: null, isLoading: false, error: null })

		const initial = controller.setWallet(WALLET_A)
		horizon.calls[0].deferred.resolve(accountWith(WALLET_A, '11'))
		await initial

		const fresh = controller.refresh({ fresh: true })
		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)
		expect(latest()?.balances?.XLM.available).toBe('10')
		horizon.calls[1].deferred.reject(new Error('offline'))
		await fresh
		expect(latest()).toEqual({
			balances: null,
			isLoading: false,
			error: 'Unable to load wallet balances.',
		})
	})

	test('a controller waiting on the superseded read follows the fresh one', async () => {
		const horizon = createHorizonMock()
		const first = createHarness(horizon)
		const second = createHarness(horizon)

		void first.controller.setWallet(WALLET_A)
		const waiting = second.controller.setWallet(WALLET_A)
		expect(horizon.loadAccount).toHaveBeenCalledTimes(1)

		const fresh = first.controller.refresh({ fresh: true })
		const joined = second.controller.refresh()
		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)

		// The pre-send snapshot settles first and must not be shown by either controller.
		horizon.calls[0].deferred.resolve(accountWith(WALLET_A, '11'))
		await flush()
		expect(first.latest()).toEqual({ balances: null, isLoading: true, error: null })
		expect(second.latest()).toEqual({ balances: null, isLoading: true, error: null })

		horizon.calls[1].deferred.resolve(accountWith(WALLET_A, '8'))
		await Promise.all([fresh, joined, waiting])
		expect(first.latest()?.balances?.XLM.available).toBe('7')
		expect(second.latest()?.balances?.XLM.available).toBe('7')
		expect(second.latest()?.isLoading).toBe(false)
		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)
	})

	test('the superseded read settling last, or failing, does not replace the fresh result', async () => {
		const horizon = createHorizonMock()
		const first = createHarness(horizon)
		const second = createHarness(horizon)

		void first.controller.setWallet(WALLET_A)
		const waiting = second.controller.setWallet(WALLET_A)
		const fresh = first.controller.refresh({ fresh: true })

		horizon.calls[1].deferred.resolve(accountWith(WALLET_A, '8'))
		await fresh
		await flush()
		// The follower does not wait for the older read before showing the fresh balances.
		expect(second.latest()?.balances?.XLM.available).toBe('7')
		expect(second.latest()?.isLoading).toBe(false)

		horizon.calls[0].deferred.reject(new WalletSendHorizonError('Horizon down.', 'network_error'))
		await waiting
		expect(first.latest()?.balances?.XLM.available).toBe('7')
		expect(second.latest()?.balances?.XLM.available).toBe('7')
		expect(second.latest()?.error).toBeNull()
	})

	test('a failed fresh read is reported to every controller that followed it', async () => {
		const horizon = createHorizonMock()
		const first = createHarness(horizon)
		const second = createHarness(horizon)

		void first.controller.setWallet(WALLET_A)
		const waiting = second.controller.setWallet(WALLET_A)
		const fresh = first.controller.refresh({ fresh: true })

		horizon.calls[0].deferred.resolve(accountWith(WALLET_A, '11'))
		horizon.calls[1].deferred.reject(new Error('offline'))
		await Promise.all([fresh, waiting])
		const failed = { balances: null, isLoading: false, error: 'Unable to load wallet balances.' }
		expect(first.latest()).toEqual(failed)
		expect(second.latest()).toEqual(failed)
	})

	test('a refresh bound to another wallet leaves the current wallet read alone', async () => {
		const horizon = createHorizonMock()
		const { controller, latest } = createHarness(horizon)

		const loadA = controller.setWallet(WALLET_A)
		horizon.calls[0].deferred.resolve(accountWith(WALLET_A, '11'))
		await loadA

		// The wallet switches to B while a send from A is still being confirmed.
		const loadB = controller.setWallet(WALLET_B)
		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)

		await controller.refresh({ fresh: true, address: WALLET_A })
		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)
		expect(latest()).toEqual({ balances: null, isLoading: true, error: null })

		horizon.calls[1].deferred.resolve(accountWith(WALLET_B, '4'))
		await loadB
		expect(latest()?.balances?.XLM.available).toBe('3')
	})

	test('a refresh bound to the current wallet still starts a fresh read', async () => {
		const horizon = createHorizonMock()
		const { controller, latest } = createHarness(horizon)

		void controller.setWallet(WALLET_A)
		const fresh = controller.refresh({ fresh: true, address: WALLET_A })
		expect(horizon.loadAccount).toHaveBeenCalledTimes(2)

		horizon.calls[1].deferred.resolve(accountWith(WALLET_A, '8'))
		await fresh
		expect(latest()?.balances?.XLM.available).toBe('7')
	})
})
