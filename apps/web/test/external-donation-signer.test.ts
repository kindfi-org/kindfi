import { describe, expect, test } from 'bun:test'
import { Account, Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk'
import { prepareExternalDonationSigner } from '../lib/donations/external-donation-signer'

// Deterministic test-only accounts; never funded or used for network requests.
const donor = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(1))
const other = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(2))
const unsigned = () =>
	new TransactionBuilder(new Account(donor.publicKey(), '1'), {
		fee: '100',
		networkPassphrase: Networks.TESTNET,
	})
		.setTimeout(30)
		.build()

function fixture() {
	let address = donor.publicKey()
	let connected = false
	let connects = 0
	let signs = 0
	let current = true
	const wallet = {
		get isConnected() {
			return connected
		},
		connect: async () => {
			connects++
			connected = true
		},
		getAddress: async () => address,
		signTransaction: async (xdr: string, required: string) => {
			signs++
			expect(required).toBe(donor.publicKey())
			const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET)
			tx.sign(donor)
			return tx.toXDR()
		},
	}
	return {
		wallet,
		prepare: () =>
			prepareExternalDonationSigner({
				wallet: () => wallet,
				networkPassphrase: Networks.TESTNET,
				assertCurrent: () => {
					if (!current) throw new Error('session changed')
				},
			}),
		setAddress: (value: string) => {
			address = value
		},
		invalidate: () => {
			current = false
		},
		counts: () => ({ connects, signs }),
	}
}

describe('external donation signer', () => {
	test('connect reads the fresh address and signs only with the captured donor', async () => {
		const f = fixture()
		const signer = await f.prepare()
		expect(signer.address).toBe(donor.publicKey())
		const result = await signer.signAndSubmit(unsigned().toXDR(), signer.address)
		expect(result.alreadySubmitted).toBe(false)
		expect(result.signedXdr).toBeString()
		expect(f.counts()).toEqual({ connects: 1, signs: 1 })
	})

	test('connect cancellation never signs', async () => {
		const f = fixture()
		f.wallet.connect = async () => {
			throw new Error('cancelled')
		}
		await expect(f.prepare()).rejects.toThrow('cancelled')
		expect(f.counts().signs).toBe(0)
	})

	test('provider failure leaves donation available for a safe signing retry', async () => {
		const f = fixture()
		const signer = await f.prepare()
		const originalSign = f.wallet.signTransaction
		f.wallet.signTransaction = async () => {
			throw new Error('provider unavailable')
		}
		await expect(signer.signAndSubmit(unsigned().toXDR(), signer.address)).rejects.toThrow(
			'provider unavailable',
		)
		f.wallet.signTransaction = originalSign
		expect((await signer.signAndSubmit(unsigned().toXDR(), signer.address)).alreadySubmitted).toBe(
			false,
		)
	})

	test('changed selected address prevents signing an XDR built for the first donor', async () => {
		const f = fixture()
		const signer = await f.prepare()
		f.setAddress(other.publicKey())
		await expect(signer.signAndSubmit(unsigned().toXDR(), signer.address)).rejects.toThrow(
			'does not match',
		)
		expect(f.counts().signs).toBe(0)
	})

	test('changed address during the signing prompt discards the signed XDR', async () => {
		const f = fixture()
		const signer = await f.prepare()
		const originalSign = f.wallet.signTransaction
		f.wallet.signTransaction = async (xdr, required) => {
			const signed = await originalSign(xdr, required)
			f.setAddress(other.publicKey())
			return signed
		}
		await expect(signer.signAndSubmit(unsigned().toXDR(), signer.address)).rejects.toThrow(
			'does not match',
		)
	})

	test('session/network invalidation during preparation or signing stops the operation', async () => {
		const f = fixture()
		const signer = await f.prepare()
		f.invalidate()
		await expect(signer.signAndSubmit(unsigned().toXDR(), signer.address)).rejects.toThrow(
			'session changed',
		)
		expect(f.counts().signs).toBe(0)
	})

	test('a mismatched required signer never reaches the wallet', async () => {
		const f = fixture()
		const signer = await f.prepare()
		await expect(signer.signAndSubmit(unsigned().toXDR(), other.publicKey())).rejects.toThrow(
			'does not match',
		)
		expect(f.counts().signs).toBe(0)
	})

	test('an XDR for another source never reaches the wallet', async () => {
		const f = fixture()
		const signer = await f.prepare()
		const wrong = new TransactionBuilder(new Account(other.publicKey(), '1'), {
			fee: '100',
			networkPassphrase: Networks.TESTNET,
		})
			.setTimeout(30)
			.build()
		await expect(signer.signAndSubmit(wrong.toXDR(), signer.address)).rejects.toThrow(
			'does not match',
		)
		expect(f.counts().signs).toBe(0)
	})

	test('a contract address cannot become the donation signer', async () => {
		const f = fixture()
		f.setAddress(`C${'A'.repeat(55)}`)
		await expect(f.prepare()).rejects.toThrow('G-address')
	})
})
