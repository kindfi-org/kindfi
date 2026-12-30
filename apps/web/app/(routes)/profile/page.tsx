import { isSmartAccountEnabled } from '@packages/lib/smart-account'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { logger } from '@/lib/logger'
import { ProfileDashboardV2 } from '~/components/sections/profile/dashboard/profile-dashboard-v2'
import { ProfileDashboard } from '~/components/sections/profile/profile-dashboard'
import { nextAuthOption } from '~/lib/auth/auth-options'
import { getCanonicalKycStatusForUser } from '~/lib/kyc/session-service'
import { ONBOARDING_PATH } from '~/lib/onboarding/guard'
import { type AccountProfileRow, loadAccountProfile } from '~/lib/onboarding/load-account-profile'
import { hasProfileRole } from '~/lib/onboarding/state'
import { resolveSmartAccountAddress } from '~/lib/utils/wallet-address'

/** Set NEXT_PUBLIC_DASHBOARD_V2=true in .env to enable the new dashboard layout. */
const DASHBOARD_V2_ENABLED = process.env.NEXT_PUBLIC_DASHBOARD_V2 === 'true'

export const metadata: Metadata = {
	title: 'My Profile | KindFi',
	description:
		'Manage your KindFi profile, view your donation history, and track your social impact contributions.',
	robots: {
		index: false,
		follow: false,
	},
}

interface ProfilePageProps {
	searchParams: Promise<{
		kyc?: string
		verificationSessionId?: string
		section?: string
	}>
}

const profileFromSession = (sessionUser: {
	role?: string
	name?: string | null
	image?: string | null
	onboardingProvider?: string
	wallet?: { address: string; provider: string }
}): AccountProfileRow => ({
	role: (sessionUser.role as AccountProfileRow['role']) ?? null,
	display_name: sessionUser.name ?? null,
	bio: null,
	image_url: sessionUser.image ?? null,
	slug: null,
	created_at: new Date().toISOString(),
	onboarding_provider: sessionUser.onboardingProvider === 'pollar' ? 'pollar' : 'legacy_passkey',
	pollar_wallet_address:
		sessionUser.wallet?.provider === 'pollar' ? sessionUser.wallet.address : null,
	external_wallet_address: null,
	product_tour_completed_at: null,
	onboarding_step: null,
	onboarding_completed_at: null,
})

export default async function ProfilePage({ searchParams }: ProfilePageProps) {
	const session = await getServerSession(nextAuthOption)
	if (!session?.user?.id) {
		redirect('/sign-in?callbackUrl=/profile')
	}

	const loadedProfile = await loadAccountProfile(session.user.id)
	if (!loadedProfile) {
		logger.error('ProfilePage could not load profile for authenticated user', session.user.id)
	}
	const profileData = loadedProfile ?? profileFromSession(session.user)
	if (!hasProfileRole(profileData.role)) {
		redirect(ONBOARDING_PATH)
	}

	const params = await searchParams
	const kycCallback = params.kyc === 'completed' && Boolean(params.verificationSessionId)
	const kycCompleted = (await getCanonicalKycStatusForUser(session.user.id)) === 'approved'

	const userPayload = {
		id: session.user.id,
		email: session.user.email || '',
		created_at: profileData.created_at,
		profile: profileData,
	}
	const smartAccountAddress = isSmartAccountEnabled()
		? resolveSmartAccountAddress(session.device?.address || session.user.device?.address)
		: null

	if (DASHBOARD_V2_ENABLED) {
		return (
			<ProfileDashboardV2
				user={userPayload}
				smartAccountAddress={smartAccountAddress}
				kycCompleted={kycCompleted}
				kycCallback={kycCallback}
				initialSection={params.section}
			/>
		)
	}

	return (
		<ProfileDashboard
			user={userPayload}
			smartAccountAddress={smartAccountAddress}
			kycCompleted={kycCompleted}
			kycCallback={kycCallback}
			initialSection={params.section}
		/>
	)
}
