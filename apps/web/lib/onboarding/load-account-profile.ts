import { supabase as supabaseServiceRole } from '@packages/lib/supabase'
import { Logger } from '~/lib/logger'
import type { ProfileRole } from './types'

const logger = new Logger()

const BASE_PROFILE_COLUMNS = 'role, display_name, bio, image_url, slug, created_at'
const WALLET_PROFILE_COLUMNS = `${BASE_PROFILE_COLUMNS}, onboarding_provider, pollar_wallet_address, external_wallet_address`
const FULL_PROFILE_COLUMNS = `${WALLET_PROFILE_COLUMNS}, product_tour_completed_at, onboarding_step, onboarding_completed_at`

export interface AccountProfileRow {
	role: ProfileRole | null
	display_name: string | null
	bio: string | null
	image_url: string | null
	slug: string | null
	created_at: string
	onboarding_provider: 'legacy_passkey' | 'pollar' | null
	pollar_wallet_address: string | null
	external_wallet_address: string | null
	product_tour_completed_at: string | null
	onboarding_step: string | null
	onboarding_completed_at: string | null
}

const emptyOptionals = {
	onboarding_provider: null,
	pollar_wallet_address: null,
	external_wallet_address: null,
	product_tour_completed_at: null,
	onboarding_step: null,
	onboarding_completed_at: null,
} satisfies Pick<
	AccountProfileRow,
	| 'onboarding_provider'
	| 'pollar_wallet_address'
	| 'external_wallet_address'
	| 'product_tour_completed_at'
	| 'onboarding_step'
	| 'onboarding_completed_at'
>

/**
 * Load the signed-in user's profile with the service role.
 * NextAuth already authenticated the request. A failed anon/RLS read must not
 * be treated as "logged out" — that redirect is what reloads /sign-in.
 */
export const loadAccountProfile = async (userId: string): Promise<AccountProfileRow | null> => {
	const full = await supabaseServiceRole
		.from('profiles')
		.select(FULL_PROFILE_COLUMNS)
		.eq('id', userId)
		.maybeSingle()

	if (!full.error) {
		return full.data ? (full.data as AccountProfileRow) : null
	}

	logger.error({
		eventType: 'ACCOUNT_PROFILE_FULL_SELECT_FAILED',
		userId,
		error: full.error.message,
	})

	// The onboarding migration came after Pollar. Keep the provider and wallet
	// when only the newer onboarding columns are missing.
	const missingOnboardingColumn =
		/product_tour_completed_at|onboarding_step|onboarding_completed_at/.test(full.error.message)
	const profiles = supabaseServiceRole.from('profiles')
	const baseQuery = missingOnboardingColumn
		? profiles.select(WALLET_PROFILE_COLUMNS)
		: profiles.select(BASE_PROFILE_COLUMNS)
	const base = await baseQuery.eq('id', userId).maybeSingle()

	if (base.error || !base.data) {
		logger.error({
			eventType: 'ACCOUNT_PROFILE_FETCH_FAILED',
			userId,
			error: base.error?.message,
		})
		return null
	}

	return {
		...emptyOptionals,
		...base.data,
	}
}
