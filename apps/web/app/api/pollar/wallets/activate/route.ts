import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { logger } from '@/lib/logger'
import { RateLimiter } from '~/lib/auth/rate-limiter'
import { getAuthenticatedSession } from '~/lib/auth/server-action-auth'
import { createPollarWalletActivatePostHandler } from '~/lib/pollar/donation-wallet-activation.service'

export const dynamic = 'force-dynamic'

// Mirrors the shared `moderate` preset (10 req/min, 30 min block).
const ACTIVATION_RATE_LIMIT = {
	configId: 'moderate',
	maxAttempts: 10,
	windowSecs: 60,
	blockSecs: 1800,
} as const
const activateHandler = createPollarWalletActivatePostHandler()

async function getActivationRateLimitIdentifier(req: NextRequest): Promise<string> {
	const session = await getAuthenticatedSession()
	if (session?.user?.id) {
		return session.user.id
	}

	const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
	return forwarded || 'anonymous'
}

/**
 * POST /api/pollar/wallets/activate
 *
 * Donation-scoped sponsored activation for a user's embedded Pollar Stellar wallet.
 * Expects `{ projectId, amount }` (in donation form units) and derives the user and
 * verified Pollar G-address server-side. Returns 200 only when the wallet is ready to sign.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
	const limiter = new RateLimiter(ACTIVATION_RATE_LIMIT)

	let attemptsRemaining: number | undefined
	try {
		const id = await getActivationRateLimitIdentifier(req)
		const rateLimitResult = await limiter.increment(id, req.nextUrl.pathname)

		if (rateLimitResult.isBlocked) {
			return NextResponse.json(
				{
					success: false,
					ready: false,
					outcome: 'recoverable_failure',
					code: 'RATE_LIMITED',
					retryable: true,
					retryAfterSeconds: ACTIVATION_RATE_LIMIT.blockSecs,
					error: 'Too many requests. Please try again later.',
				},
				{
					status: 429,
					headers: {
						'Cache-Control': 'no-store',
						'Retry-After': ACTIVATION_RATE_LIMIT.blockSecs.toString(),
					},
				},
			)
		}

		attemptsRemaining = rateLimitResult.attemptsRemaining ?? 0
	} catch (error) {
		logger.warn('[RateLimit] Redis unavailable for Pollar wallet activation, failing open:', error)
	}

	try {
		const response = await activateHandler(req)
		if (attemptsRemaining !== undefined) {
			response.headers.set('X-RateLimit-Remaining', String(attemptsRemaining))
		}
		return response
	} catch (error) {
		logger.error('[Pollar] Unhandled error in POST /api/pollar/wallets/activate:', error)
		return NextResponse.json(
			{
				success: false,
				ready: false,
				outcome: 'recoverable_failure',
				code: 'INTERNAL_ERROR',
				retryable: true,
				error: 'Wallet activation failed unexpectedly. Please retry.',
			},
			{
				status: 500,
				headers: { 'Cache-Control': 'no-store' },
			},
		)
	}
}
