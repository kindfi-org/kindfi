export const POLLAR_BRIDGE_NAVIGATION_COOLDOWN_MS = 15_000

export type PollarBridgeDecision =
	| { type: 'skip' }
	| { type: 'wait' }
	| { type: 'fail' }
	| { type: 'bridge'; linkToExistingUserId?: string }
	| { type: 'redirect'; href: string }

export interface PollarBridgeDecisionInput {
	verifiedAuthenticated: boolean
	pollarUserId: string | null
	walletAddress: string | null
	walletProvisioning: 'READY' | 'CREATING' | 'FAILED' | 'NONE' | null
	loginIntent: boolean
	explicitLinkUserId?: string | null
	sessionUserId: string | null
	sessionOnboardingProvider: string | null
	bridgedPollarUserId: string | null
	bridgeInFlight: boolean
	navigationCoolingDown: boolean
	redirectHref: string
}

/**
 * Decides whether a Pollar auth update may start a KindFi session bridge.
 * Token refresh and wallet-provisioning updates must not each trigger another
 * callback, sign-in, and full-page navigation.
 */
export const decidePollarBridge = (input: PollarBridgeDecisionInput): PollarBridgeDecision => {
	if (input.bridgeInFlight || input.navigationCoolingDown) {
		return { type: 'skip' }
	}

	const alreadyBridged =
		Boolean(input.pollarUserId) && input.bridgedPollarUserId === input.pollarUserId

	if (input.explicitLinkUserId) {
		if (!input.verifiedAuthenticated || !input.pollarUserId) {
			return { type: 'skip' }
		}
		if (!input.walletAddress) {
			return input.walletProvisioning === 'FAILED' ? { type: 'fail' } : { type: 'wait' }
		}
		return { type: 'bridge', linkToExistingUserId: input.explicitLinkUserId }
	}

	if (input.sessionOnboardingProvider === 'pollar' && input.sessionUserId && !input.loginIntent) {
		if (alreadyBridged) {
			return { type: 'skip' }
		}
		return { type: 'redirect', href: input.redirectHref }
	}

	if (!input.loginIntent) {
		return { type: 'skip' }
	}

	if (!input.verifiedAuthenticated || !input.pollarUserId) {
		return { type: 'skip' }
	}

	if (alreadyBridged) {
		return { type: 'skip' }
	}

	if (!input.walletAddress) {
		return input.walletProvisioning === 'FAILED' ? { type: 'fail' } : { type: 'wait' }
	}

	return { type: 'bridge' }
}
