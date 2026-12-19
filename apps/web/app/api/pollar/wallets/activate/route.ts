import type { NextRequest } from 'next/server'
import { getAuthenticatedSession } from '~/lib/auth/server-action-auth'
import { withRateLimit } from '~/lib/middleware/rate-limit'
import { createPollarWalletActivatePostHandler } from '~/lib/pollar/donation-wallet-activation.service'

export const dynamic = 'force-dynamic'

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
export const POST = withRateLimit(
	{
		preset: 'moderate',
		identifier: getActivationRateLimitIdentifier,
	},
	activateHandler,
)
