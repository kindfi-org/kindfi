import { beforeEach, expect, mock, test } from 'bun:test'

const profile = {
	id: 'kindfi-user',
	email: 'member@example.com' as string | null,
	pollarUserId: 'pollar-user',
	role: 'donor',
	onboardingProvider: 'pollar',
	pollarWalletAddress: null,
}
const device = {
	userId: profile.id,
	credentialId: 'registered-credential',
	identifier: 'member@example.com',
}
const passkey = {
	userId: profile.id,
	email: 'Member@Example.com',
	credentialId: device.credentialId,
	pubKey: '',
	address: '0x',
}

const proof = {
	pollarUserId: profile.pollarUserId,
	accessToken: 'fixture',
	network: 'testnet',
	email: 'linked@example.com',
	authProvider: 'email',
	walletAddress: null,
}
let enabled = true

beforeEach(() => {
	enabled = true
	profile.email = device.identifier
})

type Row = Record<string, unknown>
const profiles = { id: 'id', email: 'email', pollarUserId: 'pollarUserId' }
const devices = { userId: 'userId', credentialId: 'credentialId', identifier: 'identifier' }
mock.module('@packages/drizzle', () => ({
	profiles,
	devices,
	eq: (column: string, value: string) => (row: Row) => row[column] === value,
	and:
		(...checks: ((row: Row) => boolean)[]) =>
		(row: Row) =>
			checks.every((check) => check(row)),
	db: {
		select: (fields: Row) => ({
			from: (table: unknown) => ({
				where: (matches: (row: Row) => boolean) => ({
					limit: async () => {
						const row: Row = table === profiles ? profile : device
						return matches(row)
							? [Object.fromEntries(Object.keys(fields).map((key) => [key, row[key]]))]
							: []
					},
				}),
			}),
		}),
	},
}))
mock.module('@packages/lib/pollar', () => ({ isPollarOnboardingEnabled: () => enabled }))
mock.module('~/lib/pollar/bridge/verify-pollar-token', () => ({
	verifyPollarAccessToken: async () => proof,
}))

const { kindfiWebAuthnProvider } = await import('../auth/kindfi-webauthn.provider')
const { kindfiPollarProvider } = await import('../auth/kindfi-pollar.provider')

// NextAuth v4 keeps the application callbacks in options until it normalizes each provider.
const { authorize: authorizePasskey } = (
	kindfiWebAuthnProvider as { options: typeof kindfiWebAuthnProvider }
).options
const { authorize: authorizePollar } = (
	kindfiPollarProvider as { options: typeof kindfiPollarProvider }
).options

test('passkeys use the stored email, accept case differences and require the registered credential', async () => {
	expect(await authorizePasskey(passkey, {})).toMatchObject({
		id: profile.id,
		email: profile.email,
	})
	await expect(authorizePasskey({ ...passkey, email: 'wrong@example.com' }, {})).rejects.toThrow(
		'Authentication failed',
	)
	await expect(authorizePasskey({ ...passkey, credentialId: 'other' }, {})).rejects.toThrow(
		'Authentication failed',
	)
})

test('a legacy passkey without profile email must match its registered identifier', async () => {
	profile.email = null
	expect(await authorizePasskey(passkey, {})).toMatchObject({ email: device.identifier })
	await expect(authorizePasskey({ ...passkey, email: 'wrong@example.com' }, {})).rejects.toThrow(
		'Authentication failed',
	)
})

test('Pollar uses its verified linked identity even if the legacy profile email differs', async () => {
	const credentials = { pollarSessionJson: JSON.stringify(proof) }
	expect(await authorizePollar(credentials, {})).toMatchObject({
		id: profile.id,
		email: proof.email,
	})
	enabled = false
	expect(await authorizePollar(credentials, {})).toBeNull()
})
