import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test'
import { verifyPollarAccessToken } from '../lib/pollar/bridge/verify-pollar-token'

const proof = {
	accessToken: 'fixture-token',
	pollarUserId: 'pollar-user',
	email: 'donor@example.com',
	network: 'testnet',
	authProvider: 'email',
	walletAddress: null,
}

const content = {
	userId: proof.pollarUserId,
	applicationId: 'test-app',
	network: 'testnet',
	wallet: null,
	profile: { email: proof.email, firstName: 'Sam', lastName: 'Taylor' },
	authProvider: 'email',
}

const config = {
	NEXTAUTH_SECRET: 'fixture-session-secret',
	NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
	NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fixture-anon',
	POLLAR_SECRET_KEY: 'fixture-server',
	POLLAR_API_BASE_URL: 'https://api.pollar.xyz',
	NEXT_PUBLIC_TRUSTLESS_WORK_NETWORK: 'testnet',
}
const original = Object.entries(config).map(([key]) => [key, process.env[key]] as const)
beforeEach(() => {
	Object.assign(process.env, config)
})
afterEach(() => {
	for (const [key, value] of original) {
		if (value === undefined) delete process.env[key]
		else process.env[key] = value
	}
})

test('verifies a walletless session with the Pollar Server API and uses its profile', async () => {
	using request = spyOn(globalThis, 'fetch').mockResolvedValue(
		Response.json({ success: true, code: 'SERVER_TOKEN_VERIFIED', content }),
	)
	const session = await verifyPollarAccessToken(proof)
	expect(request).toHaveBeenCalledWith(
		'https://server.api.pollar.xyz/v3/tokens/verify',
		expect.objectContaining({
			method: 'POST',
			body: JSON.stringify({ token: proof.accessToken }),
			headers: expect.objectContaining({ 'x-pollar-api-key': config.POLLAR_SECRET_KEY }),
		}),
	)
	expect(session).toMatchObject({
		email: proof.email,
		walletAddress: null,
		profile: { firstName: 'Sam', lastName: 'Taylor' },
	})
})

test('rejects a different verified identity or network', async () => {
	const response = () => Response.json({ success: true, content })
	using request = spyOn(globalThis, 'fetch')
		.mockResolvedValueOnce(response())
		.mockResolvedValueOnce(response())
		.mockResolvedValueOnce(response())
	await expect(verifyPollarAccessToken({ ...proof, pollarUserId: 'other' })).rejects.toThrow(
		'user id mismatch',
	)
	await expect(verifyPollarAccessToken({ ...proof, email: 'other@example.com' })).rejects.toThrow(
		'email does not match',
	)
	process.env.NEXT_PUBLIC_TRUSTLESS_WORK_NETWORK = 'mainnet'
	await expect(verifyPollarAccessToken(proof)).rejects.toThrow('network')
	expect(request).toHaveBeenCalledTimes(3)
})

test('does not fall back to client claims if Pollar rejects the application key', async () => {
	using request = spyOn(globalThis, 'fetch').mockResolvedValue(
		Response.json({ success: false, code: 'API_KEY_NOT_FOUND' }, { status: 404 }),
	)
	await expect(verifyPollarAccessToken(proof)).rejects.toThrow('API_KEY_NOT_FOUND')
	expect(request).toHaveBeenCalledTimes(1)
})

test('a verified wallet on mainnet uses the configured server path exactly once', async () => {
	process.env.POLLAR_API_BASE_URL = 'https://server.api.pollar.xyz/v3/'
	process.env.NEXT_PUBLIC_TRUSTLESS_WORK_NETWORK = 'mainnet'
	const address = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF'
	using request = spyOn(globalThis, 'fetch').mockResolvedValue(
		Response.json({
			success: true,
			content: { ...content, network: 'mainnet', wallet: { address, type: 'internal' } },
		}),
	)
	const session = await verifyPollarAccessToken({
		...proof,
		network: 'mainnet',
		walletAddress: address,
	})
	expect(request.mock.calls[0]?.[0]).toBe('https://server.api.pollar.xyz/v3/tokens/verify')
	expect(session.walletAddress).toBe(address)
})

test('a client-supplied email cannot replace a missing verified email', async () => {
	using request = spyOn(globalThis, 'fetch').mockResolvedValue(
		Response.json({ success: true, content: { ...content, profile: { email: null } } }),
	)
	await expect(verifyPollarAccessToken(proof)).rejects.toThrow('must include an email')
	expect(request).toHaveBeenCalledTimes(1)
})
