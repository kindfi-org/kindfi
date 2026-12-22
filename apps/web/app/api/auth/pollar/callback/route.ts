import { isPollarOnboardingEnabled } from '@packages/lib/pollar'
import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { logger } from '@/lib/logger'
import { requireAuthenticatedSession } from '~/lib/auth/server-action-auth'
import { linkPollarUserToKindFi } from '~/lib/pollar/bridge/link-pollar-user'
import { pollarClientSessionProofSchema } from '~/lib/pollar/bridge/pollar-client-session.schema'
import { verifyPollarAccessToken } from '~/lib/pollar/bridge/verify-pollar-token'

const callbackSchema = pollarClientSessionProofSchema.extend({
	linkToExistingUserId: z.string().uuid().optional(),
})

/**
 * POST /api/auth/pollar/callback
 * Verifies Pollar SDK token and links/creates KindFi profile.
 */
export async function POST(req: NextRequest) {
	if (!isPollarOnboardingEnabled()) {
		return NextResponse.json({ error: 'Pollar onboarding is disabled' }, { status: 403 })
	}

	try {
		const body = await req.json()
		const parsed = callbackSchema.safeParse(body)
		if (!parsed.success) {
			return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
		}
		if (parsed.data.linkToExistingUserId) {
			const session = await requireAuthenticatedSession('pollar-link')
			if (session.user.id !== parsed.data.linkToExistingUserId) {
				return NextResponse.json({ error: 'Cannot link Pollar to another user' }, { status: 403 })
			}
		}

		const verified = await verifyPollarAccessToken(parsed.data)
		const linked = await linkPollarUserToKindFi(verified, {
			linkToExistingUserId: parsed.data.linkToExistingUserId,
		})

		return NextResponse.json({
			success: true,
			userId: linked.userId,
			email: linked.email,
			walletAddress: linked.walletAddress,
			isNewUser: linked.isNewUser,
			onboardingProvider: linked.onboardingProvider,
		})
	} catch (error) {
		logger.error('[Pollar] callback failed', error)
		return NextResponse.json(
			{ error: error instanceof Error ? error.message : 'Pollar callback failed' },
			{ status: 401 },
		)
	}
}
