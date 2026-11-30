import { createSupabaseServerClient } from '@packages/lib/supabase-server'
import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { logger } from '@/lib/logger'
import { CreateFoundationForm } from '~/components/sections/foundations/create/create-foundation-form'
import { FieldMasthead } from '~/components/shared/field-masthead'
import { UnauthorizedAccess } from '~/components/shared/unauthorized-access'
import { CreateFoundationProvider } from '~/hooks/contexts/use-create-foundation.context'
import { nextAuthOption } from '~/lib/auth/auth-options'
import { requireCompletedOnboarding } from '~/lib/onboarding/guard'

export default async function CreateFoundationPage() {
	const session = await getServerSession(nextAuthOption)

	if (!session?.user) {
		redirect('/sign-in?callbackUrl=/create-foundation')
	}

	await requireCompletedOnboarding('/create-foundation')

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

	return (
		<CreateFoundationProvider>
			<div>
				<FieldMasthead
					id="create-foundation-title"
					title="Create a foundation"
					description="Set up a foundation profile to receive donations or bring your campaigns together."
					tone="lime"
				/>
				<div className="field-wrap py-8 md:py-12">
					<CreateFoundationForm />
				</div>
			</div>
		</CreateFoundationProvider>
	)
}
