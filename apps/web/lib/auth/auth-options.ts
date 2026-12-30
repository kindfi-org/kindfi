import { appEnvConfig } from '@packages/lib/config'
import type { AppEnvInterface } from '@packages/lib/types'
import type { Enums } from '@services/supabase'
import type { NextAuthOptions, User } from 'next-auth'
import { logger } from '@/lib/logger'
import { kindfiPollarProvider } from '~/auth/kindfi-pollar.provider'
import { KindfiSupabaseAdapter } from '~/auth/kindfi-supabase-adapter'
import { kindfiWebAuthnProvider } from '~/auth/kindfi-webauthn.provider'
import { isPasskeyAuthEnabled } from '~/lib/auth/passkey-availability'
import { signSupabaseAccessToken } from '~/lib/auth/supabase-access-token'

const appConfig: AppEnvInterface = appEnvConfig('web')

export const nextAuthOption: NextAuthOptions = {
	adapter: KindfiSupabaseAdapter(),
	providers: isPasskeyAuthEnabled()
		? [kindfiWebAuthnProvider, kindfiPollarProvider]
		: [kindfiPollarProvider],
	pages: {
		signIn: '/sign-in',
		// signOut: '/sign-out',
	},
	callbacks: {
		async jwt({ token, user, account, trigger: _trigger }) {
			// On sign in, populate the token with user data
			if (user) {
				const userData = user as User

				// Set core NextAuth token properties
				token.id = userData.id
				token.email = userData.email
				token.name = user.name
				token.role = userData.userData?.role as Enums<'user_role'>
				token.provider = account?.provider || 'webauthn'
				token.onboardingProvider =
					(userData.userData as { onboarding_provider?: string } | undefined)
						?.onboarding_provider ?? 'legacy_passkey'

				// Add device data for WebAuthn sessions
				if (account?.provider === 'credentials' && userData.device) {
					token.device = userData.device
				}

				// Pollar wallet in session
				if (account?.provider === 'pollar') {
					const pollarWallet = (userData as User & { wallet?: { address: string } }).wallet
					if (pollarWallet) {
						token.wallet = pollarWallet
					}
				}
			}

			if (!token.id && token.sub) {
				token.id = token.sub
			}

			// The Supabase RLS JWT is minted in the session callback. Keeping it
			// inside this cookie pushes the session over the 4KB cookie limit,
			// NextAuth splits it into chunks, and the next profile request can
			// no longer read the session — so /profile redirects to /sign-in.
			delete token.supabaseAccessToken

			return token
		},
		async session({ session, token }) {
			if (!token) {
				logger.error('❌ No token found in session callback')
				return session
			}

			const userId = (token.id ?? token.sub) as string

			// Build session from token
			session.user = {
				id: userId,
				name: token.name as string,
				email: token.email as string,
				image: token.image as string,
				jwt: token.sub as string, // NextAuth's primary token identifier
				role: token.role as string,
				userData: {
					role: token.role as Enums<'user_role'>,
					display_name: token.name as string,
					bio: token.bio as string,
				},
			}

			// Add device data for WebAuthn sessions
			if (token.device) {
				session.user.device = token.device
				session.device = token.device
			}

			if (token.wallet) {
				session.user.wallet = token.wallet as { address: string; provider: string }
				session.wallet = token.wallet as { address: string; provider: string }
			}

			if (token.onboardingProvider) {
				session.user.onboardingProvider = token.onboardingProvider as string
			}

			// Mint a short-lived Supabase JWT for RLS. It stays off the session cookie.
			const supabaseJwt = signSupabaseAccessToken({
				userId,
				email: typeof token.email === 'string' ? token.email : null,
				metadata: {
					role: token.role,
					provider: token.provider || 'webauthn',
				},
			})
			if (supabaseJwt) {
				session.supabaseAccessToken = supabaseJwt
			} else if (process.env.NODE_ENV === 'development') {
				logger.warn(
					'[Auth] SUPABASE_JWT_SECRET is missing — browser/server Supabase RLS auth will not work until it is set.',
				)
			}

			return session
		},
		// @ts-expect-error auth param is OK on this scenario as we only return it.
		async authorized({ auth }) {
			return !!auth?.user
		},
		async signIn({ user: _user, account: _account }) {
			return true
		},
	},
	secret: appConfig.auth.secret,
	session: {
		strategy: 'jwt',
		maxAge: appConfig.auth.token.expiration, // 30 days
		updateAge: appConfig.auth.token.update, // 24 hours
	},
	debug: appConfig.env.nodeEnv === 'development',
	theme: {
		colorScheme: 'light',
		brandColor: '#fafafa',
		logo: '/images/kindfi-org.png',
	},
}
