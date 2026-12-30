import { updateSession } from '@packages/lib/supabase-server'
import { NextResponse } from 'next/server'
import { type NextRequestWithAuth, withAuth } from 'next-auth/middleware'
import { logger } from '@/lib/logger'
import { ensureCsrfTokenCookie } from '~/app/actions/csrf'
import { isPasskeyAuthEnabled } from '~/lib/auth/passkey-availability'

// * Infer the type of the first parameter of updateSession
type ExpectedRequestType = Parameters<typeof updateSession>[0]

// Auth protected path prefixes / exact matches
const AUTH_PROTECTED_PATHS = ['/create-project', '/create-foundation', '/profile', '/onboarding']
// const AUTH_PROTECTED_PATHS: string[] = []

function isProtectedPath(pathname: string) {
	if (AUTH_PROTECTED_PATHS.includes(pathname)) {
		return true
	}

	// Project and foundation manage areas (including sub-routes)
	if (pathname.startsWith('/projects/') && pathname.includes('/manage')) {
		return true
	}

	if (pathname.startsWith('/foundations/') && pathname.includes('/manage')) {
		return true
	}

	return false
}

const AUTH_PAGES = ['/sign-in', '/sign-up', '/reset-password', '/reset-account']

/** NextAuth stores the user id on `sub`. Older cookies also copied it to `id`. */
const sessionSubject = (token: { sub?: string } | null | undefined): string | undefined => {
	const id = (token as { id?: unknown } | null | undefined)?.id
	if (typeof token?.sub === 'string' && token.sub.length > 0) {
		return token.sub
	}
	if (typeof id === 'string' && id.length > 0) {
		return id
	}
	return undefined
}

export default withAuth(
	async function middleware(req: NextRequestWithAuth) {
		try {
			const { pathname } = req.nextUrl

			// Redirect before React renders and discard legacy OTP email parameters.
			if (
				!isPasskeyAuthEnabled() &&
				(pathname === '/passkey-registration' || pathname === '/otp-validation')
			) {
				return NextResponse.redirect(new URL('/sign-up', req.url))
			}

			await ensureCsrfTokenCookie()
			// Getting token from encrypted cookie - NextAuth handles decryption
			const token = req.nextauth?.token ?? null
			const subject = sessionSubject(token)

			// Redirect unauthenticated access to protected paths only
			if (isProtectedPath(pathname) && !subject) {
				logger.warn('⚠️ Unauthorized access attempt to:', pathname)
				const url = req.nextUrl.clone()
				url.pathname = '/sign-in'
				url.searchParams.set('callbackUrl', pathname)
				return NextResponse.redirect(url)
			}

			// Pass through Supabase session refresh logic
			return await updateSession(req as unknown as ExpectedRequestType, null)
		} catch (error) {
			logger.error('Middleware error:', error)
			return NextResponse.next({
				request: { headers: req.headers },
			})
		}
	},
	{
		pages: {
			signIn: '/sign-in',
			signOut: '/sign-out',
			error: '/error',
		},
		callbacks: {
			authorized: ({ token, req }) => {
				const pathname = req.nextUrl.pathname
				// Always allow auth utility pages & public paths
				if (AUTH_PAGES.includes(pathname)) return true
				// Enforce auth only for protected paths
				if (isProtectedPath(pathname)) return Boolean(sessionSubject(token))
				return true
			},
		},
	},
)

export const config = {
	matcher: [
		// Exclude NextAuth API routes explicitly at the matcher level too
		'/((?!_next/static|_next/image|favicon.ico|api/auth|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
	],
}
