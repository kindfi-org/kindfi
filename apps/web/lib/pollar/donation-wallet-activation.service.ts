import 'server-only'

import { appEnvConfig } from '@packages/lib/config'
import { isPollarOnboardingEnabled } from '@packages/lib/pollar'
import { supabase as supabaseServiceRole } from '@packages/lib/supabase'
import { isClassicAccountAddress, isContractAddress } from '@packages/lib/utils/wallet-address'
import { Redis } from '@upstash/redis'
import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { logger } from '@/lib/logger'
import { RateLimiter } from '~/lib/auth/rate-limiter'
import type { getAuthenticatedSession } from '~/lib/auth/server-action-auth'
import { evaluateCountryRiskAuthorization } from '~/lib/compliance/authorization-service'
import { authorizeFinancialAction } from '~/lib/kyc/authorization-service'
import {
	CAMPAIGN_COMPLETE_DONATION_MESSAGE,
	isProjectAcceptingDonations,
	isProjectCampaignComplete,
	PROJECT_NOT_ACCEPTING_DONATIONS_MESSAGE,
	type ProjectStatus,
} from '~/lib/projects/project-status'
import { getEscrowBalance } from '~/lib/services/escrow-balance.service'
import { resolveDisplayRaisedAmount } from '~/lib/utils/projects/project-funding'

export const MAX_DONATION_ACTIVATION_AMOUNT = 1_000_000
export const POLLAR_SERVER_API_DEFAULT_URL = 'https://server.api.pollar.xyz/v3'
const LEGACY_POLLAR_API_URL = 'https://api.pollar.xyz'
const DEFAULT_PROVIDER_TIMEOUT_MS = 10_000
const DEFAULT_LOCK_TTL_SECONDS = 30
const ACTIVATION_LOCK_KEY_PREFIX = 'pollar:wallet_activation_lock:'
const FUNDABLE_ESCROW_STATES = new Set(['NEW', 'FUNDED', 'ACTIVE'])

const positiveFiniteAmountSchema = z.union([
	z.number().finite('Amount must be a finite number').positive('Amount must be greater than zero'),
	z
		.string()
		.trim()
		.regex(/^\d+(?:\.\d+)?$/, 'Amount must be a positive number')
		.transform((value) => Number(value))
		.refine(
			(value) => Number.isFinite(value) && value > 0,
			'Amount must be a finite positive number',
		),
])

export const donationWalletActivationRequestSchema = z.object({
	projectId: z.string().trim().uuid('Valid projectId UUID is required'),
	amount: positiveFiniteAmountSchema,
})

export interface DonationWalletActivationInput {
	userId: string
	projectId: string
	amount: number
}

export type DonationWalletActivationReadyCode = 'ALREADY_ACTIVE' | 'RECONCILED_ACTIVE' | 'ACTIVATED'

export type DonationWalletActivationMissingWalletCode =
	| 'MISSING_EMBEDDED_WALLET'
	| 'INVALID_EMBEDDED_WALLET'
	| 'PROVIDER_WALLET_NOT_FOUND'
	| 'EXTERNAL_WALLET_NOT_SUPPORTED'

export type DonationWalletActivationIneligibleCode =
	| 'POLLAR_ONBOARDING_DISABLED'
	| 'PROJECT_NOT_FOUND'
	| 'PROJECT_NOT_ACCEPTING_DONATIONS'
	| 'CAMPAIGN_COMPLETE'
	| 'ESCROW_NOT_CONFIGURED'
	| 'ESCROW_NOT_FUNDABLE'
	| 'AMOUNT_BELOW_MINIMUM'
	| 'FUNDRAISING_GOAL_REACHED'
	| 'COUNTRY_RISK_DENIED'
	| 'KYC_REQUIRED'

export type DonationWalletActivationRecoverableCode =
	| 'RATE_LIMITED'
	| 'WALLET_CHANGED'
	| 'INTERNAL_ERROR'
	| 'ACTIVATION_IN_PROGRESS'
	| 'ACTIVATION_PENDING_USER_APPROVAL'
	| 'PROVIDER_TIMEOUT'
	| 'PROVIDER_RATE_LIMITED'
	| 'PROVIDER_UNAVAILABLE'
	| 'PROVIDER_FUNDING_FAILED'
	| 'PROVIDER_NOT_CONFIGURED'
	| 'PERSISTENCE_FAILED'

export type DonationWalletActivationInvalidRequestCode =
	| 'INVALID_JSON'
	| 'INVALID_DONATION_INPUT'
	| 'AMOUNT_EXCEEDS_MAXIMUM'

export interface DonationWalletActivationReadyBody {
	success: true
	ready: true
	outcome: 'ready'
	code: DonationWalletActivationReadyCode
	walletAddress: string
	alreadyActive: boolean
	activatedAt: string
}

export interface DonationWalletActivationMissingWalletBody {
	success: false
	ready: false
	outcome: 'missing_embedded_wallet'
	code: DonationWalletActivationMissingWalletCode
	retryable: false
	error: string
}

export interface DonationWalletActivationIneligibleBody {
	success: false
	ready: false
	outcome: 'ineligible_donation'
	code: DonationWalletActivationIneligibleCode
	retryable: false
	error: string
	requiredAction?: string
	reasonCode?: string
	minInvestment?: number
}

export interface DonationWalletActivationRecoverableBody {
	success: false
	ready: false
	outcome: 'recoverable_failure'
	code: DonationWalletActivationRecoverableCode
	retryable: true
	error: string
	retryAfterSeconds?: number
	requestId?: string
}

export interface DonationWalletActivationUnauthenticatedBody {
	success: false
	ready: false
	outcome: 'unauthenticated'
	code: 'UNAUTHORIZED'
	retryable: false
	error: string
}

export interface DonationWalletActivationInvalidRequestBody {
	success: false
	ready: false
	outcome: 'invalid_request'
	code: DonationWalletActivationInvalidRequestCode
	retryable: false
	error: string
	details?: Record<string, string[] | undefined>
}

export type DonationWalletActivationResponseBody =
	| DonationWalletActivationReadyBody
	| DonationWalletActivationMissingWalletBody
	| DonationWalletActivationIneligibleBody
	| DonationWalletActivationRecoverableBody
	| DonationWalletActivationUnauthenticatedBody
	| DonationWalletActivationInvalidRequestBody

export type DonationWalletActivationResult =
	| { httpStatus: 200; body: DonationWalletActivationReadyBody }
	| { httpStatus: 409; body: DonationWalletActivationMissingWalletBody }
	| { httpStatus: 403 | 404 | 422; body: DonationWalletActivationIneligibleBody }
	| { httpStatus: 429 | 500 | 503 | 504; body: DonationWalletActivationRecoverableBody }
	| { httpStatus: 401; body: DonationWalletActivationUnauthenticatedBody }
	| { httpStatus: 400; body: DonationWalletActivationInvalidRequestBody }

export interface DonationActivationProjectRecord {
	id: string
	status: ProjectStatus
	targetAmount: number
	currentAmount: number
	minInvestment: number
	developmentOnly: boolean
	escrow: {
		contractId: string
		currentState: string | null
	} | null
}

export interface DonationActivationProfileRecord {
	id: string
	role: string | null
	pollarWalletAddress: string | null
	pollarWalletActivatedAt: string | null
}

export interface PollarProviderClient {
	checkProviderWalletState: (walletAddress: string) => Promise<PollarWalletBalanceCheckResult>
	fundProviderWallet: (walletAddress: string) => Promise<PollarWalletFundResult>
}

export type PollarWalletBalanceCheckResult =
	| { state: 'funded' }
	| { state: 'unfunded' }
	| { state: 'missing_wallet'; message: string }
	| { state: 'not_configured'; message: string }
	| { state: 'rate_limited'; message: string; retryAfterSeconds?: number }
	| { state: 'timeout'; message: string }
	| { state: 'unavailable'; message: string }

export type PollarWalletFundResult =
	| { state: 'funded' }
	| { state: 'already_funded' }
	| { state: 'pending_user_approval'; requestId?: string; message: string }
	| {
			state: 'missing_wallet'
			code: 'PROVIDER_WALLET_NOT_FOUND' | 'EXTERNAL_WALLET_NOT_SUPPORTED'
			message: string
	  }
	| { state: 'not_configured'; message: string }
	| { state: 'rate_limited'; message: string; retryAfterSeconds?: number }
	| { state: 'timeout'; message: string }
	| { state: 'funding_failed'; message: string }
	| { state: 'unavailable'; message: string }

export type ActivationLockAcquireResult =
	| { status: 'acquired'; token: string }
	| { status: 'busy' }
	| { status: 'unavailable' }

export interface ActivationLockStore {
	acquire: (key: string, ttlSeconds: number) => Promise<ActivationLockAcquireResult>
	renew?: (key: string, token: string, ttlSeconds: number) => Promise<boolean>
	release: (key: string, token: string) => Promise<void>
}

export interface DonationWalletActivationDeps {
	loadProfile?: (userId: string) => Promise<DonationActivationProfileRecord | null>
	loadProject?: (projectId: string) => Promise<DonationActivationProjectRecord | null>
	getEscrowBalance?: (contractAddress: string) => Promise<number | null>
	evaluateCountryRisk?: typeof evaluateCountryRiskAuthorization
	authorizeKyc?: (input: { userId: string; action: 'donate'; amount: number }) => Promise<{
		allowed: boolean
		reasonCode?: string
		requiredAction?: string
	}>
	checkProviderWalletState?: (walletAddress: string) => Promise<PollarWalletBalanceCheckResult>
	fundProviderWallet?: (walletAddress: string) => Promise<PollarWalletFundResult>
	recordActivationCompleted?: (params: {
		userId: string
		walletAddress: string
		activatedAt: string
		staleActivatedAt?: string | null
	}) => Promise<{ ok: true; activatedAt: string } | { ok: false; error: string }>
	lockStore?: ActivationLockStore
	inFlightActivations?: Map<string, Promise<DonationWalletActivationResult>>
	now?: () => Date
	lockTtlSeconds?: number
}

export interface CreatePollarWalletActivateHandlerOptions extends DonationWalletActivationDeps {
	isPollarEnabled?: () => boolean
	getSession?: typeof getAuthenticatedSession
}

export interface ActivationRateLimiterLike {
	increment: (
		identifier: string,
		action: string,
	) => Promise<{
		isBlocked: boolean
		attemptsRemaining: number
		error?: unknown
	}>
}

export interface CreatePollarWalletActivateRouteOptions
	extends CreatePollarWalletActivateHandlerOptions {
	createRateLimiter?: () => ActivationRateLimiterLike
	getBlockRemainingSeconds?: (identifier: string, pathname: string) => Promise<number | null>
}

interface PollarApiEnvelope<T = unknown> {
	content?: T
	code?: string
	success?: boolean
	message?: string
}

interface PollarBalanceContent {
	chain?: string
	address?: string
	exists?: boolean
}

interface PollarFundContent {
	publicKey?: string
	requestId?: string
}

const RENEW_LOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("expire", KEYS[1], tonumber(ARGV[2]))
else
  return 0
end
`

const RELEASE_LOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`

// Mirrors the shared `moderate` preset (10 req/min, 30 min block).
export const ACTIVATION_ROUTE_RATE_LIMIT = {
	configId: 'moderate',
	maxAttempts: 10,
	windowSecs: 60,
	blockSecs: 1800,
} as const

let cachedRedisClient: Redis | null | undefined

function getRedisClient(): Redis | null {
	if (cachedRedisClient !== undefined) {
		return cachedRedisClient
	}

	const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL
	const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN
	if (!url || !token) {
		cachedRedisClient = null
		return null
	}

	try {
		cachedRedisClient = new Redis({ url, token })
		return cachedRedisClient
	} catch (error) {
		logger.warn('[Pollar] Failed to initialize Redis lock client', error)
		cachedRedisClient = null
		return null
	}
}

export const createRedisActivationLockStore = (
	getClient: () => Redis | null = getRedisClient,
): ActivationLockStore => ({
	async acquire(key: string, ttlSeconds: number): Promise<ActivationLockAcquireResult> {
		const client = getClient()
		if (!client) {
			return { status: 'unavailable' }
		}

		const token = crypto.randomUUID()
		try {
			const result = await client.set(`${ACTIVATION_LOCK_KEY_PREFIX}${key}`, token, {
				nx: true,
				ex: ttlSeconds,
			})
			return result === 'OK' ? { status: 'acquired', token } : { status: 'busy' }
		} catch (error) {
			logger.warn('[Pollar] Activation lock acquire failed — falling back to reconciliation', error)
			return { status: 'unavailable' }
		}
	},

	async renew(key: string, token: string, ttlSeconds: number): Promise<boolean> {
		const client = getClient()
		if (!client) {
			return false
		}

		try {
			const result = await client.eval(
				RENEW_LOCK_LUA,
				[`${ACTIVATION_LOCK_KEY_PREFIX}${key}`],
				[token, String(ttlSeconds)],
			)
			return Number(result) === 1
		} catch (error) {
			logger.warn('[Pollar] Activation lock renew failed', error)
			return false
		}
	},

	async release(key: string, token: string): Promise<void> {
		const client = getClient()
		if (!client) {
			return
		}

		try {
			await client.eval(RELEASE_LOCK_LUA, [`${ACTIVATION_LOCK_KEY_PREFIX}${key}`], [token])
		} catch (error) {
			logger.warn('[Pollar] Activation lock release failed', error)
		}
	},
})

const defaultInFlightActivations = new Map<string, Promise<DonationWalletActivationResult>>()
const defaultLockStore = createRedisActivationLockStore()

/**
 * Resolves the Pollar Server API base URL.
 * Prefers `https://server.api.pollar.xyz/v3` when `POLLAR_API_BASE_URL` is unset
 * or points to the legacy `https://api.pollar.xyz` origin.
 */
export function resolvePollarServerApiBaseUrl(configuredBaseUrl?: string): string {
	const raw = configuredBaseUrl?.trim()
	if (!raw) {
		return POLLAR_SERVER_API_DEFAULT_URL
	}

	const normalized = raw.replace(/\/+$/, '')
	if (normalized === LEGACY_POLLAR_API_URL) {
		return POLLAR_SERVER_API_DEFAULT_URL
	}

	if (/\/v\d+$/i.test(normalized)) {
		return normalized
	}

	return `${normalized}/v3`
}

function getPollarServerSettings(): { secretKey: string; baseUrl: string } {
	try {
		const config = appEnvConfig('web')
		return {
			secretKey: config.externalApis.pollar.secretKey.trim(),
			baseUrl: resolvePollarServerApiBaseUrl(config.externalApis.pollar.apiBaseUrl),
		}
	} catch {
		const secretKey = (
			process.env.POLLAR_SECRET_KEY ||
			process.env.POLAR_WALLET_SECRET_KEY ||
			''
		).trim()
		return {
			secretKey,
			baseUrl: resolvePollarServerApiBaseUrl(process.env.POLLAR_API_BASE_URL),
		}
	}
}

function parseRetryAfterSeconds(headerValue: string | null): number | undefined {
	if (!headerValue) return undefined
	const parsed = Number.parseInt(headerValue.trim(), 10)
	if (Number.isFinite(parsed) && parsed > 0) {
		return parsed
	}
	return undefined
}

function parsePollarEnvelope<T>(text: string): PollarApiEnvelope<T> | null {
	if (!text) return null
	try {
		const parsed: unknown = JSON.parse(text)
		if (parsed && typeof parsed === 'object') {
			return parsed as PollarApiEnvelope<T>
		}
		return null
	} catch {
		return null
	}
}

function isAbortOrTimeoutError(error: unknown): boolean {
	if (!(error instanceof Error)) {
		return false
	}

	const lowerMessage = error.message.toLowerCase()
	return (
		error.name === 'AbortError' ||
		error.name === 'TimeoutError' ||
		lowerMessage.includes('timeout') ||
		lowerMessage.includes('timed out') ||
		lowerMessage.includes('aborted')
	)
}

async function fetchTextWithTimeout(
	fetchImpl: typeof fetch,
	url: string,
	init: RequestInit,
	timeoutMs: number,
): Promise<{ response: Response; text: string }> {
	const controller = new AbortController()
	let timer: ReturnType<typeof setTimeout> | undefined

	const timeoutPromise = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			const timeoutError = new DOMException('Pollar provider request timed out', 'TimeoutError')
			controller.abort(timeoutError)
			reject(timeoutError)
		}, timeoutMs)
	})

	try {
		const requestPromise = (async () => {
			const response = await fetchImpl(url, {
				...init,
				signal: controller.signal,
				cache: 'no-store',
			})
			const text = await response.text()
			return { response, text }
		})()

		// Suppress late rejections from an aborted stream if the timeout wins first.
		requestPromise.catch(() => {})

		return await Promise.race([requestPromise, timeoutPromise])
	} finally {
		if (timer !== undefined) {
			clearTimeout(timer)
		}
	}
}

export interface CreatePollarProviderClientOptions {
	fetchImpl?: typeof fetch
	getSettings?: () => { secretKey: string; baseUrl: string }
	timeoutMs?: number
}

/**
 * Pollar Server API client for donation-gated wallet reconciliation and funding.
 * Uses `GET /wallets/{address}/balance?chain=stellar` to reconcile on-chain state
 * before calling `POST /wallets/fund`.
 */
export function createPollarProviderClient(
	options: CreatePollarProviderClientOptions = {},
): PollarProviderClient {
	const fetchImpl = options.fetchImpl ?? fetch
	const getSettings = options.getSettings ?? getPollarServerSettings
	const timeoutMs = options.timeoutMs ?? DEFAULT_PROVIDER_TIMEOUT_MS

	async function checkProviderWalletState(
		walletAddress: string,
	): Promise<PollarWalletBalanceCheckResult> {
		const { secretKey, baseUrl } = getSettings()
		if (!secretKey) {
			return {
				state: 'not_configured',
				message: 'Pollar server activation is not configured.',
			}
		}

		const url = `${baseUrl}/wallets/${encodeURIComponent(walletAddress)}/balance?chain=stellar`
		try {
			const { response, text } = await fetchTextWithTimeout(
				fetchImpl,
				url,
				{
					method: 'GET',
					headers: {
						'x-pollar-api-key': secretKey,
						Accept: 'application/json',
					},
				},
				timeoutMs,
			)

			const payload = parsePollarEnvelope<PollarBalanceContent>(text)

			if (
				response.ok &&
				payload?.success === true &&
				typeof payload.content?.exists === 'boolean'
			) {
				return payload.content.exists ? { state: 'funded' } : { state: 'unfunded' }
			}

			if (
				response.status === 401 ||
				(response.status === 403 && payload?.code === 'API_KEY_TYPE_NOT_ALLOWED') ||
				(response.status === 404 && payload?.code === 'API_KEY_NOT_FOUND')
			) {
				return {
					state: 'not_configured',
					message: `Pollar server API key configuration error (${payload?.code ?? `HTTP_${response.status}`}).`,
				}
			}

			if (response.status === 404 && payload?.code === 'WALLET_NOT_FOUND') {
				return {
					state: 'missing_wallet',
					message: 'Embedded Pollar wallet was not found for this account.',
				}
			}

			if (response.status === 429) {
				return {
					state: 'rate_limited',
					message: 'Wallet provider is temporarily rate-limited. Please retry shortly.',
					retryAfterSeconds: parseRetryAfterSeconds(response.headers.get('Retry-After')),
				}
			}

			if (response.status === 504) {
				return {
					state: 'timeout',
					message: 'Timed out checking Pollar wallet status. Please retry.',
				}
			}

			return {
				state: 'unavailable',
				message: `Could not verify Pollar wallet state (${payload?.code ?? `HTTP_${response.status}`}).`,
			}
		} catch (error) {
			if (isAbortOrTimeoutError(error)) {
				return {
					state: 'timeout',
					message: 'Timed out checking Pollar wallet status. Please retry.',
				}
			}

			logger.error('[Pollar] Failed to check wallet balance state', error)
			return {
				state: 'unavailable',
				message: 'Wallet provider is temporarily unreachable. Please retry.',
			}
		}
	}

	async function fundProviderWallet(walletAddress: string): Promise<PollarWalletFundResult> {
		const { secretKey, baseUrl } = getSettings()
		if (!secretKey) {
			return {
				state: 'not_configured',
				message: 'Pollar server activation is not configured.',
			}
		}

		const url = `${baseUrl}/wallets/fund`
		try {
			const { response, text } = await fetchTextWithTimeout(
				fetchImpl,
				url,
				{
					method: 'POST',
					headers: {
						'x-pollar-api-key': secretKey,
						'Content-Type': 'application/json',
						Accept: 'application/json',
					},
					body: JSON.stringify({ publicKey: walletAddress }),
				},
				timeoutMs,
			)

			const payload = parsePollarEnvelope<PollarFundContent>(text)
			const code = payload?.code

			if (response.status === 200 && payload?.success === true) {
				return { state: 'funded' }
			}

			if (response.status === 409 && code === 'WALLET_ALREADY_FUNDED') {
				return { state: 'already_funded' }
			}

			if (response.status === 202) {
				return {
					state: 'pending_user_approval',
					requestId: payload?.content?.requestId,
					message:
						'Wallet activation requires user approval on your device before signing this donation.',
				}
			}

			if (
				response.status === 401 ||
				(response.status === 403 && code === 'API_KEY_TYPE_NOT_ALLOWED') ||
				(response.status === 404 && code === 'API_KEY_NOT_FOUND')
			) {
				return {
					state: 'not_configured',
					message: `Pollar server API key configuration error (${code ?? `HTTP_${response.status}`}).`,
				}
			}

			if (
				(response.status === 404 && code === 'WALLET_NOT_FOUND') ||
				(response.status === 403 && code === 'FORBIDDEN')
			) {
				return {
					state: 'missing_wallet',
					code: 'PROVIDER_WALLET_NOT_FOUND',
					message: 'Embedded Pollar wallet was not found. Create an embedded wallet first.',
				}
			}

			if (response.status === 400 && code === 'TX_EXTERNAL_WALLET_SERVER_SIGN') {
				return {
					state: 'missing_wallet',
					code: 'EXTERNAL_WALLET_NOT_SUPPORTED',
					message: 'Sponsored activation only applies to Pollar embedded wallets.',
				}
			}

			if (response.status === 429) {
				return {
					state: 'rate_limited',
					message: 'Wallet activation is temporarily rate-limited. Please retry shortly.',
					retryAfterSeconds: parseRetryAfterSeconds(response.headers.get('Retry-After')),
				}
			}

			if (response.status === 504) {
				return {
					state: 'timeout',
					message: 'Timed out while activating Pollar wallet. Please retry.',
				}
			}

			if (
				response.status === 402 ||
				response.status === 502 ||
				(response.status === 404 && code === 'APP_WALLET_NOT_FOUND')
			) {
				return {
					state: 'funding_failed',
					message: `Sponsored wallet activation could not complete (${code ?? `HTTP_${response.status}`}). Please retry later.`,
				}
			}

			return {
				state: 'unavailable',
				message: `Wallet provider rejected or failed activation (${code ?? `HTTP_${response.status}`}). Please retry.`,
			}
		} catch (error) {
			if (isAbortOrTimeoutError(error)) {
				return {
					state: 'timeout',
					message: 'Timed out while activating Pollar wallet. Please retry.',
				}
			}

			logger.error('[Pollar] Failed to fund Pollar wallet', error)
			return {
				state: 'unavailable',
				message: 'Wallet provider is temporarily unreachable. Please retry.',
			}
		}
	}

	return {
		checkProviderWalletState,
		fundProviderWallet,
	}
}

const defaultProviderClient = createPollarProviderClient()

async function defaultLoadProfile(userId: string): Promise<DonationActivationProfileRecord | null> {
	const { data, error } = await supabaseServiceRole
		.from('profiles')
		.select('id, role, pollar_wallet_address, pollar_wallet_activated_at')
		.eq('id', userId)
		.maybeSingle()

	if (error) {
		throw new Error(`Failed to load user profile: ${error.message}`)
	}

	if (!data) {
		return null
	}

	return {
		id: data.id,
		role: data.role ?? null,
		pollarWalletAddress: data.pollar_wallet_address ?? null,
		pollarWalletActivatedAt: data.pollar_wallet_activated_at ?? null,
	}
}

async function defaultLoadProject(
	projectId: string,
): Promise<DonationActivationProjectRecord | null> {
	const { data: project, error: projectError } = await supabaseServiceRole
		.from('projects')
		.select(
			`
			id,
			status,
			target_amount,
			current_amount,
			min_investment,
			development_only,
			project_escrows:project_escrows!left (
				escrow_id
			)
		`,
		)
		.eq('id', projectId)
		.maybeSingle()

	if (projectError) {
		throw new Error(`Failed to load project: ${projectError.message}`)
	}

	if (!project) {
		return null
	}

	const escrowRel = (
		project as unknown as {
			project_escrows?: { escrow_id?: string } | Array<{ escrow_id?: string }> | null
		}
	).project_escrows
	const linkedEscrowId = Array.isArray(escrowRel) ? escrowRel[0]?.escrow_id : escrowRel?.escrow_id

	let escrow: { contractId: string; currentState: string | null } | null = null

	if (linkedEscrowId) {
		const { data: escrowRow, error: escrowError } = await supabaseServiceRole
			.from('escrow_contracts')
			.select('contract_id, current_state')
			.eq('id', linkedEscrowId)
			.maybeSingle()

		if (escrowError) {
			throw new Error(`Failed to load project escrow: ${escrowError.message}`)
		}

		if (escrowRow?.contract_id) {
			escrow = {
				contractId: escrowRow.contract_id,
				currentState: escrowRow.current_state ?? null,
			}
		}
	} else {
		const { data: escrowRow, error: escrowError } = await supabaseServiceRole
			.from('escrow_contracts')
			.select('contract_id, current_state')
			.eq('project_id', projectId)
			.maybeSingle()

		if (escrowError) {
			throw new Error(`Failed to load project escrow: ${escrowError.message}`)
		}

		if (escrowRow?.contract_id) {
			escrow = {
				contractId: escrowRow.contract_id,
				currentState: escrowRow.current_state ?? null,
			}
		}
	}

	return {
		id: project.id,
		status: (project.status ?? 'draft') as ProjectStatus,
		targetAmount: Number(project.target_amount ?? 0),
		currentAmount: Number(project.current_amount ?? 0),
		minInvestment: Number(project.min_investment ?? 0),
		developmentOnly: Boolean((project as { development_only?: boolean }).development_only),
		escrow,
	}
}

async function defaultRecordActivationCompleted(params: {
	userId: string
	walletAddress: string
	activatedAt: string
	staleActivatedAt?: string | null
}): Promise<{ ok: true; activatedAt: string } | { ok: false; error: string }> {
	const baseUpdate = supabaseServiceRole
		.from('profiles')
		.update({
			pollar_wallet_activated_at: params.activatedAt,
			updated_at: params.activatedAt,
		})
		.eq('id', params.userId)
		.eq('pollar_wallet_address', params.walletAddress)

	const conditionalUpdate = params.staleActivatedAt
		? baseUpdate.eq('pollar_wallet_activated_at', params.staleActivatedAt)
		: baseUpdate.is('pollar_wallet_activated_at', null)

	const { data, error } = await conditionalUpdate.select('pollar_wallet_activated_at').maybeSingle()

	if (error) {
		logger.error('[Pollar] Failed to persist pollar_wallet_activated_at', {
			userId: params.userId,
			error: error.message,
		})
		return { ok: false, error: error.message }
	}

	if (data?.pollar_wallet_activated_at) {
		return { ok: true, activatedAt: data.pollar_wallet_activated_at }
	}

	// Another concurrent worker may have already recorded activation for this wallet.
	const { data: existing, error: readError } = await supabaseServiceRole
		.from('profiles')
		.select('pollar_wallet_address, pollar_wallet_activated_at')
		.eq('id', params.userId)
		.maybeSingle()

	if (readError) {
		return { ok: false, error: readError.message }
	}

	if (
		existing?.pollar_wallet_address === params.walletAddress &&
		existing.pollar_wallet_activated_at &&
		(!params.staleActivatedAt || existing.pollar_wallet_activated_at !== params.staleActivatedAt)
	) {
		return { ok: true, activatedAt: existing.pollar_wallet_activated_at }
	}

	return { ok: false, error: 'Profile wallet changed before activation could be recorded.' }
}

function buildReadyResult(params: {
	code: DonationWalletActivationReadyCode
	walletAddress: string
	alreadyActive: boolean
	activatedAt: string
}): DonationWalletActivationResult {
	return {
		httpStatus: 200,
		body: {
			success: true,
			ready: true,
			outcome: 'ready',
			code: params.code,
			walletAddress: params.walletAddress,
			alreadyActive: params.alreadyActive,
			activatedAt: params.activatedAt,
		},
	}
}

function buildMissingWalletResult(
	code: DonationWalletActivationMissingWalletCode,
	error: string,
): DonationWalletActivationResult {
	return {
		httpStatus: 409,
		body: {
			success: false,
			ready: false,
			outcome: 'missing_embedded_wallet',
			code,
			retryable: false,
			error,
		},
	}
}

function buildIneligibleResult(params: {
	httpStatus: 403 | 404 | 422
	code: DonationWalletActivationIneligibleCode
	error: string
	requiredAction?: string
	reasonCode?: string
	minInvestment?: number
}): DonationWalletActivationResult {
	return {
		httpStatus: params.httpStatus,
		body: {
			success: false,
			ready: false,
			outcome: 'ineligible_donation',
			code: params.code,
			retryable: false,
			error: params.error,
			...(params.requiredAction ? { requiredAction: params.requiredAction } : {}),
			...(params.reasonCode ? { reasonCode: params.reasonCode } : {}),
			...(params.minInvestment !== undefined ? { minInvestment: params.minInvestment } : {}),
		},
	}
}

function buildRecoverableResult(params: {
	httpStatus: 429 | 500 | 503 | 504
	code: DonationWalletActivationRecoverableCode
	error: string
	retryAfterSeconds?: number
	requestId?: string
}): DonationWalletActivationResult {
	return {
		httpStatus: params.httpStatus,
		body: {
			success: false,
			ready: false,
			outcome: 'recoverable_failure',
			code: params.code,
			retryable: true,
			error: params.error,
			...(params.retryAfterSeconds !== undefined
				? { retryAfterSeconds: params.retryAfterSeconds }
				: {}),
			...(params.requestId ? { requestId: params.requestId } : {}),
		},
	}
}

async function validateDonationEligibility(params: {
	userId: string
	projectId: string
	amount: number
	profileRole: string | null
	project: DonationActivationProjectRecord | null
	deps: Required<
		Pick<DonationWalletActivationDeps, 'evaluateCountryRisk' | 'authorizeKyc' | 'getEscrowBalance'>
	>
}): Promise<DonationWalletActivationResult | null> {
	const { userId, amount, profileRole, project, deps } = params

	if (!project) {
		return buildIneligibleResult({
			httpStatus: 404,
			code: 'PROJECT_NOT_FOUND',
			error: 'Project not found.',
		})
	}

	if (project.developmentOnly && profileRole !== 'admin') {
		return buildIneligibleResult({
			httpStatus: 404,
			code: 'PROJECT_NOT_FOUND',
			error: 'Project not found.',
		})
	}

	if (!isProjectAcceptingDonations(project.status)) {
		const isComplete = isProjectCampaignComplete(project.status)
		return buildIneligibleResult({
			httpStatus: 422,
			code: isComplete ? 'CAMPAIGN_COMPLETE' : 'PROJECT_NOT_ACCEPTING_DONATIONS',
			error: isComplete
				? CAMPAIGN_COMPLETE_DONATION_MESSAGE
				: PROJECT_NOT_ACCEPTING_DONATIONS_MESSAGE,
		})
	}

	const escrowContractId = project.escrow?.contractId?.trim()
	if (!escrowContractId || !isContractAddress(escrowContractId)) {
		return buildIneligibleResult({
			httpStatus: 422,
			code: 'ESCROW_NOT_CONFIGURED',
			error: 'Escrow is not configured for this project.',
		})
	}

	if (project.escrow?.currentState && !FUNDABLE_ESCROW_STATES.has(project.escrow.currentState)) {
		return buildIneligibleResult({
			httpStatus: 422,
			code: 'ESCROW_NOT_FUNDABLE',
			error: 'This project escrow is no longer accepting donations.',
		})
	}

	if (
		Number.isFinite(project.minInvestment) &&
		project.minInvestment > 0 &&
		amount < project.minInvestment
	) {
		return buildIneligibleResult({
			httpStatus: 422,
			code: 'AMOUNT_BELOW_MINIMUM',
			error: `Minimum donation amount is ${project.minInvestment}.`,
			minInvestment: project.minInvestment,
		})
	}

	const countryRiskDecision = await deps.evaluateCountryRisk({
		userId,
		action: 'donate',
		amount,
	})
	if (!countryRiskDecision.allowed) {
		return buildIneligibleResult({
			httpStatus: 403,
			code: 'COUNTRY_RISK_DENIED',
			error:
				'This donation is currently unavailable for your account. Please complete verification, wait for manual review, or contact support.',
			requiredAction: countryRiskDecision.requiredAction,
			reasonCode: countryRiskDecision.reasonCode,
		})
	}

	const kycDecision = await deps.authorizeKyc({
		userId,
		action: 'donate',
		amount,
	})
	if (!kycDecision.allowed) {
		return buildIneligibleResult({
			httpStatus: 403,
			code: 'KYC_REQUIRED',
			error: 'Identity verification is required for this donation.',
			requiredAction: kycDecision.requiredAction,
			reasonCode: kycDecision.reasonCode,
		})
	}

	if (Number.isFinite(project.targetAmount) && project.targetAmount > 0) {
		const onChainRaised = await deps.getEscrowBalance(escrowContractId)
		const effectiveRaised =
			resolveDisplayRaisedAmount({
				dbRaised: project.currentAmount,
				escrowContractAddress: escrowContractId,
				escrowBalance: onChainRaised,
				isLoadingEscrowBalance: false,
			}) ?? project.currentAmount

		if (effectiveRaised >= project.targetAmount) {
			return buildIneligibleResult({
				httpStatus: 422,
				code: 'FUNDRAISING_GOAL_REACHED',
				error:
					'This project has reached its fundraising goal and is no longer accepting donations.',
			})
		}
	}

	return null
}

/**
 * Validates donation eligibility, reconciles Pollar wallet state, and executes
 * sponsored wallet activation with single-flight coalescing and durable locking.
 *
 * Completion (`pollar_wallet_activated_at`) is recorded strictly after confirmed
 * on-chain/provider activation — never on timeouts, pending approval, or errors.
 */
export async function activatePollarWalletForDonation(
	input: DonationWalletActivationInput,
	deps: DonationWalletActivationDeps = {},
): Promise<DonationWalletActivationResult> {
	const parsed = donationWalletActivationRequestSchema.safeParse({
		projectId: input.projectId,
		amount: input.amount,
	})
	if (!parsed.success) {
		return {
			httpStatus: 400,
			body: {
				success: false,
				ready: false,
				outcome: 'invalid_request',
				code: 'INVALID_DONATION_INPUT',
				retryable: false,
				error: 'Invalid donation context. Provide a valid projectId and positive amount.',
				details: parsed.error.flatten().fieldErrors,
			},
		}
	}

	const { projectId, amount } = parsed.data
	if (amount > MAX_DONATION_ACTIVATION_AMOUNT) {
		return {
			httpStatus: 400,
			body: {
				success: false,
				ready: false,
				outcome: 'invalid_request',
				code: 'AMOUNT_EXCEEDS_MAXIMUM',
				retryable: false,
				error: `Amount exceeds maximum allowed ($${MAX_DONATION_ACTIVATION_AMOUNT.toLocaleString()}).`,
			},
		}
	}

	const loadProfile = deps.loadProfile ?? defaultLoadProfile
	const loadProject = deps.loadProject ?? defaultLoadProject
	const evaluateCountryRisk = deps.evaluateCountryRisk ?? evaluateCountryRiskAuthorization
	const authorizeKyc = deps.authorizeKyc ?? authorizeFinancialAction
	const escrowBalanceReader = deps.getEscrowBalance ?? getEscrowBalance
	const checkProviderWalletState =
		deps.checkProviderWalletState ?? defaultProviderClient.checkProviderWalletState
	const fundProviderWallet = deps.fundProviderWallet ?? defaultProviderClient.fundProviderWallet
	const recordActivationCompleted =
		deps.recordActivationCompleted ?? defaultRecordActivationCompleted
	const lockStore = deps.lockStore ?? defaultLockStore
	const inFlightActivations = deps.inFlightActivations ?? defaultInFlightActivations
	const now = deps.now ?? (() => new Date())
	const lockTtlSeconds = deps.lockTtlSeconds ?? DEFAULT_LOCK_TTL_SECONDS

	let profile: DonationActivationProfileRecord | null
	let project: DonationActivationProjectRecord | null
	try {
		;[profile, project] = await Promise.all([loadProfile(input.userId), loadProject(projectId)])
	} catch (error) {
		logger.error('[Pollar] Failed to load donation activation context', error)
		return buildRecoverableResult({
			httpStatus: 503,
			code: 'PROVIDER_UNAVAILABLE',
			error: 'Unable to verify donation eligibility right now. Please retry.',
		})
	}

	let ineligibility: DonationWalletActivationResult | null
	try {
		ineligibility = await validateDonationEligibility({
			userId: input.userId,
			projectId,
			amount,
			profileRole: profile?.role ?? null,
			project,
			deps: {
				evaluateCountryRisk,
				authorizeKyc,
				getEscrowBalance: escrowBalanceReader,
			},
		})
	} catch (error) {
		logger.error('[Pollar] Donation eligibility check failed', error)
		return buildRecoverableResult({
			httpStatus: 503,
			code: 'PROVIDER_UNAVAILABLE',
			error: 'Unable to verify donation eligibility right now. Please retry.',
		})
	}

	if (ineligibility) {
		return ineligibility
	}

	const rawWalletAddress = profile?.pollarWalletAddress?.trim()
	if (!rawWalletAddress) {
		return buildMissingWalletResult(
			'MISSING_EMBEDDED_WALLET',
			'No embedded Pollar wallet is linked to this account. Create an embedded wallet first.',
		)
	}

	if (!isClassicAccountAddress(rawWalletAddress)) {
		return buildMissingWalletResult(
			'INVALID_EMBEDDED_WALLET',
			'Linked Pollar wallet address is not a valid classic Stellar G-address.',
		)
	}

	const mapBalanceCheckFailureToResult = (
		check: Exclude<PollarWalletBalanceCheckResult, { state: 'funded' } | { state: 'unfunded' }>,
	): DonationWalletActivationResult => {
		switch (check.state) {
			case 'missing_wallet':
				return buildMissingWalletResult('PROVIDER_WALLET_NOT_FOUND', check.message)
			case 'not_configured':
				return buildRecoverableResult({
					httpStatus: 503,
					code: 'PROVIDER_NOT_CONFIGURED',
					error: check.message,
				})
			case 'rate_limited':
				return buildRecoverableResult({
					httpStatus: 429,
					code: 'PROVIDER_RATE_LIMITED',
					error: check.message,
					retryAfterSeconds: check.retryAfterSeconds,
				})
			case 'timeout':
				return buildRecoverableResult({
					httpStatus: 504,
					code: 'PROVIDER_TIMEOUT',
					error: check.message,
				})
			case 'unavailable':
				return buildRecoverableResult({
					httpStatus: 503,
					code: 'PROVIDER_UNAVAILABLE',
					error: check.message,
				})
		}
	}

	let observedStaleActivatedAt: string | null = null

	// Verify recorded activation timestamps against the read-only provider balance before returning
	// ready (zero paid calls when funded; heals stale timestamps from legacy bridge/relink flows).
	if (profile?.pollarWalletActivatedAt) {
		try {
			const recordedCheck = await checkProviderWalletState(rawWalletAddress)
			if (recordedCheck.state === 'funded') {
				return buildReadyResult({
					code: 'ALREADY_ACTIVE',
					walletAddress: rawWalletAddress,
					alreadyActive: true,
					activatedAt: profile.pollarWalletActivatedAt,
				})
			}
			if (recordedCheck.state !== 'unfunded') {
				return mapBalanceCheckFailureToResult(recordedCheck)
			}
			observedStaleActivatedAt = profile.pollarWalletActivatedAt
		} catch (error) {
			logger.error('[Pollar] Failed to verify recorded wallet activation state', error)
			return buildRecoverableResult({
				httpStatus: 503,
				code: 'PROVIDER_UNAVAILABLE',
				error: 'Wallet provider is temporarily unreachable. Please retry.',
			})
		}
	}

	// Scope in-flight result coalescing to identical donation contexts so one project's
	// preflight eligibility denial never leaks into a concurrent request for another project.
	// Cross-project requests for the same wallet still serialize cleanly via the wallet lock.
	const singleFlightKey = `${input.userId}:${rawWalletAddress}:${projectId}:${amount}`
	const existingInFlight = inFlightActivations.get(singleFlightKey)
	if (existingInFlight) {
		return existingInFlight
	}

	const runActivation = async (): Promise<DonationWalletActivationResult> => {
		let lockResult: ActivationLockAcquireResult
		try {
			lockResult = await lockStore.acquire(rawWalletAddress, lockTtlSeconds)
		} catch (error) {
			logger.warn('[Pollar] Activation lock store failed on acquire; continuing read-only', error)
			lockResult = { status: 'unavailable' }
		}

		if (lockResult.status === 'busy') {
			try {
				const latestProfile = await loadProfile(input.userId)
				if (
					latestProfile?.pollarWalletAddress?.trim() === rawWalletAddress &&
					latestProfile.pollarWalletActivatedAt
				) {
					const busyCheck = await checkProviderWalletState(rawWalletAddress)
					if (busyCheck.state === 'funded') {
						return buildReadyResult({
							code: 'ALREADY_ACTIVE',
							walletAddress: rawWalletAddress,
							alreadyActive: true,
							activatedAt: latestProfile.pollarWalletActivatedAt,
						})
					}
				}
			} catch (error) {
				logger.warn('[Pollar] Failed to re-read profile while activation lock was busy', error)
			}

			return buildRecoverableResult({
				httpStatus: 503,
				code: 'ACTIVATION_IN_PROGRESS',
				error: 'Wallet activation is already in progress. Please retry in a moment.',
				retryAfterSeconds: 2,
			})
		}

		try {
			let confirmedUnfunded = false
			let latestProfileRole = profile?.role ?? null
			let staleActivatedAtToReplace: string | null = observedStaleActivatedAt

			// Re-check persisted profile and wallet identity inside the distributed lock to close TOCTOU races.
			if (lockResult.status === 'acquired') {
				const latestProfile = await loadProfile(input.userId)
				const latestWalletAddress = latestProfile?.pollarWalletAddress?.trim()
				if (!latestProfile || !latestWalletAddress || latestWalletAddress !== rawWalletAddress) {
					return buildRecoverableResult({
						httpStatus: 503,
						code: 'WALLET_CHANGED',
						error: 'Your linked Pollar wallet changed during activation. Please retry.',
					})
				}

				latestProfileRole = latestProfile.role ?? null

				if (latestProfile.pollarWalletActivatedAt) {
					const lockedCheck = await checkProviderWalletState(rawWalletAddress)
					if (lockedCheck.state === 'funded') {
						return buildReadyResult({
							code: 'ALREADY_ACTIVE',
							walletAddress: rawWalletAddress,
							alreadyActive: true,
							activatedAt: latestProfile.pollarWalletActivatedAt,
						})
					}
					if (lockedCheck.state !== 'unfunded') {
						return mapBalanceCheckFailureToResult(lockedCheck)
					}
					confirmedUnfunded = true
					staleActivatedAtToReplace = latestProfile.pollarWalletActivatedAt
				}
			}

			const persistAndReturnReady = async (
				code: DonationWalletActivationReadyCode,
				alreadyActive: boolean,
			): Promise<DonationWalletActivationResult> => {
				const timestamp = now().toISOString()
				const persisted = await recordActivationCompleted({
					userId: input.userId,
					walletAddress: rawWalletAddress,
					activatedAt: timestamp,
					staleActivatedAt: staleActivatedAtToReplace,
				})
				if (!persisted.ok) {
					return buildRecoverableResult({
						httpStatus: 503,
						code: 'PERSISTENCE_FAILED',
						error: 'Wallet activation succeeded, but saving status failed. Please retry.',
					})
				}

				return buildReadyResult({
					code,
					walletAddress: rawWalletAddress,
					alreadyActive,
					activatedAt: persisted.activatedAt,
				})
			}

			// Step 1: Reconcile provider state before attempting a paid activation call.
			if (!confirmedUnfunded) {
				const preCheck = await checkProviderWalletState(rawWalletAddress)
				if (preCheck.state === 'funded') {
					return await persistAndReturnReady('RECONCILED_ACTIVE', true)
				}
				if (preCheck.state !== 'unfunded') {
					return mapBalanceCheckFailureToResult(preCheck)
				}
			}

			// Step 1b: Re-check project/escrow/user eligibility right before dispatching a paid
			// funding call to narrow the TOCTOU window (an irreducible network window remains
			// during provider dispatch until the contribution step).
			const latestProject = await loadProject(projectId)
			const postPreflightIneligibility = await validateDonationEligibility({
				userId: input.userId,
				projectId,
				amount,
				profileRole: latestProfileRole,
				project: latestProject,
				deps: {
					evaluateCountryRisk,
					authorizeKyc,
					getEscrowBalance: escrowBalanceReader,
				},
			})
			if (postPreflightIneligibility) {
				return postPreflightIneligibility
			}

			// Step 1c: Require and renew an owned lock lease before the final wallet reread so
			// neither a Redis outage nor an expired lease can dispatch overlapping funding calls.
			// Note: Pollar `POST /wallets/fund` only accepts `{ publicKey }` (no client fencing
			// token or idempotency key header), so Stellar's single-CreateAccount invariant and
			// `409 WALLET_ALREADY_FUNDED` reconciliation backstop the irreducible post-renewal window.
			if (lockResult.status !== 'acquired') {
				return buildRecoverableResult({
					httpStatus: 503,
					code: 'PROVIDER_UNAVAILABLE',
					error: 'Activation coordination is temporarily unavailable. Please retry.',
					retryAfterSeconds: 2,
				})
			}

			if (lockStore.renew) {
				let leaseValid = false
				try {
					leaseValid = await lockStore.renew(rawWalletAddress, lockResult.token, lockTtlSeconds)
				} catch (error) {
					logger.warn('[Pollar] Activation lock renewal failed before paid dispatch', error)
				}
				if (!leaseValid) {
					return buildRecoverableResult({
						httpStatus: 503,
						code: 'ACTIVATION_IN_PROGRESS',
						error: 'Wallet activation lease expired before funding. Please retry.',
						retryAfterSeconds: 2,
					})
				}
			}

			// Step 1d: Re-check linked wallet address after lease renewal and immediately before
			// paid dispatch so a relink during preflight/eligibility/renewal never funds a stale wallet.
			const preDispatchProfile = await loadProfile(input.userId)
			if (preDispatchProfile?.pollarWalletAddress?.trim() !== rawWalletAddress) {
				return buildRecoverableResult({
					httpStatus: 503,
					code: 'WALLET_CHANGED',
					error: 'Your linked Pollar wallet changed during activation. Please retry.',
				})
			}

			// Step 2: Provider confirmed wallet is unfunded and lease is owned — attempt sponsored activation.
			const fundResult = await fundProviderWallet(rawWalletAddress)
			switch (fundResult.state) {
				case 'funded':
					return await persistAndReturnReady('ACTIVATED', false)
				case 'already_funded':
					return await persistAndReturnReady('RECONCILED_ACTIVE', true)
				case 'pending_user_approval':
					return buildRecoverableResult({
						httpStatus: 503,
						code: 'ACTIVATION_PENDING_USER_APPROVAL',
						error: fundResult.message,
						requestId: fundResult.requestId,
					})
				case 'missing_wallet':
					return buildMissingWalletResult(fundResult.code, fundResult.message)
				case 'not_configured':
					return buildRecoverableResult({
						httpStatus: 503,
						code: 'PROVIDER_NOT_CONFIGURED',
						error: fundResult.message,
					})
				case 'rate_limited':
					return buildRecoverableResult({
						httpStatus: 429,
						code: 'PROVIDER_RATE_LIMITED',
						error: fundResult.message,
						retryAfterSeconds: fundResult.retryAfterSeconds,
					})
				case 'funding_failed':
					return buildRecoverableResult({
						httpStatus: 503,
						code: 'PROVIDER_FUNDING_FAILED',
						error: fundResult.message,
					})
				case 'unavailable':
					return buildRecoverableResult({
						httpStatus: 503,
						code: 'PROVIDER_UNAVAILABLE',
						error: fundResult.message,
					})
				case 'timeout': {
					// Ambiguous timeout: reconcile once with Pollar before reporting failure.
					const postCheck = await checkProviderWalletState(rawWalletAddress)
					if (postCheck.state === 'funded') {
						return await persistAndReturnReady('RECONCILED_ACTIVE', false)
					}
					return buildRecoverableResult({
						httpStatus: 504,
						code: 'PROVIDER_TIMEOUT',
						error: fundResult.message,
					})
				}
			}
		} catch (error) {
			logger.error('[Pollar] Unexpected error during donation wallet activation', error)
			return buildRecoverableResult({
				httpStatus: 503,
				code: 'PROVIDER_UNAVAILABLE',
				error: 'Wallet activation failed unexpectedly. Please retry.',
			})
		} finally {
			if (lockResult.status === 'acquired') {
				try {
					await lockStore.release(rawWalletAddress, lockResult.token)
				} catch (error) {
					logger.warn('[Pollar] Failed to release activation lock', error)
				}
			}
		}
	}

	// Defer execution by a microtask so `inFlightActivations.set` runs before any synchronous work.
	const promise = Promise.resolve()
		.then(runActivation)
		.finally(() => {
			if (inFlightActivations.get(singleFlightKey) === promise) {
				inFlightActivations.delete(singleFlightKey)
			}
		})

	inFlightActivations.set(singleFlightKey, promise)
	return promise
}

function toNextResponse(result: DonationWalletActivationResult): NextResponse {
	const headers: Record<string, string> = {
		'Cache-Control': 'no-store',
	}

	if (
		result.body.outcome === 'recoverable_failure' &&
		result.body.retryAfterSeconds !== undefined
	) {
		headers['Retry-After'] = String(result.body.retryAfterSeconds)
	}

	return NextResponse.json(result.body, {
		status: result.httpStatus,
		headers,
	})
}

/**
 * Route handler factory for `POST /api/pollar/wallets/activate`.
 *
 * Checkout integration contract (#1171):
 * - Request JSON: `{ projectId: string, amount: number }` (donation form units)
 * - 2xx (`200`): wallet is ready to sign (`ready: true, outcome: 'ready'`)
 * - Non-2xx: typed outcomes for unauthenticated (`401`), invalid input (`400`),
 *   ineligible donation (`403`/`404`/`422`), missing embedded wallet (`409`),
 *   and recoverable provider/lock failures (`429`/`503`/`504`).
 */
async function defaultGetAuthenticatedSession(): ReturnType<typeof getAuthenticatedSession> {
	const { getAuthenticatedSession } = await import('~/lib/auth/server-action-auth')
	return getAuthenticatedSession()
}

export function createPollarWalletActivatePostHandler(
	options: CreatePollarWalletActivateHandlerOptions = {},
): (req: NextRequest) => Promise<NextResponse> {
	const isEnabled = options.isPollarEnabled ?? isPollarOnboardingEnabled
	const getSession = options.getSession ?? defaultGetAuthenticatedSession

	return async (req: NextRequest): Promise<NextResponse> => {
		try {
			if (!isEnabled()) {
				return toNextResponse(
					buildIneligibleResult({
						httpStatus: 403,
						code: 'POLLAR_ONBOARDING_DISABLED',
						error: 'Pollar onboarding is disabled.',
					}),
				)
			}

			const session = await getSession()
			if (!session?.user?.id) {
				return toNextResponse({
					httpStatus: 401,
					body: {
						success: false,
						ready: false,
						outcome: 'unauthenticated',
						code: 'UNAUTHORIZED',
						retryable: false,
						error: 'Unauthorized: You must be signed in to activate a wallet for donation.',
					},
				})
			}

			let rawBody: unknown
			try {
				rawBody = await req.json()
			} catch {
				return toNextResponse({
					httpStatus: 400,
					body: {
						success: false,
						ready: false,
						outcome: 'invalid_request',
						code: 'INVALID_JSON',
						retryable: false,
						error: 'Invalid JSON request body.',
					},
				})
			}

			const parsed = donationWalletActivationRequestSchema.safeParse(rawBody)
			if (!parsed.success) {
				return toNextResponse({
					httpStatus: 400,
					body: {
						success: false,
						ready: false,
						outcome: 'invalid_request',
						code: 'INVALID_DONATION_INPUT',
						retryable: false,
						error: 'Invalid donation context. Provide a valid projectId and positive amount.',
						details: parsed.error.flatten().fieldErrors,
					},
				})
			}

			const result = await activatePollarWalletForDonation(
				{
					userId: session.user.id,
					projectId: parsed.data.projectId,
					amount: parsed.data.amount,
				},
				options,
			)

			return toNextResponse(result)
		} catch (error) {
			logger.error('[Pollar] Unexpected error in wallet activation route handler', error)
			return toNextResponse(
				buildRecoverableResult({
					httpStatus: 500,
					code: 'INTERNAL_ERROR',
					error: 'Wallet activation failed unexpectedly. Please retry.',
				}),
			)
		}
	}
}

async function defaultGetBlockRemainingSeconds(
	identifier: string,
	pathname: string,
): Promise<number | null> {
	const client = getRedisClient()
	if (!client) {
		return null
	}

	try {
		const blockKey = `rate_limit_block:${pathname}:${ACTIVATION_ROUTE_RATE_LIMIT.configId}:${identifier}`
		const ttl = await client.ttl(blockKey)
		return typeof ttl === 'number' ? ttl : null
	} catch (error) {
		logger.warn('[RateLimit] Failed to read remaining block TTL for Pollar activation:', error)
		return null
	}
}

/**
 * Full Next.js POST route handler factory for `POST /api/pollar/wallets/activate`,
 * including typed `429` rate-limit responses with remaining block TTL, fail-open
 * Redis isolation, and dependency injection for tests without process-wide module mocks.
 */
export function createPollarWalletActivateRouteHandler(
	options: CreatePollarWalletActivateRouteOptions = {},
): (req: NextRequest) => Promise<NextResponse> {
	const activateHandler = createPollarWalletActivatePostHandler(options)
	const getSession = options.getSession ?? defaultGetAuthenticatedSession
	const createRateLimiter =
		options.createRateLimiter ?? (() => new RateLimiter(ACTIVATION_ROUTE_RATE_LIMIT))
	const getBlockRemainingSeconds =
		options.getBlockRemainingSeconds ?? defaultGetBlockRemainingSeconds

	return async (req: NextRequest): Promise<NextResponse> => {
		const limiter = createRateLimiter()

		let attemptsRemaining: number | undefined
		try {
			const session = await getSession()
			const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
			const id = session?.user?.id || forwarded || 'anonymous'
			const rateLimitResult = await limiter.increment(id, req.nextUrl.pathname)

			if (rateLimitResult.isBlocked) {
				const remainingTtl = await getBlockRemainingSeconds(id, req.nextUrl.pathname)
				// Redis returns -2 when the block key expired right before the TTL lookup:
				// do not report a fresh full-duration block for an already-expired key.
				if (remainingTtl !== -2) {
					const retryAfterSeconds =
						typeof remainingTtl === 'number' && remainingTtl > 0
							? Math.ceil(remainingTtl)
							: ACTIVATION_ROUTE_RATE_LIMIT.blockSecs

					return NextResponse.json(
						{
							success: false,
							ready: false,
							outcome: 'recoverable_failure',
							code: 'RATE_LIMITED',
							retryable: true,
							retryAfterSeconds,
							error: 'Too many requests. Please try again later.',
						},
						{
							status: 429,
							headers: {
								'Cache-Control': 'no-store',
								'Retry-After': retryAfterSeconds.toString(),
							},
						},
					)
				}
			} else if (!rateLimitResult.error && typeof rateLimitResult.attemptsRemaining === 'number') {
				attemptsRemaining = rateLimitResult.attemptsRemaining
			}
		} catch (error) {
			logger.warn(
				'[RateLimit] Redis unavailable for Pollar wallet activation, failing open:',
				error,
			)
		}

		try {
			const response = await activateHandler(req)
			if (attemptsRemaining !== undefined) {
				response.headers.set('X-RateLimit-Remaining', String(attemptsRemaining))
			}
			return response
		} catch (error) {
			logger.error('[Pollar] Unhandled error in POST /api/pollar/wallets/activate:', error)
			return NextResponse.json(
				{
					success: false,
					ready: false,
					outcome: 'recoverable_failure',
					code: 'INTERNAL_ERROR',
					retryable: true,
					error: 'Wallet activation failed unexpectedly. Please retry.',
				},
				{
					status: 500,
					headers: { 'Cache-Control': 'no-store' },
				},
			)
		}
	}
}
