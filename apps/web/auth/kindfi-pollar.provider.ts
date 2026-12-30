import { db, eq, profiles } from '@packages/drizzle'
import { isPollarOnboardingEnabled } from '@packages/lib/pollar'
import type { User } from 'next-auth'
import CredentialsProvider, { type CredentialInput } from 'next-auth/providers/credentials'
import { pollarClientSessionProofSchema } from '~/lib/pollar/bridge/pollar-client-session.schema'
import { verifyPollarAccessToken } from '~/lib/pollar/bridge/verify-pollar-token'

export interface KindfiPollarCredentials {
	pollarSessionJson: string
}

export const kindfiPollarProvider = CredentialsProvider({
	id: 'pollar',
	name: 'Pollar',
	credentials: {
		pollarSessionJson: { label: 'Pollar Session', type: 'text' },
	} as Record<keyof KindfiPollarCredentials, CredentialInput>,
	async authorize(credentialsArg, _req): Promise<User | null> {
		const credentials = credentialsArg as KindfiPollarCredentials | undefined
		if (!isPollarOnboardingEnabled() || !credentials?.pollarSessionJson) {
			return null
		}

		try {
			const parsed = pollarClientSessionProofSchema.parse(JSON.parse(credentials.pollarSessionJson))
			const verified = await verifyPollarAccessToken(parsed)

			const profileData = await db
				.select({
					id: profiles.id,
					displayName: profiles.displayName,
					bio: profiles.bio,
					imageUrl: profiles.imageUrl,
					role: profiles.role,
					onboardingProvider: profiles.onboardingProvider,
					pollarUserId: profiles.pollarUserId,
					pollarWalletAddress: profiles.pollarWalletAddress,
				})
				.from(profiles)
				.where(eq(profiles.pollarUserId, verified.pollarUserId))
				.limit(1)

			const userData = profileData[0]
			if (!userData) {
				throw new Error('Pollar identity is not linked to a KindFi profile')
			}
			if (userData.pollarUserId !== verified.pollarUserId) {
				throw new Error('Pollar identity is not linked to this profile')
			}

			return {
				id: userData.id,
				email: verified.email,
				name: userData.displayName || verified.email,
				image: userData.imageUrl || null,
				...(userData.pollarWalletAddress
					? { wallet: { address: userData.pollarWalletAddress, provider: 'pollar' } }
					: {}),
				userData: {
					role: userData.role,
					display_name: userData.displayName || undefined,
					bio: userData.bio || undefined,
					image_url: userData.imageUrl || undefined,
					onboarding_provider: userData.onboardingProvider,
				},
			}
		} catch (_error) {
			throw new Error('Pollar authentication failed')
		}
	},
})
