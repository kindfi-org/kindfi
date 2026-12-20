'use client'

import { useEffect, useRef } from 'react'
import { useStellarNetworkConfig } from '~/hooks/contexts/stellar-network.context'
import { useWallet } from '~/hooks/contexts/use-stellar-wallet.context'
import type { TrustlessSubmitResult } from '~/hooks/pollar/use-pollar-signer'
import {
	assertEmbeddedDonationOutcome,
	DonationCheckoutError,
	type DonationIntent,
	type DonationWalletChoice,
	prepareEmbeddedDonation,
	requireDonationAddress,
} from '~/lib/donations/donation-checkout'
import { prepareExternalDonationSigner } from '~/lib/donations/external-donation-signer'
import { useKindfiPollarClientState } from '~/lib/pollar/use-kindfi-pollar-client-state'
import {
	assertTrustlessSignerMatches,
	resolveSignableTransactionEnvelope,
} from '~/lib/utils/escrow/trustless-transaction-signing'

/** Donation-only selection; other escrow callers keep their existing signing facade. */
export function useDonationSigner(userId: string | undefined, choice: DonationWalletChoice) {
	const wallet = useWallet()
	const { networkPassphrase } = useStellarNetworkConfig()
	const { isConfigured, getClient } = useKindfiPollarClientState()
	const current = useRef({ userId, choice, networkPassphrase, generation: 0, wallet })
	if (
		current.current.userId !== userId ||
		current.current.choice !== choice ||
		current.current.networkPassphrase !== networkPassphrase
	) {
		current.current.generation++
	}
	Object.assign(current.current, { userId, choice, networkPassphrase, wallet })
	useEffect(
		() => () => {
			current.current.generation++
		},
		[],
	)

	const prepareDonationSigner = async (intent: DonationIntent, onSubmission: () => void) => {
		const generation = current.current.generation
		const assertCurrent = () => {
			if (
				!userId ||
				current.current.generation !== generation ||
				current.current.userId !== userId ||
				current.current.choice !== choice ||
				current.current.networkPassphrase !== networkPassphrase
			) {
				throw new DonationCheckoutError(
					'Your session or wallet choice changed. Review your donation.',
				)
			}
		}
		assertCurrent()
		if (choice === 'embedded') {
			const client = getClient()
			const address = await prepareEmbeddedDonation(client, intent, assertCurrent)
			const auth = client.getAuthState()
			const sessionId = auth.step === 'authenticated' ? auth.session.clientSessionId : null
			const assertSigner = async () => {
				assertCurrent()
				const state = client.getAuthState()
				const activeWallet = client.getWallet()
				if (
					state.step !== 'authenticated' ||
					!state.verified ||
					state.session.clientSessionId !== sessionId ||
					activeWallet?.custody !== 'internal'
				) {
					throw new DonationCheckoutError(
						'Your embedded wallet session changed. Review your donation.',
					)
				}
				assertTrustlessSignerMatches(requireDonationAddress(activeWallet.address), address, 'donor')
			}
			return {
				address,
				assertSigner,
				signAndSubmit: async (
					xdr: string,
					requiredSigner?: string,
				): Promise<TrustlessSubmitResult> => {
					await assertSigner()
					assertCurrent()
					assertTrustlessSignerMatches(address, requiredSigner ?? address, 'donor')
					assertTrustlessSignerMatches(
						resolveSignableTransactionEnvelope(xdr, networkPassphrase).source,
						address,
						'donor',
					)
					onSubmission()
					const result = await client.signAndSubmitTx(xdr)
					assertEmbeddedDonationOutcome(result)
					return { alreadySubmitted: true, hash: result.hash }
				},
			}
		}

		return prepareExternalDonationSigner({
			wallet: () => current.current.wallet,
			networkPassphrase,
			assertCurrent,
		})
	}

	return { prepareDonationSigner, embeddedAvailable: isConfigured }
}
