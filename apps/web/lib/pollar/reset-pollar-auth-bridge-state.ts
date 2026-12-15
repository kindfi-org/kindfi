import { POLLAR_BRIDGE_NAVIGATION_COOLDOWN_MS } from './pollar-auth-bridge-decision'

const NAVIGATION_KEY = 'kindfi.pollar.bridgeNavigatedAt'

/** Module-level bridge dedupe state shared by `usePollarAuthBridge`. */
let bridgedPollarUserId: string | null = null
let bridgeInFlight = false
let navigationClaimed = false

export const getBridgedPollarUserId = (): string | null => bridgedPollarUserId

export const setBridgedPollarUserId = (userId: string | null): void => {
	bridgedPollarUserId = userId
}

export const getPollarBridgeInFlight = (): boolean => bridgeInFlight

export const setPollarBridgeInFlight = (inFlight: boolean): void => {
	bridgeInFlight = inFlight
}

export const isPollarBridgeNavigationCoolingDown = (now = Date.now()): boolean => {
	if (navigationClaimed) {
		return true
	}
	if (typeof window === 'undefined') {
		return false
	}

	const raw = window.sessionStorage.getItem(NAVIGATION_KEY)
	if (!raw) {
		return false
	}

	const navigatedAt = Number(raw)
	if (!Number.isFinite(navigatedAt)) {
		return false
	}

	return now - navigatedAt < POLLAR_BRIDGE_NAVIGATION_COOLDOWN_MS
}

/** Returns false when a bridge navigation is already in progress or cooling down. */
export const claimPollarBridgeNavigation = (now = Date.now()): boolean => {
	if (isPollarBridgeNavigationCoolingDown(now)) {
		return false
	}

	navigationClaimed = true
	if (typeof window !== 'undefined') {
		window.sessionStorage.setItem(NAVIGATION_KEY, String(now))
	}
	return true
}

/** Lets a deliberate login click start a fresh attempt after a bounced redirect. */
export const armPollarLoginAttempt = (): void => {
	bridgedPollarUserId = null
	navigationClaimed = false
	if (typeof window !== 'undefined') {
		window.sessionStorage.removeItem(NAVIGATION_KEY)
	}
}

export const resetPollarAuthBridgeState = (): void => {
	bridgedPollarUserId = null
	bridgeInFlight = false
	navigationClaimed = false
	if (typeof window !== 'undefined') {
		window.sessionStorage.removeItem(NAVIGATION_KEY)
	}
}
