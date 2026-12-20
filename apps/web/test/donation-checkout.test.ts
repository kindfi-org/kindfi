import { describe, expect, test } from 'bun:test'
import type { WalletInfo, WalletProvisioning } from '@pollar/core'
import {
	activateDonationWallet,
	assertEmbeddedDonationOutcome,
	DonationAttempt,
	DonationCheckoutError,
	DonationNotSubmittedError,
	prepareDonationCheckout,
	prepareEmbeddedDonation,
	requireDonationAddress,
} from '../lib/donations/donation-checkout'

const address = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF'
const intent = { projectId: 'project-1', amount: 25 }

function fixture({
	existing = false,
	fundingMode = 'DEFERRED',
	states = ['NONE', 'READY'],
}: {
	existing?: boolean
	fundingMode?: 'IMMEDIATE' | 'DEFERRED'
	states?: Array<WalletProvisioning | null>
} = {}) {
	let wallet: WalletInfo | null = existing
		? { custody: 'internal', provider: 'email', address, fundingMode }
		: null
	let creates = 0
	let activations = 0
	let refreshes = 0
	let sessionId = 'session-1'
	const client = {
		ready: async () => {},
		getAuthState: () => ({
			step: 'authenticated',
			verified: true,
			session: { clientSessionId: sessionId },
		}),
		getWallet: () => wallet,
		createWallet: async () => {
			creates++
			wallet = { custody: 'internal', provider: 'email', address, fundingMode }
			return wallet
		},
		refreshWalletState: async () => {
			const state = states[Math.min(refreshes++, states.length - 1)] ?? null
			if (wallet && state) wallet.provisioning = state
			return state
		},
	} as unknown as Parameters<typeof prepareEmbeddedDonation>[0]
	const activate = async (actual: typeof intent) => {
		expect(actual).toEqual(intent)
		activations++
	}
	const run = (assertCurrent = () => {}) =>
		prepareEmbeddedDonation(client, intent, assertCurrent, {
			activate,
			wait: async () => {},
			attempts: 4,
		})
	return {
		client,
		run,
		counts: () => ({ creates, activations, refreshes }),
		setSession: (value: string) => {
			sessionId = value
		},
		setWallet: (value: WalletInfo | null) => {
			wallet = value
		},
	}
}

describe('confirmed embedded donation', () => {
	test('an unauthenticated session does not create or activate a wallet', async () => {
		const f = fixture()
		f.client.getAuthState = () => ({ step: 'idle' })
		await expect(f.run()).rejects.toThrow('Sign in')
		expect(f.counts()).toEqual({ creates: 0, activations: 0, refreshes: 0 })
	})

	test('first deferred donation creates once then activates for the exact donation', async () => {
		const f = fixture()
		expect(await f.run()).toBe(address)
		expect(f.counts()).toEqual({ creates: 1, activations: 1, refreshes: 2 })
		await f.run()
		expect(f.counts()).toEqual({ creates: 1, activations: 1, refreshes: 3 })
	})

	test('repeat donation reuses a ready wallet without creation or activation', async () => {
		const f = fixture({ existing: true, states: ['READY'] })
		expect(await f.run()).toBe(address)
		expect(f.counts()).toEqual({ creates: 0, activations: 0, refreshes: 1 })
	})

	test('immediate funding is re-read after creation without additional activation', async () => {
		const f = fixture({ fundingMode: 'IMMEDIATE', states: ['READY'] })
		await f.run()
		expect(f.counts()).toEqual({ creates: 1, activations: 0, refreshes: 1 })
	})

	test('delayed immediate readiness waits without requesting funding', async () => {
		const f = fixture({ fundingMode: 'IMMEDIATE', states: ['CREATING', 'CREATING', 'READY'] })
		await f.run()
		expect(f.counts()).toEqual({ creates: 1, activations: 0, refreshes: 3 })
	})

	test('delayed activation readiness never repeats activation', async () => {
		const f = fixture({ states: ['NONE', 'NONE', 'CREATING', 'READY'] })
		await f.run()
		expect(f.counts().activations).toBe(1)
	})

	test('readiness timeout preserves the wallet for a later retry', async () => {
		const f = fixture({ states: ['CREATING'] })
		await expect(f.run()).rejects.toThrow('still preparing')
		f.client.refreshWalletState = async () => 'READY'
		await f.run()
		expect(f.counts().creates).toBe(1)
		expect(f.counts().activations).toBe(0)
	})

	test.each([
		null,
		'FAILED',
	] as const)('unknown/failed readiness %s never activates', async (state) => {
		const f = fixture({ existing: true, states: [state] })
		await expect(f.run()).rejects.toThrow('Unable to confirm')
		expect(f.counts().activations).toBe(0)
	})

	test('provider failure is surfaced without activation', async () => {
		const f = fixture()
		f.client.createWallet = async () => {
			throw new Error('provider unavailable')
		}
		await expect(f.run()).rejects.toThrow('provider unavailable')
		expect(f.counts().activations).toBe(0)
	})

	test('cancellation before preparation has no provisioning side effects', async () => {
		const f = fixture()
		await expect(
			f.run(() => {
				throw new Error('cancelled')
			}),
		).rejects.toThrow('cancelled')
		expect(f.counts()).toEqual({ creates: 0, activations: 0, refreshes: 0 })
	})

	test('session change after creation prevents activation', async () => {
		const f = fixture()
		let calls = 0
		await expect(
			f.run(() => {
				if (++calls > 1) throw new Error('session changed')
			}),
		).rejects.toThrow('session changed')
		expect(f.counts().activations).toBe(0)
	})

	test('a refreshed SDK session change prevents activation', async () => {
		const f = fixture({ existing: true })
		f.client.refreshWalletState = async () => {
			f.setSession('session-2')
			return 'NONE'
		}
		await expect(f.run()).rejects.toThrow('wallet session changed')
		expect(f.counts().activations).toBe(0)
	})

	test('a refreshed wallet address change prevents activation', async () => {
		const f = fixture({ existing: true })
		f.client.refreshWalletState = async () => {
			f.setWallet({
				custody: 'internal',
				provider: 'email',
				address: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV',
				fundingMode: 'DEFERRED',
			})
			return 'NONE'
		}
		await expect(f.run()).rejects.toThrow()
		expect(f.counts().activations).toBe(0)
	})

	test('external or smart wallets cannot enter the embedded signing path', async () => {
		for (const custody of ['external', 'smart'] as const) {
			const f = fixture({ existing: true })
			f.setWallet({
				custody,
				provider: custody === 'smart' ? 'passkey' : 'freighter',
				address,
			} as WalletInfo)
			await expect(f.run()).rejects.toThrow('embedded classic Stellar')
			expect(f.counts().activations).toBe(0)
		}
	})

	test('invalid and contract addresses are rejected', () => {
		for (const value of [null, '', `C${'A'.repeat(55)}`, `G${'A'.repeat(55)}`]) {
			expect(() => requireDonationAddress(value)).toThrow('G-address')
		}
	})
})

describe('donation admission', () => {
	test.each([
		'SDK_CONFIRMATION_DECLINED',
		'SDK_CONFIRMATION_UNAVAILABLE',
		'SDK_WALLET_REQUIRED',
	])('known pre-submit SDK outcome %s permits retry', (code) => {
		expect(() => assertEmbeddedDonationOutcome({ status: 'error', code })).toThrow(
			DonationNotSubmittedError,
		)
	})

	test('confirmed atomic transaction failure permits retry', () => {
		expect(() =>
			assertEmbeddedDonationOutcome({
				status: 'error',
				hash: 'failed-hash',
				resultCode: 'tx_failed',
			}),
		).toThrow(DonationNotSubmittedError)
	})

	test('pending or unclassified network failure cannot be treated as cancellation', () => {
		for (const result of [
			{ status: 'pending' as const, hash: 'pending-hash' },
			{ status: 'error' as const, details: 'network timeout' },
		]) {
			expect(() => assertEmbeddedDonationOutcome(result)).toThrow(DonationCheckoutError)
			try {
				assertEmbeddedDonationOutcome(result)
			} catch (error) {
				expect(error).not.toBeInstanceOf(DonationNotSubmittedError)
			}
		}
	})

	test.each([
		0,
		-1,
		Number.NaN,
		Infinity,
		1_000_001,
		4,
	])('invalid amount %s makes zero preflight or provisioning calls', async (amount) => {
		let calls = 0
		await expect(
			prepareDonationCheckout({
				amount,
				minimum: 5,
				preflight: async () => {
					calls++
					return true
				},
				resolveEscrow: async () => {
					calls++
				},
				prepareSigner: async () => {
					calls++
				},
			}),
		).rejects.toThrow('donation between')
		expect(calls).toBe(0)
	})

	test('rejected preflight does not provision a wallet', async () => {
		let calls = 0
		expect(
			await prepareDonationCheckout({
				amount: 25,
				minimum: 5,
				preflight: async () => false,
				resolveEscrow: async () => {
					calls++
				},
				prepareSigner: async () => {
					calls++
				},
			}),
		).toBeNull()
		expect(calls).toBe(0)
	})

	test('escrow validation completes before wallet preparation', async () => {
		const order: string[] = []
		await prepareDonationCheckout({
			amount: 25,
			minimum: 5,
			preflight: async () => {
				order.push('preflight')
				return true
			},
			resolveEscrow: async () => {
				order.push('escrow')
			},
			prepareSigner: async () => {
				order.push('wallet')
			},
		})
		expect(order).toEqual(['preflight', 'escrow', 'wallet'])
	})

	test('double click admits one attempt and pre-submission failure allows retry', () => {
		const attempt = new DonationAttempt()
		expect(attempt.begin()).toBe(true)
		expect(attempt.begin()).toBe(false)
		attempt.finish(true)
		expect(attempt.begin()).toBe(true)
	})

	test('ambiguous submission blocks another donation synchronously', () => {
		const attempt = new DonationAttempt()
		attempt.begin()
		attempt.submissionStarted = true
		attempt.finish(true)
		expect(attempt.needsReview).toBe(true)
		expect(attempt.begin()).toBe(false)
	})

	test('the activation boundary posts only project ID and amount and requires 2xx', async () => {
		const originalFetch = globalThis.fetch
		try {
			globalThis.fetch = (async (url, init) => {
				expect(url).toBe('/api/pollar/wallets/activate')
				expect(init?.method).toBe('POST')
				expect(JSON.parse(String(init?.body))).toEqual(intent)
				return new Response('{}', { status: 409 })
			}) as typeof fetch
			await expect(activateDonationWallet(intent)).rejects.toThrow('not ready')
		} finally {
			globalThis.fetch = originalFetch
		}
	})
})
