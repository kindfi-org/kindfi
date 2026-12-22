import { describe, expect, test } from 'bun:test'
import {
	decidePollarBridge,
	type PollarBridgeDecisionInput,
} from '../lib/pollar/pollar-auth-bridge-decision'

const readyLogin = (): PollarBridgeDecisionInput => ({
	verifiedAuthenticated: true,
	pollarUserId: 'pollar-user',
	walletAddress: 'GABC',
	walletProvisioning: 'READY',
	loginIntent: true,
	sessionUserId: null,
	sessionOnboardingProvider: null,
	bridgedPollarUserId: null,
	bridgeInFlight: false,
	navigationCoolingDown: false,
	redirectHref: '/profile',
})

describe('decidePollarBridge', () => {
	test('bridges once after the user starts login', () => {
		expect(decidePollarBridge(readyLogin())).toEqual({ type: 'bridge' })
	})

	test('does not bridge a restored Pollar session without a login click', () => {
		expect(decidePollarBridge({ ...readyLogin(), loginIntent: false })).toEqual({ type: 'skip' })
	})

	test('ignores token-refresh updates after this Pollar user was already bridged', () => {
		expect(
			decidePollarBridge({
				...readyLogin(),
				bridgedPollarUserId: 'pollar-user',
				sessionUserId: 'kindfi-user',
				sessionOnboardingProvider: 'pollar',
			}),
		).toEqual({ type: 'skip' })
	})

	test('does not start another bridge while one is in flight or a navigation just happened', () => {
		expect(decidePollarBridge({ ...readyLogin(), bridgeInFlight: true })).toEqual({ type: 'skip' })
		expect(decidePollarBridge({ ...readyLogin(), navigationCoolingDown: true })).toEqual({
			type: 'skip',
		})
	})

	test('waits for a wallet address instead of retrying the login bridge', () => {
		expect(
			decidePollarBridge({
				...readyLogin(),
				walletAddress: null,
				walletProvisioning: 'CREATING',
			}),
		).toEqual({ type: 'wait' })
	})

	test('bridges a first walletless login when Pollar reports provisioning NONE', () => {
		expect(
			decidePollarBridge({
				...readyLogin(),
				walletAddress: null,
				walletProvisioning: 'NONE',
			}),
		).toEqual({ type: 'bridge' })
	})

	test('bridges a returning walletless login exactly once', () => {
		const returningLogin = {
			...readyLogin(),
			walletAddress: null,
			walletProvisioning: 'NONE' as const,
		}
		expect(decidePollarBridge(returningLogin)).toEqual({ type: 'bridge' })
		expect(
			decidePollarBridge({ ...returningLogin, bridgedPollarUserId: 'pollar-user' }),
		).toEqual({ type: 'skip' })
	})

	test('links a walletless Pollar identity to an existing legacy account', () => {
		expect(
			decidePollarBridge({
				...readyLogin(),
				walletAddress: null,
				walletProvisioning: 'NONE',
				explicitLinkUserId: 'legacy-user',
			}),
		).toEqual({ type: 'bridge', linkToExistingUserId: 'legacy-user' })
	})

	test('fails once when wallet provisioning has already failed', () => {
		expect(
			decidePollarBridge({
				...readyLogin(),
				walletAddress: null,
				walletProvisioning: 'FAILED',
			}),
		).toEqual({ type: 'fail' })
	})

	test('does not send an existing Pollar session from the sign-in page back to profile', () => {
		expect(
			decidePollarBridge({
				...readyLogin(),
				loginIntent: false,
				sessionUserId: 'kindfi-user',
				sessionOnboardingProvider: 'pollar',
				redirectHref: '/profile',
			}),
		).toEqual({ type: 'skip' })
	})

	test('does not redirect an existing session during the navigation cooldown', () => {
		expect(
			decidePollarBridge({
				...readyLogin(),
				loginIntent: false,
				sessionUserId: 'kindfi-user',
				sessionOnboardingProvider: 'pollar',
				navigationCoolingDown: true,
			}),
		).toEqual({ type: 'skip' })
	})
})
