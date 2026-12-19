import { createPollarWalletActivateRouteHandler } from '~/lib/pollar/donation-wallet-activation.service'

export const dynamic = 'force-dynamic'

/**
 * POST /api/pollar/wallets/activate
 *
 * Donation-scoped sponsored activation for a user's embedded Pollar Stellar wallet.
 * Expects `{ projectId, amount }` (in donation form units) and derives the user and
 * verified Pollar G-address server-side. Returns 200 only when the wallet is ready to sign.
 */
export const POST = createPollarWalletActivateRouteHandler()
