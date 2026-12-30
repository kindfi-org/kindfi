import { appEnvConfig } from '@packages/lib/config'
import { isExternalStellarWalletAddress } from '@packages/lib/utils/wallet-address'
import type { z } from 'zod'
import { logger } from '@/lib/logger'

import { getPollarNetwork } from '../config'
import { resolvePollarServerApiBaseUrl } from '../server-api'
import type { pollarClientSessionProofSchema } from './pollar-client-session.schema'

export type PollarClientSessionProof = z.infer<typeof pollarClientSessionProofSchema>

export interface PollarVerifiedSession {
	pollarUserId: string
	email: string | null
	walletAddress: string | null
	authProvider: string | null
	network: string
	expiresAt: string | null
	profile?: {
		firstName?: string | null
		lastName?: string | null
		avatar?: string | null
	}
}

interface PollarApiEnvelope<T> {
	content?: T
	code?: string
	success: boolean
	message?: string
}

interface PollarVerifiedTokenContent {
	userId: string
	applicationId?: string
	expiresAt?: string | number
	network?: string
	wallet?: {
		address?: string
		network?: string
	} | null
	profile?: {
		email?: string | null
		firstName?: string | null
		lastName?: string | null
		// Older Server API versions used the SDK's snake_case profile fields.
		mail?: string | null
		first_name?: string | null
		last_name?: string | null
		avatar?: string | null
	}
	authProvider?: string | null
}

const getPollarServerConfig = () => {
	const { pollar } = appEnvConfig('web').externalApis
	const baseUrl = resolvePollarServerApiBaseUrl(pollar.apiBaseUrl)
	return {
		secretKey: pollar.secretKey.trim(),
		baseUrl,
		// External user registration is only available in v1.
		managementBaseUrl: baseUrl.replace(/\/v\d+$/i, ''),
	}
}

const parsePollarJson = <T>(text: string): T => {
	try {
		return JSON.parse(text) as T
	} catch {
		throw new Error('Pollar API returned a non-JSON response')
	}
}

const mapTokenVerifyError = (code: string | undefined, status: number): string => {
	switch (code) {
		case 'SDK_AUTH_TOKEN_EXPIRED':
			return 'Pollar session has expired. Please sign in again.'
		case 'SDK_AUTH_INVALID_TOKEN':
			return 'Pollar access token is invalid. Please sign in again.'
		case 'SDK_TOKEN_WRONG_APPLICATION':
			return 'Pollar token does not match this app. Ensure publishable and secret keys are from the same Pollar application and network.'
		case 'API_KEY_TYPE_NOT_ALLOWED':
			return 'POLLAR_SECRET_KEY must be a secret key (sec_testnet_… or sec_mainnet_…), not a publishable key.'
		default:
			return `Pollar access token verification failed (${code ?? `HTTP_${status}`})`
	}
}

const verifyTokenWithPollarApi = async (
	accessToken: string,
): Promise<PollarVerifiedTokenContent> => {
	const { secretKey, baseUrl } = getPollarServerConfig()
	if (!secretKey) {
		throw new Error('POLLAR_SECRET_KEY is not configured')
	}

	const response = await fetch(`${baseUrl}/tokens/verify`, {
		method: 'POST',
		headers: {
			'x-pollar-api-key': secretKey,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({ token: accessToken }),
		cache: 'no-store',
	})

	const text = await response.text()

	const payload = parsePollarJson<PollarApiEnvelope<PollarVerifiedTokenContent>>(text)

	if (!response.ok || !payload.success || !payload.content) {
		const message = mapTokenVerifyError(payload.code, response.status)
		logger.warn('[Pollar] token verify failed', {
			status: response.status,
			code: payload.code,
		})
		throw new Error(message)
	}

	return payload.content
}

const normalizeExpiresAt = (expiresAt: string | number | undefined): string | null => {
	if (expiresAt === undefined || expiresAt === null) {
		return null
	}

	if (typeof expiresAt === 'number') {
		const ms = expiresAt < 1_000_000_000_000 ? expiresAt * 1000 : expiresAt
		return new Date(ms).toISOString()
	}

	const parsed = Date.parse(expiresAt)
	return Number.isNaN(parsed) ? null : new Date(parsed).toISOString()
}

export const resolveVerifiedPollarWalletAddress = (
	verifiedAddress: string | undefined,
	proofAddress: string | null,
): string | null => {
	const walletAddress = verifiedAddress ?? null
	if (walletAddress && !isExternalStellarWalletAddress(walletAddress)) {
		throw new Error('Pollar session does not include a valid G-address wallet')
	}

	if (proofAddress && walletAddress && proofAddress !== walletAddress) {
		throw new Error('Pollar wallet address mismatch')
	}

	return walletAddress
}

export const verifyPollarAccessToken = async (
	proof: PollarClientSessionProof,
): Promise<PollarVerifiedSession> => {
	const verified = await verifyTokenWithPollarApi(proof.accessToken)

	if (!verified.userId || proof.pollarUserId !== verified.userId) {
		throw new Error('Pollar user id mismatch')
	}

	const network = verified.network ?? verified.wallet?.network
	if (network !== getPollarNetwork() || network !== proof.network) {
		throw new Error('Pollar network does not match this application')
	}

	const walletAddress = resolveVerifiedPollarWalletAddress(
		verified.wallet?.address,
		proof.walletAddress,
	)

	const email = (verified.profile?.email ?? verified.profile?.mail)?.trim().toLowerCase()

	if (!email) {
		throw new Error('Verified Pollar account must include an email to link with KindFi')
	}

	if (proof.email && proof.email.trim().toLowerCase() !== email) {
		throw new Error('Pollar email does not match the verified account')
	}

	return {
		pollarUserId: verified.userId,
		email,
		walletAddress,
		authProvider: verified.authProvider ?? null,
		network,
		expiresAt: normalizeExpiresAt(verified.expiresAt),
		profile: {
			firstName: verified.profile?.firstName ?? verified.profile?.first_name ?? null,
			lastName: verified.profile?.lastName ?? verified.profile?.last_name ?? null,
			avatar: verified.profile?.avatar ?? null,
		},
	}
}

const callManagementApi = async (
	path: string,
	body: Record<string, unknown>,
): Promise<{ ok: boolean; status: number }> => {
	const { secretKey, managementBaseUrl } = getPollarServerConfig()
	if (!secretKey) {
		logger.warn(`[Pollar] Skipping ${path} — POLLAR_SECRET_KEY is not configured`)
		return { ok: false, status: 0 }
	}

	const response = await fetch(`${managementBaseUrl}${path}`, {
		method: 'POST',
		headers: {
			'x-pollar-api-key': secretKey,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify(body),
		cache: 'no-store',
	})

	if (response.status === 404) {
		logger.warn(
			`[Pollar] Management API ${path} is unavailable (404). Skipping until Pollar exposes this endpoint.`,
		)
		return { ok: false, status: 404 }
	}

	const text = await response.text()
	const payload = parsePollarJson<PollarApiEnvelope<unknown>>(text)
	if (!response.ok || !payload.success) {
		const code = payload.code ?? `HTTP_${response.status}`
		throw new Error(`Pollar management API ${path} failed: ${code}`)
	}

	return { ok: true, status: response.status }
}

/**
 * Activates a deferred Pollar wallet (funds XLM reserve).
 * Best-effort: no-ops when the management API is not yet available.
 */
export const activatePollarWallet = async (publicKey: string): Promise<void> => {
	const result = await callManagementApi('/v1/wallets/activate', { publicKey })
	if (!result.ok && result.status !== 404) {
		throw new Error('Pollar wallet activation failed')
	}
}

/**
 * Registers KindFi profile id as Pollar externalId for cross-system identity.
 * Best-effort: no-ops when the management API is not yet available.
 */
export const registerPollarExternalUser = async (input: {
	externalId: string
	email?: string | null
	firstName?: string | null
	lastName?: string | null
	avatar?: string | null
}): Promise<void> => {
	const result = await callManagementApi('/v1/users', {
		externalId: input.externalId,
		email: input.email ?? undefined,
		firstName: input.firstName ?? undefined,
		lastName: input.lastName ?? undefined,
		avatar: input.avatar ?? undefined,
	})
	if (!result.ok && result.status !== 404) {
		throw new Error('Pollar user registration failed')
	}
}
