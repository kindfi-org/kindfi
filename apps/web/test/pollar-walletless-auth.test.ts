import { describe, expect, test } from 'bun:test'
import { pollarClientSessionProofSchema } from '../lib/pollar/bridge/pollar-client-session.schema'
import {
	getPollarWalletProfileFields,
	getPollarWalletProfileInsertFields,
	resolvePollarWalletAddress,
} from '../lib/pollar/bridge/profile-wallet-fields'
import { resolveVerifiedPollarWalletAddress } from '../lib/pollar/bridge/verify-pollar-token'

const walletlessProof = {
	accessToken: 'verified-access-token',
	pollarUserId: 'pollar-user-1',
	email: 'user@example.com',
	authProvider: 'google',
	network: 'testnet',
}

describe('wallet-optional Pollar server bridge', () => {
	test('accepts a verified walletless proof for login and explicit account linking', () => {
		expect(pollarClientSessionProofSchema.parse(walletlessProof)).toMatchObject(walletlessProof)
		expect(
			pollarClientSessionProofSchema.parse({ ...walletlessProof, walletAddress: null })
				.walletAddress,
		).toBeNull()
	})

	test('rejects malformed present wallet addresses while allowing no wallet', () => {
		expect(resolveVerifiedPollarWalletAddress(undefined, null)).toBeNull()
		expect(
			resolveVerifiedPollarWalletAddress(
				undefined,
				'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
			),
		).toBeNull()
		expect(() => resolveVerifiedPollarWalletAddress('not-a-stellar-address', null)).toThrow(
			'valid G-address',
		)
	})

	test('uses and validates an existing Pollar wallet when present', () => {
		const pollarAddress = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF'
		expect(resolveVerifiedPollarWalletAddress(pollarAddress, pollarAddress)).toBe(pollarAddress)
		expect(() =>
			resolveVerifiedPollarWalletAddress(
				pollarAddress,
				'GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB2',
			),
		).toThrow('wallet address mismatch')
	})

	test('omits wallet fields on walletless profile updates and inserts', () => {
		expect(getPollarWalletProfileFields(null)).toEqual({})
		expect(getPollarWalletProfileInsertFields(null)).toEqual({})
		expect(resolvePollarWalletAddress(null, null)).toBeNull()
	})

	test('preserves a stored Pollar wallet when a returning session is walletless', () => {
		const storedPollarAddress = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF'
		expect(resolvePollarWalletAddress(null, storedPollarAddress)).toBe(storedPollarAddress)
		expect(getPollarWalletProfileFields(null, storedPollarAddress)).toEqual({})
	})

	test('maps a Pollar wallet without replacing an independently linked external wallet', () => {
		const pollarAddress = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF'
		const externalAddress = 'GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB2'
		expect(getPollarWalletProfileFields(pollarAddress, externalAddress)).toEqual({
			pollarWalletAddress: pollarAddress,
		})
		expect(getPollarWalletProfileFields(pollarAddress)).toEqual({
			pollarWalletAddress: pollarAddress,
			externalWalletAddress: pollarAddress,
		})
	})
})
