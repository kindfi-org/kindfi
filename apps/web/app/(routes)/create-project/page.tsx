import { createSupabaseServerClient } from '@packages/lib/supabase-server'
import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { logger } from '@/lib/logger'
import { CreateProjectContentWizard } from '~/components/sections/projects/create/create-project-content-wizard'
import { FieldMasthead } from '~/components/shared/field-masthead'
import { UnauthorizedAccess } from '~/components/shared/unauthorized-access'
import { nextAuthOption } from '~/lib/auth/auth-options'
import { requireCompletedOnboarding } from '~/lib/onboarding/guard'

export default async function CreateProjectPage({
	searchParams,
}: {
	searchParams: Promise<{ foundationId?: string }>
}) {
	const session = await getServerSession(nextAuthOption)

	if (!session?.user) {
		redirect('/sign-in?callbackUrl=/create-project')
	}

	await requireCompletedOnboarding('/create-project')

	const { foundationId } = await searchParams

	// Fetch user profile to check role
	const supabase = await createSupabaseServerClient()
	const { data: profileData, error } = await supabase
		.from('profiles')
		.select('role')
		.eq('id', session.user.id)
		.single()

	if (error || !profileData) {
		logger.error('Error fetching user profile:', error)
		redirect('/sign-in')
	}

	const userRole = profileData.role

	// Only allow admin and creator roles
	if (userRole !== 'admin' && userRole !== 'creator') {
		return <UnauthorizedAccess userRole={userRole} />
	}

	let lockedFoundation: { id: string; name: string } | undefined
	if (foundationId) {
		const { data: foundation } = await supabase
			.from('foundations')
			.select('id, name')
			.eq('id', foundationId)
			.maybeSingle()

		if (foundation) {
			lockedFoundation = { id: foundation.id, name: foundation.name }
		}
	}

	return (
		<div>
			<FieldMasthead
				id="create-project-title"
				title="Start a campaign"
				description="Set a fundraising goal and show supporters what their donations will help you do."
				tone="lilac"
			/>
			<div className="field-wrap py-8 md:py-12">
				<CreateProjectContentWizard lockedFoundation={lockedFoundation} />
			</div>
		</div>
	)
}
