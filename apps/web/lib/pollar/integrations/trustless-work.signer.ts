import type { PollarClient } from '@pollar/core'

/**
 * Signs a Trustless Work unsigned XDR via Pollar custodial wallet.
 * Used by donation and escrow flows when onboarding_provider === 'pollar'.
 */
export const signTrustlessWorkXdrWithPollar = async (client: PollarClient, unsignedXdr: string) => {
	await client.ready()
	const outcome = await client.signAndSubmitTx(unsignedXdr)

	if (outcome.status === 'error') {
		throw new Error(outcome.message ?? outcome.details ?? 'Pollar signing failed')
	}

	if (outcome.status === 'cosign_pending') {
		throw new Error('Pollar is waiting for a co-signer to approve this transaction.')
	}

	return outcome
}
