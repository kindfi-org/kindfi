import type { TrustlessSubmitResult } from '~/hooks/pollar/use-pollar-signer'
import {
	assertSignedTrustlessTransaction,
	assertTrustlessSignerMatches,
	resolveSignableTransactionEnvelope,
} from '~/lib/utils/escrow/trustless-transaction-signing'
import { requireDonationAddress } from './donation-checkout'

interface ExternalDonationWallet {
	isConnected: boolean
	connect: () => Promise<void>
	getAddress: () => Promise<string>
	signTransaction: (xdr: string, signer: string) => Promise<string>
}

/** No embedded-client dependency: an external donation cannot provision or activate Pollar. */
export async function prepareExternalDonationSigner({
	wallet,
	networkPassphrase,
	assertCurrent,
}: {
	wallet: () => ExternalDonationWallet
	networkPassphrase: string
	assertCurrent: () => void
}) {
	assertCurrent()
	if (!wallet().isConnected) await wallet().connect()
	assertCurrent()
	const address = requireDonationAddress(await wallet().getAddress())
	assertCurrent()
	const assertSigner = async () => {
		assertCurrent()
		const activeAddress = await wallet().getAddress()
		assertCurrent()
		assertTrustlessSignerMatches(requireDonationAddress(activeAddress), address, 'donor')
	}
	return {
		address,
		assertSigner,
		signAndSubmit: async (xdr: string, requiredSigner?: string): Promise<TrustlessSubmitResult> => {
			await assertSigner()
			assertCurrent()
			assertTrustlessSignerMatches(address, requiredSigner ?? address, 'donor')
			assertTrustlessSignerMatches(
				resolveSignableTransactionEnvelope(xdr, networkPassphrase).source,
				address,
				'donor',
			)
			const signedXdr = await wallet().signTransaction(xdr, address)
			await assertSigner()
			assertCurrent()
			assertSignedTrustlessTransaction(signedXdr, address, networkPassphrase)
			return { alreadySubmitted: false, signedXdr }
		},
	}
}
