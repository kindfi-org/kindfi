'use client'

import type { PollarClient } from '@pollar/core'
import { usePollar } from '@pollar/react'
import { signIn, useSession } from 'next-auth/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { createSessionAction } from '~/app/actions/auth'
import { useI18n } from '~/lib/i18n'
import { trackOnboardingPath } from '~/lib/pollar/analytics'
import { clearPollarSession } from '~/lib/pollar/clear-pollar-session'
import { collectPollarClientSessionProof } from '~/lib/pollar/collect-client-session'
import {
	decidePollarBridge,
	type PollarBridgeDecisionInput,
} from '~/lib/pollar/pollar-auth-bridge-decision'
import {
	armPollarLoginAttempt,
	claimPollarBridgeNavigation,
	getBridgedPollarUserId,
	getPollarBridgeInFlight,
	isPollarBridgeNavigationCoolingDown,
	setBridgedPollarUserId,
	setPollarBridgeInFlight,
} from '~/lib/pollar/reset-pollar-auth-bridge-state'
import { resolveSafeCallbackUrl } from '~/lib/utils/safe-redirect'

const AUTH_PAGE_PATHS = new Set(['/sign-in', '/sign-up', '/reset-password', '/reset-account'])

/**
 * Pollar's LoginModal auto-closes when auth state is `authenticated` (replayed on
 * subscribe). Always clear any existing session before showing login UI.
 */
const preparePollarInteractiveLogin = async (client: PollarClient): Promise<void> => {
	await clearPollarSession()
	await client.ready()
}

const readPollarAuthSnapshot = (client: PollarClient) => {
	const authState = client.getAuthState()
	if (authState.step !== 'authenticated' || !authState.verified) {
		return {
			verifiedAuthenticated: false,
			pollarUserId: null,
			walletAddress: null,
			walletProvisioning: null,
		}
	}

	const pollarUserId = authState.session.userId ?? authState.session.user.id ?? null
	const provisioning = authState.session.wallet?.provisioning ?? null

	return {
		verifiedAuthenticated: true,
		pollarUserId,
		walletAddress: authState.session.wallet?.address ?? null,
		walletProvisioning: provisioning,
	}
}

const resolvePostLoginHref = (): string => {
	if (typeof window === 'undefined') {
		return '/profile'
	}

	const callbackUrl = new URLSearchParams(window.location.search).get('callbackUrl')
	const href = resolveSafeCallbackUrl(callbackUrl, '/profile')
	const pathname = href.split('?')[0] ?? href
	if (AUTH_PAGE_PATHS.has(pathname)) {
		return '/profile'
	}
	return href
}

const navigateOnce = (href: string): void => {
	if (!claimPollarBridgeNavigation()) {
		return
	}
	window.location.assign(href)
}

export const usePollarAuthBridge = () => {
	const { t } = useI18n()
	const { data: session } = useSession()
	const { isAuthenticated, verified, login, getClient, openLoginModal, configStatus } = usePollar()
	const [isBridging, setIsBridging] = useState(false)
	const loginIntentRef = useRef(false)
	const failureReportedRef = useRef(false)

	const reportBridgeFailure = useCallback(
		(error: unknown) => {
			if (failureReportedRef.current) {
				return
			}
			failureReportedRef.current = true
			loginIntentRef.current = false
			toast.error(t('auth.pollarBridgeError'), {
				description: error instanceof Error ? error.message : undefined,
			})
		},
		[t],
	)

	const bridgeToKindFiSession = useCallback(
		async (options?: { linkToExistingUserId?: string }) => {
			if (getPollarBridgeInFlight() || isPollarBridgeNavigationCoolingDown()) {
				return
			}

			setPollarBridgeInFlight(true)
			setIsBridging(true)
			try {
				const client = getClient()
				await client.ready()
				const sessionProof = collectPollarClientSessionProof(client)

				if (
					getBridgedPollarUserId() === sessionProof.pollarUserId &&
					!options?.linkToExistingUserId
				) {
					return
				}

				const callbackRes = await fetch('/api/auth/pollar/callback', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						...sessionProof,
						linkToExistingUserId: options?.linkToExistingUserId,
					}),
				})

				if (!callbackRes.ok) {
					const err = await callbackRes.json()
					throw new Error(err.error ?? 'Failed to link Pollar account')
				}

				const { userId, email } = await callbackRes.json()

				const sessionResult = await createSessionAction({
					userId,
					email,
					callbackUrl: resolvePostLoginHref(),
				})
				if (!sessionResult.success) {
					throw new Error(sessionResult.message)
				}

				const signInResult = await signIn('pollar', {
					redirect: false,
					pollarSessionJson: JSON.stringify(sessionProof),
					linkToExistingUserId: options?.linkToExistingUserId ?? '',
				})

				if (signInResult?.error) {
					throw new Error(signInResult.error)
				}

				setBridgedPollarUserId(sessionProof.pollarUserId)
				loginIntentRef.current = false
				failureReportedRef.current = false

				toast.success(t('auth.pollarBridgeSuccess'))
				trackOnboardingPath('pollar', 'signup_completed')
				navigateOnce(sessionResult.redirect || '/profile')
			} catch (error) {
				setBridgedPollarUserId(null)
				reportBridgeFailure(error)
				throw error
			} finally {
				setPollarBridgeInFlight(false)
				setIsBridging(false)
			}
		},
		[getClient, reportBridgeFailure, t],
	)

	const runBridgeDecision = useCallback(
		(explicitLinkUserId?: string) => {
			const client = getClient()
			const snapshot = readPollarAuthSnapshot(client)
			const decision = decidePollarBridge({
				...snapshot,
				loginIntent: loginIntentRef.current,
				explicitLinkUserId,
				sessionUserId: session?.user?.id ?? null,
				sessionOnboardingProvider: session?.user?.onboardingProvider ?? null,
				bridgedPollarUserId: getBridgedPollarUserId(),
				bridgeInFlight: getPollarBridgeInFlight(),
				navigationCoolingDown: isPollarBridgeNavigationCoolingDown(),
				redirectHref: resolvePostLoginHref(),
			} satisfies PollarBridgeDecisionInput)

			if (decision.type === 'wait') {
				return
			}

			if (decision.type === 'fail') {
				reportBridgeFailure(new Error('Pollar could not finish creating your wallet.'))
				return
			}

			if (decision.type === 'redirect') {
				setBridgedPollarUserId(snapshot.pollarUserId)
				navigateOnce(decision.href)
				return
			}

			if (decision.type !== 'bridge') {
				return
			}

			void bridgeToKindFiSession(
				decision.linkToExistingUserId
					? { linkToExistingUserId: decision.linkToExistingUserId }
					: undefined,
			).catch(() => {
				// Errors are surfaced via toast in bridgeToKindFiSession.
			})
		},
		[
			bridgeToKindFiSession,
			getClient,
			reportBridgeFailure,
			session?.user?.id,
			session?.user?.onboardingProvider,
		],
	)

	// Bridge once the SDK confirms the session server-side (`verified`).
	useEffect(() => {
		if (configStatus !== 'ready') {
			return
		}

		const client = getClient()
		let cancelled = false

		const handleAuthState = () => {
			if (cancelled) {
				return
			}
			runBridgeDecision()
		}

		const unsubscribe = client.onAuthStateChange((state) => {
			if (state.step === 'authenticated' && state.verified) {
				handleAuthState()
			}
		})

		const unsubscribeWallet = client.onWalletStateChange?.(() => {
			handleAuthState()
		})

		void client.ready().then(() => {
			if (!cancelled) {
				handleAuthState()
			}
		})

		return () => {
			cancelled = true
			unsubscribe()
			unsubscribeWallet?.()
		}
	}, [configStatus, getClient, runBridgeDecision])

	const loginWithPollar = useCallback(
		async (provider: 'google' | 'github' | 'email', email?: string) => {
			if (configStatus === 'error') {
				toast.error(t('auth.pollarBridgeError'), {
					description: 'Pollar configuration could not be loaded. Please try again.',
				})
				return
			}

			const client = getClient()

			armPollarLoginAttempt()
			loginIntentRef.current = true
			failureReportedRef.current = false
			trackOnboardingPath('pollar', 'signup_started')

			await preparePollarInteractiveLogin(client)

			if (provider === 'email' && !email) {
				openLoginModal()
				return
			}

			if (provider === 'email' && email) {
				login({ provider: 'email', email })
				return
			}

			if (provider === 'google' || provider === 'github') {
				login({ provider })
				return
			}

			openLoginModal()
		},
		[configStatus, getClient, login, openLoginModal, t],
	)

	const linkPollarToCurrentAccount = useCallback(async () => {
		if (!session?.user?.id) {
			throw new Error('Sign in to link your Pollar wallet')
		}
		armPollarLoginAttempt()
		loginIntentRef.current = true
		failureReportedRef.current = false
		await bridgeToKindFiSession({ linkToExistingUserId: session.user.id })
	}, [bridgeToKindFiSession, session?.user?.id])

	const shouldAutoBridge =
		isAuthenticated && verified && (loginIntentRef.current || Boolean(session?.user?.id))

	return {
		isPollarAuthenticated: shouldAutoBridge,
		isBridging,
		configStatus,
		bridgeToKindFiSession,
		loginWithPollar,
		linkPollarToCurrentAccount,
		openLoginModal,
		getClient,
	}
}
