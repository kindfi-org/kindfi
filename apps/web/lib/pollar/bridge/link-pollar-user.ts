import { db, eq, profiles } from '@packages/drizzle'
import { supabase as supabaseServiceRole } from '@packages/lib/supabase'
import { logger } from '@/lib/logger'
import {
	getPollarWalletProfileFields,
	getPollarWalletProfileInsertFields,
	resolvePollarWalletAddress,
} from './profile-wallet-fields'
import {
	activatePollarWallet,
	type PollarVerifiedSession,
	registerPollarExternalUser,
} from './verify-pollar-token'

export interface LinkedPollarProfile {
	userId: string
	email: string
	walletAddress: string | null
	isNewUser: boolean
	onboardingProvider: 'pollar' | 'legacy_passkey'
}

const createAuthUserWithProfile = async (input: {
	email: string
	displayName: string
	pollarUserId: string
	walletAddress: string | null
}): Promise<string> => {
	const { data: createdUser, error: createError } = await supabaseServiceRole.auth.admin.createUser(
		{
			email: input.email,
			email_confirm: true,
			user_metadata: {
				display_name: input.displayName,
				onboarding_provider: 'pollar',
			},
		},
	)

	if (createError || !createdUser.user) {
		throw createError ?? new Error('Failed to create auth user for Pollar onboarding')
	}

	const userId = createdUser.user.id

	const { error: profileError } = await supabaseServiceRole.from('profiles').upsert(
		{
			id: userId,
			next_auth_user_id: userId,
			email: input.email,
			display_name: input.displayName,
			role: 'pending',
			onboarding_provider: 'pollar',
			pollar_user_id: input.pollarUserId,
			...getPollarWalletProfileInsertFields(input.walletAddress),
			updated_at: new Date().toISOString(),
		},
		{ onConflict: 'id' },
	)

	if (profileError) {
		logger.error('[Pollar] Profile upsert failed after auth user creation', profileError)
		throw profileError
	}

	return userId
}

const updateProfileWithPollar = async (input: {
	userId: string
	pollarUserId: string
	walletAddress: string | null
	email?: string | null
	displayName?: string | null
	imageUrl?: string | null
}): Promise<{ walletAddress: string | null; email: string | null }> => {
	const existing = await db
		.select({
			pollarWalletAddress: profiles.pollarWalletAddress,
			externalWalletAddress: profiles.externalWalletAddress,
			email: profiles.email,
			displayName: profiles.displayName,
			imageUrl: profiles.imageUrl,
		})
		.from(profiles)
		.where(eq(profiles.id, input.userId))
		.limit(1)

	const profile = existing[0]
	if (!profile) throw new Error('KindFi profile not found for Pollar linking')

	await db
		.update(profiles)
		.set({
			onboardingProvider: 'pollar',
			pollarUserId: input.pollarUserId,
			...getPollarWalletProfileFields(input.walletAddress, profile.externalWalletAddress),
			// Only seed missing values. A linked identity can use a different email,
			// and a returning user may already have customized their KindFi profile.
			email: profile.email ? undefined : (input.email ?? undefined),
			displayName: profile.displayName?.trim() ? undefined : (input.displayName ?? undefined),
			imageUrl: profile.imageUrl ? undefined : (input.imageUrl ?? undefined),
			updatedAt: new Date().toISOString(),
		})
		.where(eq(profiles.id, input.userId))

	return {
		walletAddress: resolvePollarWalletAddress(input.walletAddress, profile.pollarWalletAddress),
		email: profile.email || input.email || null,
	}
}

/**
 * Finds or creates a KindFi profile for a verified Pollar session.
 */
export const linkPollarUserToKindFi = async (
	verified: PollarVerifiedSession,
	options: { linkToExistingUserId?: string } = {},
): Promise<LinkedPollarProfile> => {
	const email = verified.email?.trim().toLowerCase()
	if (!email) {
		throw new Error('Pollar account must include an email to link with KindFi')
	}

	const displayName =
		[verified.profile?.firstName, verified.profile?.lastName].filter(Boolean).join(' ').trim() ||
		email.split('@')[0]

	// Explicit link to logged-in legacy user
	if (options.linkToExistingUserId) {
		const [targetProfile, existingPollarOwner] = await Promise.all([
			db
				.select({ pollarUserId: profiles.pollarUserId })
				.from(profiles)
				.where(eq(profiles.id, options.linkToExistingUserId))
				.limit(1),
			db
				.select({ id: profiles.id })
				.from(profiles)
				.where(eq(profiles.pollarUserId, verified.pollarUserId))
				.limit(1),
		])
		if (!targetProfile[0]) {
			throw new Error('KindFi profile not found for Pollar linking')
		}
		if (targetProfile[0].pollarUserId && targetProfile[0].pollarUserId !== verified.pollarUserId) {
			throw new Error('KindFi profile is already linked to another Pollar identity')
		}
		if (existingPollarOwner[0] && existingPollarOwner[0].id !== options.linkToExistingUserId) {
			throw new Error('Pollar identity is already linked to another KindFi profile')
		}

		const updatedProfile = await updateProfileWithPollar({
			userId: options.linkToExistingUserId,
			pollarUserId: verified.pollarUserId,
			walletAddress: verified.walletAddress,
			email,
			displayName,
			imageUrl: verified.profile?.avatar ?? null,
		})

		await registerPollarExternalUser({
			externalId: options.linkToExistingUserId,
			email,
			firstName: verified.profile?.firstName,
			lastName: verified.profile?.lastName,
			avatar: verified.profile?.avatar,
		})

		return {
			userId: options.linkToExistingUserId,
			email: updatedProfile.email ?? email,
			walletAddress: updatedProfile.walletAddress,
			isNewUser: false,
			onboardingProvider: 'pollar',
		}
	}

	// Existing Pollar user
	const existingByPollar = await db
		.select({ id: profiles.id })
		.from(profiles)
		.where(eq(profiles.pollarUserId, verified.pollarUserId))
		.limit(1)

	if (existingByPollar[0]) {
		const row = existingByPollar[0]
		const updatedProfile = await updateProfileWithPollar({
			userId: row.id,
			pollarUserId: verified.pollarUserId,
			walletAddress: verified.walletAddress,
			email,
			displayName,
			imageUrl: verified.profile?.avatar ?? null,
		})

		return {
			userId: row.id,
			email: updatedProfile.email ?? email,
			walletAddress: updatedProfile.walletAddress,
			isNewUser: false,
			onboardingProvider: 'pollar',
		}
	}

	// Match by email for legacy → Pollar upgrade
	const existingByEmail = await db
		.select({
			id: profiles.id,
			email: profiles.email,
			onboardingProvider: profiles.onboardingProvider,
			pollarUserId: profiles.pollarUserId,
		})
		.from(profiles)
		.where(eq(profiles.email, email))
		.limit(1)

	if (existingByEmail[0]) {
		const row = existingByEmail[0]
		if (row.pollarUserId && row.pollarUserId !== verified.pollarUserId) {
			throw new Error('KindFi profile is already linked to another Pollar identity')
		}
		const updatedProfile = await updateProfileWithPollar({
			userId: row.id,
			pollarUserId: verified.pollarUserId,
			walletAddress: verified.walletAddress,
			email,
			displayName,
			imageUrl: verified.profile?.avatar ?? null,
		})

		await registerPollarExternalUser({
			externalId: row.id,
			email,
			firstName: verified.profile?.firstName,
			lastName: verified.profile?.lastName,
			avatar: verified.profile?.avatar,
		})

		return {
			userId: row.id,
			email: updatedProfile.email ?? email,
			walletAddress: updatedProfile.walletAddress,
			isNewUser: false,
			onboardingProvider: 'pollar',
		}
	}

	// Brand new user
	const userId = await createAuthUserWithProfile({
		email,
		displayName,
		pollarUserId: verified.pollarUserId,
		walletAddress: verified.walletAddress,
	})

	await registerPollarExternalUser({
		externalId: userId,
		email,
		firstName: verified.profile?.firstName,
		lastName: verified.profile?.lastName,
		avatar: verified.profile?.avatar,
	})

	return {
		userId,
		email,
		walletAddress: verified.walletAddress,
		isNewUser: true,
		onboardingProvider: 'pollar',
	}
}

export const activatePollarWalletForProfile = async (userId: string): Promise<void> => {
	const rows = await db
		.select({
			pollarWalletAddress: profiles.pollarWalletAddress,
			pollarWalletActivatedAt: profiles.pollarWalletActivatedAt,
		})
		.from(profiles)
		.where(eq(profiles.id, userId))
		.limit(1)

	const profile = rows[0]
	if (!profile?.pollarWalletAddress) {
		return
	}

	if (profile.pollarWalletActivatedAt) {
		return
	}

	await activatePollarWallet(profile.pollarWalletAddress)

	await db
		.update(profiles)
		.set({
			pollarWalletActivatedAt: new Date().toISOString(),
			updatedAt: new Date().toISOString(),
		})
		.where(eq(profiles.id, userId))
}
