import { isClassicAccountAddress } from '@packages/lib/utils/wallet-address'
import type { PollarClient, SubmitOutcome, WalletInfo } from '@pollar/core'

export type DonationWalletChoice = 'external' | 'embedded'

export interface DonationIntent {
	projectId: string
	amount: number
}

export class DonationCheckoutError extends Error {}
export class DonationNotSubmittedError extends DonationCheckoutError {}

/** Only pinned-SDK outcomes that prove no donation occurred permit an automatic retry. */
export function assertEmbeddedDonationOutcome(
	result: SubmitOutcome,
): asserts result is Extract<SubmitOutcome, { status: 'success' }> {
	if (result.status === 'success') return
	if (
		result.status === 'error' &&
		((!result.hash &&
			['SDK_CONFIRMATION_DECLINED', 'SDK_CONFIRMATION_UNAVAILABLE', 'SDK_WALLET_REQUIRED'].includes(
				result.code ?? '',
			)) ||
			(result.hash && result.resultCode === 'tx_failed'))
	) {
		throw new DonationNotSubmittedError(
			'Your donation was not completed. You can review it and try again.',
		)
	}
	throw new DonationCheckoutError(
		result.status === 'pending'
			? `Donation confirmation pending (${result.hash}). Check its status before trying again.`
			: 'Your wallet has not confirmed the donation. Check its activity before trying again.',
	)
}

/** Synchronous admission closes the gap before React can disable the submit button. */
export class DonationAttempt {
	busy = false
	submissionStarted = false
	needsReview = false

	begin(): boolean {
		if (this.busy || this.needsReview) return false
		this.busy = true
		this.submissionStarted = false
		return true
	}

	finish(failed: boolean): void {
		this.needsReview = failed && this.submissionStarted
		this.busy = false
	}
}

export async function prepareDonationCheckout<Escrow, Signer>({
	amount,
	minimum,
	preflight,
	resolveEscrow,
	prepareSigner,
}: {
	amount: number
	minimum: number
	preflight: () => Promise<boolean>
	resolveEscrow: () => Promise<Escrow>
	prepareSigner: () => Promise<Signer>
}): Promise<{ escrow: Escrow; signer: Signer } | null> {
	assertDonationAmount(amount, minimum)
	if (!(await preflight())) return null
	const escrow = await resolveEscrow()
	const signer = await prepareSigner()
	return { escrow, signer }
}

export function assertDonationAmount(amount: number, minimum: number): void {
	if (!Number.isFinite(amount) || amount <= 0 || amount < minimum || amount > 1_000_000) {
		throw new DonationCheckoutError(`Enter a donation between $${minimum} and $1,000,000.`)
	}
}

export function requireDonationAddress(address: string | null | undefined): string {
	if (!isClassicAccountAddress(address)) {
		throw new DonationCheckoutError('Choose a classic Stellar wallet (G-address) to donate.')
	}
	return address
}

export async function activateDonationWallet(intent: DonationIntent): Promise<void> {
	const response = await fetch('/api/pollar/wallets/activate', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(intent),
	})
	if (!response.ok) {
		throw new DonationCheckoutError('Your embedded wallet is not ready. Please retry shortly.')
	}
}

type EmbeddedClient = Pick<
	PollarClient,
	'ready' | 'getAuthState' | 'getWallet' | 'createWallet' | 'refreshWalletState'
>

/** Called only after a confirmed, valid donation and its compliance preflight. */
export async function prepareEmbeddedDonation(
	client: EmbeddedClient,
	intent: DonationIntent,
	assertCurrent: () => void,
	{
		activate = activateDonationWallet,
		wait = () => new Promise<void>((resolve) => setTimeout(resolve, 1_000)),
		attempts = 30,
	}: {
		activate?: (intent: DonationIntent) => Promise<void>
		wait?: () => Promise<void>
		attempts?: number
	} = {},
): Promise<string> {
	await client.ready()
	assertCurrent()
	const auth = client.getAuthState()
	if (auth.step !== 'authenticated' || !auth.verified) {
		throw new DonationCheckoutError('Sign in to your embedded wallet before donating.')
	}
	const sessionId = auth.session.clientSessionId
	const assertSession = () => {
		assertCurrent()
		const current = client.getAuthState()
		if (
			current.step !== 'authenticated' ||
			!current.verified ||
			current.session.clientSessionId !== sessionId
		) {
			throw new DonationCheckoutError('Your wallet session changed. Please review your donation.')
		}
	}
	let wallet = client.getWallet()
	if (!wallet) {
		await client.createWallet()
		assertSession()
		wallet = client.getWallet()
	}
	const requireEmbedded = (value: WalletInfo | null): string => {
		if (!value || value.custody !== 'internal' || (value.chain && value.chain !== 'STELLAR')) {
			throw new DonationCheckoutError('An embedded classic Stellar wallet is required.')
		}
		return requireDonationAddress(value.address)
	}
	const address = requireEmbedded(wallet)
	let activationRequested = false
	for (let attempt = 0; attempt < attempts; attempt++) {
		const readiness = await client.refreshWalletState()
		assertSession()
		wallet = client.getWallet()
		if (requireEmbedded(wallet) !== address) {
			throw new DonationCheckoutError('Your embedded wallet changed. Please review your donation.')
		}
		if (readiness === 'READY') return address
		if (readiness === null || readiness === 'FAILED') {
			throw new DonationCheckoutError('Unable to confirm wallet readiness. Please retry shortly.')
		}
		// Immediate funding and CREATING must settle without a second funding request.
		if (readiness === 'NONE' && wallet?.fundingMode === 'DEFERRED' && !activationRequested) {
			activationRequested = true
			await activate(intent)
			assertSession()
		}
		await wait()
		assertSession()
	}
	throw new DonationCheckoutError(
		'Your wallet is still preparing. Your donation has not been sent.',
	)
}
