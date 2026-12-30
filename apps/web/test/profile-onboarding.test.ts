import { beforeEach, expect, mock, test } from 'bun:test'
import type { AccountProfileRow } from '../lib/onboarding/load-account-profile'

const user = {
	id: '11111111-1111-4111-8111-111111111111',
	email: 'donor@example.com',
	role: 'pending',
	onboardingProvider: 'pollar',
}
const donor: AccountProfileRow = {
	role: 'donor',
	display_name: 'Taylor',
	bio: null,
	image_url: null,
	slug: 'taylor',
	created_at: '2026-01-01T00:00:00Z',
	onboarding_provider: 'pollar',
	pollar_wallet_address: null,
	external_wallet_address: null,
	product_tour_completed_at: null,
	onboarding_step: 'personal_info',
	onboarding_completed_at: null,
}
let profile: AccountProfileRow | null
let signedIn: boolean
let legacySchema: boolean

beforeEach(() => {
	profile = { ...donor }
	signedIn = true
	legacySchema = false
})

const query = {
	from: () => ({
		select: (columns: string) => ({
			eq: (_column: string, id: string) => ({
				single: async () => {
					if (columns.includes('email') || columns.includes('*')) {
						return { data: null, error: { code: '42501', message: 'permission denied' } }
					}
					return { data: profile && id === user.id ? { role: profile.role } : null, error: null }
				},
				maybeSingle: async () => {
					if (legacySchema && columns.includes('product_tour_completed_at')) {
						return {
							data: null,
							error: {
								code: '42703',
								message: 'column profiles.product_tour_completed_at does not exist',
							},
						}
					}
					const fields = columns.split(',').map((s) => s.trim())
					const data =
						profile && id === user.id
							? Object.fromEntries(Object.entries(profile).filter(([key]) => fields.includes(key)))
							: null
					return { data, error: null }
				},
			}),
		}),
	}),
}

mock.module('next-auth', () => ({ getServerSession: async () => (signedIn ? { user } : null) }))
mock.module('~/lib/auth/auth-options', () => ({ nextAuthOption: {} }))
mock.module('~/lib/auth/server-action-auth', () => ({
	requireAuthenticatedSession: async () => ({ user }),
	toServerActionFailure: () => ({ error: 'Unauthorized' }),
	enforceRateLimit: async () => {},
	validateInput: (_schema: unknown, input: unknown) => input,
}))
mock.module('~/lib/logger', () => ({
	Logger: class {
		error() {}
		info() {}
	},
	logger: { error() {} },
}))
mock.module('@packages/lib/supabase', () => ({ supabase: query }))
mock.module('@packages/lib/supabase-server', () => ({
	createSupabaseServerClient: async () => query,
}))
mock.module('@packages/lib/smart-account', () => ({ isSmartAccountEnabled: () => false }))
mock.module('~/lib/kyc/session-service', () => ({
	getCanonicalKycStatusForUser: async () => 'pending',
}))
mock.module('~/components/sections/profile/profile-dashboard', () => ({
	ProfileDashboard: () => null,
}))
mock.module('~/components/sections/profile/dashboard/profile-dashboard-v2', () => ({
	ProfileDashboardV2: () => null,
}))

const { default: ProfilePage } = await import('../app/(routes)/profile/page')
const { createSessionAction } = await import('../app/actions/auth')
const { requireOnboardingCompleteForAction, requireCompletedOnboarding } = await import(
	'../lib/onboarding/guard'
)
const openProfile = () => ProfilePage({ searchParams: Promise.resolve({ section: 'settings' }) })
const login = (callbackUrl?: string) => createSessionAction({ userId: user.id, callbackUrl })

test('pre-login routing works without a session and does not disclose account data', async () => {
	signedIn = false
	const result = await login()
	expect(result).toMatchObject({ success: true, redirect: '/profile' })
	expect(result.data).toBeUndefined()
	profile = null
	expect((await login()).success).toBe(false)
})

test('returning Pollar donor keeps their provider and dashboard on the pre-onboarding schema', async () => {
	legacySchema = true
	profile = { ...donor, bio: 'I support local projects.' }
	expect((await openProfile()).props.user.profile.onboarding_provider).toBe('pollar')
})

test.each([
	'donor',
	'creator',
	'admin',
] as const)('%s accounts without a bio can sign in and open their profile even with a stale session role', async (role) => {
	profile = { ...donor, role }
	expect((await login('/profile?section=settings')).redirect).toBe('/profile?section=settings')
	expect((await openProfile()).props.user.profile.role).toBe(role)
	expect(await requireOnboardingCompleteForAction(user.id)).toMatchObject({
		code: 'ONBOARDING_REQUIRED',
	})
	await expect(requireCompletedOnboarding('/create-project')).rejects.toMatchObject({
		digest: expect.stringContaining(';/onboarding;'),
	})
})

test('legacy passkey accounts with roles also get their profile and only safe callbacks', async () => {
	profile = { ...donor, onboarding_provider: 'legacy_passkey' }
	expect((await login('//external.example')).redirect).toBe('/profile')
	expect((await openProfile()).props.user.profile.onboarding_provider).toBe('legacy_passkey')
})

test.each([
	'pending',
	null,
] as const)('a user with role %s still needs to select a role', async (role) => {
	profile = { ...donor, role }
	expect((await login()).redirect).toBe('/onboarding')
	await expect(openProfile()).rejects.toMatchObject({
		digest: expect.stringContaining(';/onboarding;'),
	})
})

test('completed accounts can perform protected actions', async () => {
	profile = {
		...donor,
		bio: 'I support local projects.',
		onboarding_completed_at: donor.created_at,
		onboarding_step: 'completed',
	}
	expect(await requireOnboardingCompleteForAction(user.id)).toBeNull()
})

test('signed out users must sign in', async () => {
	signedIn = false
	await expect(openProfile()).rejects.toMatchObject({
		digest: expect.stringContaining(';/sign-in?callbackUrl=/profile;'),
	})
})

test('a temporary missing profile never grants access to a protected page or action', async () => {
	profile = null
	expect((await requireCompletedOnboarding('/onboarding')).state.isComplete).toBe(false)
	await expect(requireCompletedOnboarding('/create-foundation')).rejects.toMatchObject({
		digest: expect.stringContaining(';/onboarding;'),
	})
	expect(await requireOnboardingCompleteForAction(user.id)).toMatchObject({
		code: 'ONBOARDING_REQUIRED',
	})
})

test('a role and bio alone let users view their profile but still require saving onboarding', async () => {
	profile = { ...donor, bio: 'I support local projects.' }
	expect((await openProfile()).props.user.profile.role).toBe('donor')
	const { state } = await requireCompletedOnboarding('/onboarding')
	expect(state).toMatchObject({ isComplete: false, hasPersonalInfo: true, step: 'personal_info' })
})
