import { afterAll, expect, mock, test } from 'bun:test'
import { NextRequest } from 'next/server'
import { isPasskeyAuthEnabled, showPasskeyForm } from '../lib/auth/passkey-availability'

const previousTarget = process.env.NEXT_PUBLIC_VERCEL_ENV
afterAll(() => {
	if (previousTarget === undefined) delete process.env.NEXT_PUBLIC_VERCEL_ENV
	else process.env.NEXT_PUBLIC_VERCEL_ENV = previousTarget
})

mock.module('~/auth/kindfi-supabase-adapter', () => ({ KindfiSupabaseAdapter: () => ({}) }))
mock.module('~/auth/kindfi-pollar.provider', () => ({ kindfiPollarProvider: { id: 'pollar' } }))
mock.module('~/auth/kindfi-webauthn.provider', () => ({
	kindfiWebAuthnProvider: { id: 'credentials' },
}))
mock.module('@packages/lib/db', () => ({
	getUser: mock(() => {
		throw new Error('Unexpected lookup')
	}),
	getChallenge: mock(),
	saveUser: mock(),
	deleteChallenge: mock(),
	saveChallenge: mock(),
}))
mock.module('@packages/lib/smart-account/server', () => ({ createSmartAccountDeployer: mock() }))
mock.module('~/lib/auth/signup-otp.service', () => ({ sendSignupVerificationOtp: mock() }))
mock.module('next-auth/middleware', () => ({ withAuth: (handler: unknown) => handler }))
mock.module('@packages/lib/supabase-server', () => ({ updateSession: async () => new Response() }))
mock.module('~/app/actions/csrf', () => ({
	validateCsrfToken: mock(),
	ensureCsrfTokenCookie: mock(),
}))
mock.module('~/lib/auth/rate-limit', () => ({
	enforceRateLimit: mock(),
	RateLimitExceededError: Error,
}))
mock.module('@packages/lib/supabase', () => ({ supabase: {} }))

test('production exposes only Pollar even with an explicit passkey URL or missing Pollar flag', async () => {
	process.env.NEXT_PUBLIC_VERCEL_ENV = 'production'
	expect(isPasskeyAuthEnabled()).toBe(false)
	expect(showPasskeyForm(true, 'passkey')).toBe(false)
	expect(showPasskeyForm(false, null)).toBe(false)
	const { nextAuthOption } = await import('../lib/auth/auth-options')
	expect(nextAuthOption.providers.map((provider) => provider.id)).toEqual(['pollar'])
})

test('production rejects all passkey handlers before reading a challenge or account', async () => {
	process.env.NEXT_PUBLIC_VERCEL_ENV = 'production'
	const handlers = [
		await import('../app/api/passkey/generate-auth-options/route'),
		await import('../app/api/passkey/verify-auth/route'),
		await import('../app/api/passkey/generate-registration-options/route'),
		await import('../app/api/passkey/verify-registration/route'),
	]
	for (const { POST } of handlers) {
		const response = await POST(new NextRequest('https://example.com', { method: 'POST' }))
		expect(response.status).toBe(404)
	}
})

test('production blocks the legacy signup and resend actions', async () => {
	process.env.NEXT_PUBLIC_VERCEL_ENV = 'production'
	const { signUpAction, resendSignUpOtpAction } = await import('../app/actions/sign-up')
	const blocked = { success: false, redirect: '/sign-up' }
	expect(await signUpAction(new FormData())).toMatchObject(blocked)
	expect(await resendSignUpOtpAction('test@example.com')).toMatchObject(blocked)
})

test('development keeps passkey testing available without overriding Pollar by default', () => {
	process.env.NEXT_PUBLIC_VERCEL_ENV = 'development'
	expect(isPasskeyAuthEnabled()).toBe(true)
	expect(showPasskeyForm(true, null)).toBe(false)
	expect(showPasskeyForm(true, 'passkey')).toBe(true)
	expect(showPasskeyForm(false, null)).toBe(true)
})

test('retired production enrollment URLs redirect before rendering, without forwarding email', async () => {
	process.env.NEXT_PUBLIC_VERCEL_ENV = 'production'
	const { default: middleware } = await import('../middleware')
	for (const path of ['/passkey-registration', '/otp-validation?email=test@example.com']) {
		const request = Object.assign(new NextRequest(new URL(path, 'https://example.com')), {
			nextauth: { token: null },
		})
		const response = await middleware(request, {} as Parameters<typeof middleware>[1])
		expect(response?.status).toBe(307)
		expect(response?.headers.get('location')).toBe('https://example.com/sign-up')
	}
})
