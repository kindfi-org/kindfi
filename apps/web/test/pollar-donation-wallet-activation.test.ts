import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { NextRequest } from 'next/server'
import type { Session } from 'next-auth'
import type {
	ActivationLockStore,
	DonationActivationProfileRecord,
	DonationActivationProjectRecord,
	DonationWalletActivationDeps,
	DonationWalletActivationResult,
	PollarWalletBalanceCheckResult,
	PollarWalletFundResult,
} from '~/lib/pollar/donation-wallet-activation.service'

// Valid StrKey-checksummed Stellar addresses used across KindFi tests (no live keys).
const VALID_POLLAR_G_ADDRESS = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF'
const VALID_ESCROW_C_ADDRESS = 'CAVLP5DH2GJPZMVO7IJY4CVOD5MWEFTJFVPD2YY2FQXOQHRGHK4D6HLP'
const VALID_PROJECT_ID = '11111111-1111-4111-8111-111111111111'
const SECOND_PROJECT_ID = '33333333-3333-4333-8333-333333333333'
const AUTHENTICATED_USER_ID = '22222222-2222-4222-8222-222222222222'

let mockRouteSession: Session | null = {
	user: { id: AUTHENTICATED_USER_ID },
	expires: '2099-01-01T00:00:00.000Z',
} as unknown as Session

// Next.js bundler marker package only — never mock shared KindFi modules in the shared test process.
mock.module('server-only', () => ({}))

const {
	activatePollarWalletForDonation,
	createPollarProviderClient,
	createPollarWalletActivatePostHandler,
	createPollarWalletActivateRouteHandler,
	MAX_DONATION_ACTIVATION_AMOUNT,
	POLLAR_SERVER_API_DEFAULT_URL,
	resolvePollarServerApiBaseUrl,
} = await import('../lib/pollar/donation-wallet-activation.service')

function makeRequest(body: unknown, options: { ip?: string; rawBody?: string } = {}): NextRequest {
	const headers = new Headers()
	if (options.ip) {
		headers.set('x-forwarded-for', options.ip)
	}
	return {
		nextUrl: new URL('http://localhost:3000/api/pollar/wallets/activate'),
		headers,
		json: async () => {
			if (options.rawBody !== undefined) {
				return JSON.parse(options.rawBody)
			}
			return body
		},
	} as unknown as NextRequest
}

function makeEligibleProject(
	overrides: Partial<DonationActivationProjectRecord> = {},
): DonationActivationProjectRecord {
	return {
		id: VALID_PROJECT_ID,
		status: 'active',
		targetAmount: 1000,
		currentAmount: 250,
		minInvestment: 10,
		developmentOnly: false,
		escrow: {
			contractId: VALID_ESCROW_C_ADDRESS,
			currentState: 'NEW',
		},
		...overrides,
	}
}

function makeProfile(
	overrides: Partial<DonationActivationProfileRecord> = {},
): DonationActivationProfileRecord {
	return {
		id: AUTHENTICATED_USER_ID,
		role: 'kinder',
		pollarWalletAddress: VALID_POLLAR_G_ADDRESS,
		pollarWalletActivatedAt: null,
		...overrides,
	}
}

function createInMemoryLockStore(): ActivationLockStore & {
	heldKeys: Set<string>
	acquireCalls: number
	renewCalls: number
	releaseCalls: number
	expireKey: (key: string) => void
} {
	const locks = new Map<string, string>()
	const store = {
		heldKeys: new Set<string>(),
		acquireCalls: 0,
		renewCalls: 0,
		releaseCalls: 0,
		expireKey(key: string) {
			locks.delete(key)
			store.heldKeys.delete(key)
		},
		async acquire(key: string) {
			store.acquireCalls += 1
			if (locks.has(key)) {
				return { status: 'busy' as const }
			}
			const token = `lock-${store.acquireCalls}`
			locks.set(key, token)
			store.heldKeys.add(key)
			return { status: 'acquired' as const, token }
		},
		async renew(key: string, token: string) {
			store.renewCalls += 1
			return locks.get(key) === token
		},
		async release(key: string, token: string) {
			store.releaseCalls += 1
			if (locks.get(key) === token) {
				locks.delete(key)
				store.heldKeys.delete(key)
			}
		},
	}
	return store
}

function createHarness(overrides: Partial<DonationWalletActivationDeps> = {}) {
	let profile: DonationActivationProfileRecord | null = makeProfile()
	let project: DonationActivationProjectRecord | null = makeEligibleProject()
	const lockStore = createInMemoryLockStore()
	const inFlightActivations = new Map<string, Promise<DonationWalletActivationResult>>()

	const loadProfile = mock(async (_userId: string) => profile)
	const loadProject = mock(async (_projectId: string) => project)
	const getEscrowBalance = mock(async (_contractId: string): Promise<number | null> => 250)
	const evaluateCountryRisk = mock<
		NonNullable<DonationWalletActivationDeps['evaluateCountryRisk']>
	>(async () => ({
		allowed: true,
		enforced: false,
		mode: 'disabled',
	}))
	const authorizeKyc = mock<NonNullable<DonationWalletActivationDeps['authorizeKyc']>>(
		async () => ({
			allowed: true,
			reasonCode: 'disabled',
		}),
	)
	const checkProviderWalletState = mock(
		async (_walletAddress: string): Promise<PollarWalletBalanceCheckResult> => ({
			state: 'unfunded',
		}),
	)
	const fundProviderWallet = mock(
		async (_walletAddress: string): Promise<PollarWalletFundResult> => ({
			state: 'funded',
		}),
	)
	const recordActivationCompleted = mock(
		async (params: { userId: string; walletAddress: string; activatedAt: string }) => {
			if (profile && profile.id === params.userId) {
				profile = { ...profile, pollarWalletActivatedAt: params.activatedAt }
			}
			return { ok: true as const, activatedAt: params.activatedAt }
		},
	)

	const deps: DonationWalletActivationDeps = {
		loadProfile,
		loadProject,
		getEscrowBalance,
		evaluateCountryRisk,
		authorizeKyc,
		checkProviderWalletState,
		fundProviderWallet,
		recordActivationCompleted,
		lockStore,
		inFlightActivations,
		now: () => new Date('2026-12-19T12:00:00.000Z'),
		...overrides,
	}

	return {
		deps,
		lockStore,
		inFlightActivations,
		setProfile: (next: DonationActivationProfileRecord | null) => {
			profile = next
		},
		setProject: (next: DonationActivationProjectRecord | null) => {
			project = next
		},
		mocks: {
			loadProfile,
			loadProject,
			getEscrowBalance,
			evaluateCountryRisk,
			authorizeKyc,
			checkProviderWalletState,
			fundProviderWallet,
			recordActivationCompleted,
		},
	}
}

describe('POST /api/pollar/wallets/activate — route & auth contract', () => {
	beforeEach(() => {
		mockRouteSession = {
			user: { id: AUTHENTICATED_USER_ID },
			expires: '2099-01-01T00:00:00.000Z',
		} as unknown as Session
	})

	test('returns 401 unauthenticated without loading project/profile or calling Pollar', async () => {
		const h = createHarness()
		const handler = createPollarWalletActivatePostHandler({
			...h.deps,
			isPollarEnabled: () => true,
			getSession: async () => null,
		})

		const res = await handler(makeRequest({ projectId: VALID_PROJECT_ID, amount: 25 }))
		const body = await res.json()

		expect(res.status).toBe(401)
		expect(body).toMatchObject({
			success: false,
			ready: false,
			outcome: 'unauthenticated',
			code: 'UNAUTHORIZED',
			retryable: false,
		})
		expect(h.mocks.loadProfile).not.toHaveBeenCalled()
		expect(h.mocks.loadProject).not.toHaveBeenCalled()
		expect(h.mocks.checkProviderWalletState).not.toHaveBeenCalled()
		expect(h.mocks.fundProviderWallet).not.toHaveBeenCalled()
	})

	test('returns 403 ineligible when Pollar onboarding feature flag is disabled', async () => {
		const h = createHarness()
		const handler = createPollarWalletActivatePostHandler({
			...h.deps,
			isPollarEnabled: () => false,
			getSession: async () => mockRouteSession,
		})

		const res = await handler(makeRequest({ projectId: VALID_PROJECT_ID, amount: 25 }))
		const body = await res.json()

		expect(res.status).toBe(403)
		expect(body).toMatchObject({
			success: false,
			ready: false,
			outcome: 'ineligible_donation',
			code: 'POLLAR_ONBOARDING_DISABLED',
			retryable: false,
		})
		expect(h.mocks.fundProviderWallet).not.toHaveBeenCalled()
	})

	test('returns 400 on invalid JSON, invalid projectId, non-positive amount, or excessive amount', async () => {
		const h = createHarness()
		const handler = createPollarWalletActivatePostHandler({
			...h.deps,
			isPollarEnabled: () => true,
			getSession: async () => mockRouteSession,
		})

		const invalidJson = await handler(makeRequest(null, { rawBody: '{not-json' }))
		expect(invalidJson.status).toBe(400)
		expect((await invalidJson.json()).code).toBe('INVALID_JSON')

		const badProject = await handler(makeRequest({ projectId: 'not-a-uuid', amount: 25 }))
		expect(badProject.status).toBe(400)
		expect((await badProject.json()).code).toBe('INVALID_DONATION_INPUT')

		const zeroAmount = await handler(makeRequest({ projectId: VALID_PROJECT_ID, amount: 0 }))
		expect(zeroAmount.status).toBe(400)
		expect((await zeroAmount.json()).code).toBe('INVALID_DONATION_INPUT')

		const negativeAmount = await handler(makeRequest({ projectId: VALID_PROJECT_ID, amount: -5 }))
		expect(negativeAmount.status).toBe(400)
		expect((await negativeAmount.json()).code).toBe('INVALID_DONATION_INPUT')

		const oversizedAmount = await handler(
			makeRequest({ projectId: VALID_PROJECT_ID, amount: MAX_DONATION_ACTIVATION_AMOUNT + 1 }),
		)
		expect(oversizedAmount.status).toBe(400)
		expect((await oversizedAmount.json()).code).toBe('AMOUNT_EXCEEDS_MAXIMUM')

		expect(h.mocks.checkProviderWalletState).not.toHaveBeenCalled()
		expect(h.mocks.fundProviderWallet).not.toHaveBeenCalled()
	})

	test('ignores client-supplied userId and walletAddress and derives identity strictly server-side', async () => {
		const h = createHarness()
		const handler = createPollarWalletActivatePostHandler({
			...h.deps,
			isPollarEnabled: () => true,
			getSession: async () => mockRouteSession,
		})

		const res = await handler(
			makeRequest({
				projectId: VALID_PROJECT_ID,
				amount: '25.5',
				userId: '99999999-9999-4999-8999-999999999999',
				walletAddress: 'GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB2',
				publicKey: 'GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB2',
			}),
		)
		const body = await res.json()

		expect(res.status).toBe(200)
		expect(body).toEqual({
			success: true,
			ready: true,
			outcome: 'ready',
			code: 'ACTIVATED',
			walletAddress: VALID_POLLAR_G_ADDRESS,
			alreadyActive: false,
			activatedAt: '2026-12-19T12:00:00.000Z',
		})
		expect(h.mocks.loadProfile).toHaveBeenCalledWith(AUTHENTICATED_USER_ID)
		expect(h.mocks.fundProviderWallet).toHaveBeenCalledWith(VALID_POLLAR_G_ADDRESS)
		expect(h.mocks.recordActivationCompleted).toHaveBeenCalledTimes(1)
	})

	test('route enforces rate limiting with remaining block TTL, handles expired block, and omits quota on Redis error', async () => {
		const incrementMock = mock(async (_id: string, _action: string) => ({
			isBlocked: true,
			attemptsRemaining: 0,
		}))
		let remainingTtl: number | null = 42
		const h = createHarness()

		const routeHandler = createPollarWalletActivateRouteHandler({
			...h.deps,
			isPollarEnabled: () => true,
			getSession: async () => mockRouteSession,
			createRateLimiter: () => ({ increment: incrementMock }),
			getBlockRemainingSeconds: async () => remainingTtl,
		})

		const blocked = await routeHandler(
			makeRequest({ projectId: VALID_PROJECT_ID, amount: 25 }, { ip: '198.51.100.4' }),
		)
		const blockedBody = await blocked.json()

		expect(blocked.status).toBe(429)
		expect(blocked.headers.get('Retry-After')).toBe('42')
		expect(blocked.headers.get('Cache-Control')).toBe('no-store')
		expect(blockedBody).toEqual({
			success: false,
			ready: false,
			outcome: 'recoverable_failure',
			code: 'RATE_LIMITED',
			retryable: true,
			retryAfterSeconds: 42,
			error: 'Too many requests. Please try again later.',
		})
		expect(incrementMock).toHaveBeenCalledWith(
			AUTHENTICATED_USER_ID,
			'/api/pollar/wallets/activate',
		)

		// When block key just expired (TTL -2), do not report a fresh block; allow request through.
		remainingTtl = -2
		const expiredBlock = await routeHandler(
			makeRequest({ projectId: VALID_PROJECT_ID, amount: 25 }),
		)
		expect(expiredBlock.status).toBe(200)
		expect(expiredBlock.headers.get('X-RateLimit-Remaining')).toBeNull()

		// When limiter fails open with SERVER_ERROR, omit X-RateLimit-Remaining header.
		incrementMock.mockImplementation(async () => ({
			isBlocked: false,
			attemptsRemaining: 10,
			error: 'SERVER_ERROR',
		}))
		h.mocks.checkProviderWalletState.mockImplementation(async () => ({ state: 'funded' }))
		const failOpen = await routeHandler(makeRequest({ projectId: VALID_PROJECT_ID, amount: 25 }))
		expect(failOpen.status).toBe(200)
		expect(failOpen.headers.get('X-RateLimit-Remaining')).toBeNull()
	})

	test('route handler catches unexpected failures and returns typed 500 without retrying request', async () => {
		let sessionCalls = 0
		const handler = createPollarWalletActivatePostHandler({
			isPollarEnabled: () => true,
			getSession: async () => {
				sessionCalls += 1
				throw new Error('session store boom')
			},
		})

		const res = await handler(makeRequest({ projectId: VALID_PROJECT_ID, amount: 25 }))
		const body = await res.json()

		expect(res.status).toBe(500)
		expect(sessionCalls).toBe(1)
		expect(body).toMatchObject({
			success: false,
			ready: false,
			outcome: 'recoverable_failure',
			code: 'INTERNAL_ERROR',
			retryable: true,
		})
	})
})

describe('activatePollarWalletForDonation — eligibility & missing wallet rules', () => {
	test('rejects unknown project and hides development-only projects from non-admins with 404', async () => {
		const h = createHarness()
		h.setProject(null)

		const missing = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		expect(missing.httpStatus).toBe(404)
		expect(missing.body).toMatchObject({
			ready: false,
			outcome: 'ineligible_donation',
			code: 'PROJECT_NOT_FOUND',
		})

		h.setProject(makeEligibleProject({ developmentOnly: true }))
		const devHidden = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		expect(devHidden.httpStatus).toBe(404)
		expect(devHidden.body.code).toBe('PROJECT_NOT_FOUND')

		h.setProfile(makeProfile({ role: 'admin', pollarWalletActivatedAt: '2026-12-18T00:00:00Z' }))
		h.mocks.checkProviderWalletState.mockImplementation(async () => ({ state: 'funded' }))
		const devAdmin = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		expect(devAdmin.httpStatus).toBe(200)
		expect(devAdmin.body.outcome).toBe('ready')
		expect(h.mocks.fundProviderWallet).not.toHaveBeenCalled()
	})

	test('rejects inactive/funded projects, missing or closed escrow, below-minimum amount, and reached goal', async () => {
		const h = createHarness()

		h.setProject(makeEligibleProject({ status: 'draft' }))
		const draft = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		expect(draft.httpStatus).toBe(422)
		expect(draft.body).toMatchObject({
			outcome: 'ineligible_donation',
			code: 'PROJECT_NOT_ACCEPTING_DONATIONS',
		})

		h.setProject(makeEligibleProject({ status: 'funded' }))
		const complete = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		expect(complete.httpStatus).toBe(422)
		expect(complete.body.code).toBe('CAMPAIGN_COMPLETE')

		h.setProject(makeEligibleProject({ escrow: null }))
		const noEscrow = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		expect(noEscrow.httpStatus).toBe(422)
		expect(noEscrow.body.code).toBe('ESCROW_NOT_CONFIGURED')

		h.setProject(
			makeEligibleProject({
				escrow: { contractId: VALID_ESCROW_C_ADDRESS, currentState: 'CANCELLED' },
			}),
		)
		const cancelledEscrow = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		expect(cancelledEscrow.httpStatus).toBe(422)
		expect(cancelledEscrow.body.code).toBe('ESCROW_NOT_FUNDABLE')

		h.setProject(makeEligibleProject({ minInvestment: 50 }))
		const belowMin = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 20 },
			h.deps,
		)
		expect(belowMin.httpStatus).toBe(422)
		expect(belowMin.body).toMatchObject({
			outcome: 'ineligible_donation',
			code: 'AMOUNT_BELOW_MINIMUM',
			minInvestment: 50,
		})

		h.setProject(makeEligibleProject({ targetAmount: 1000, currentAmount: 250 }))
		h.mocks.getEscrowBalance.mockImplementation(async () => 1000)
		const goalReached = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		expect(goalReached.httpStatus).toBe(422)
		expect(goalReached.body.code).toBe('FUNDRAISING_GOAL_REACHED')

		expect(h.mocks.checkProviderWalletState).not.toHaveBeenCalled()
		expect(h.mocks.fundProviderWallet).not.toHaveBeenCalled()
		expect(h.mocks.recordActivationCompleted).not.toHaveBeenCalled()
	})

	test('rejects donation when country-risk or KYC authorization denies user', async () => {
		const h = createHarness()
		h.mocks.evaluateCountryRisk.mockImplementation(async () => ({
			allowed: false,
			enforced: true,
			mode: 'enforced',
			reasonCode: 'country_restricted',
			requiredAction: 'contact_support',
		}))

		const riskDenied = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		expect(riskDenied.httpStatus).toBe(403)
		expect(riskDenied.body).toMatchObject({
			outcome: 'ineligible_donation',
			code: 'COUNTRY_RISK_DENIED',
			requiredAction: 'contact_support',
		})

		h.mocks.evaluateCountryRisk.mockImplementation(async () => ({
			allowed: true,
			enforced: true,
			mode: 'enforced',
		}))
		h.mocks.authorizeKyc.mockImplementation(async () => ({
			allowed: false,
			reasonCode: 'kyc_not_started',
			requiredAction: 'start_kyc',
		}))

		const kycDenied = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		expect(kycDenied.httpStatus).toBe(403)
		expect(kycDenied.body).toMatchObject({
			outcome: 'ineligible_donation',
			code: 'KYC_REQUIRED',
			reasonCode: 'kyc_not_started',
			requiredAction: 'start_kyc',
		})
		expect(h.mocks.fundProviderWallet).not.toHaveBeenCalled()
	})

	test('returns 409 missing_embedded_wallet when profile has no Pollar wallet or a non-G-address', async () => {
		const h = createHarness()
		h.setProfile(makeProfile({ pollarWalletAddress: null }))

		const missingWallet = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		expect(missingWallet.httpStatus).toBe(409)
		expect(missingWallet.body).toMatchObject({
			success: false,
			ready: false,
			outcome: 'missing_embedded_wallet',
			code: 'MISSING_EMBEDDED_WALLET',
			retryable: false,
		})

		h.setProfile(makeProfile({ pollarWalletAddress: VALID_ESCROW_C_ADDRESS }))
		const contractAddressWallet = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		expect(contractAddressWallet.httpStatus).toBe(409)
		expect(contractAddressWallet.body).toMatchObject({
			outcome: 'missing_embedded_wallet',
			code: 'INVALID_EMBEDDED_WALLET',
		})
		expect(h.mocks.checkProviderWalletState).not.toHaveBeenCalled()
		expect(h.mocks.fundProviderWallet).not.toHaveBeenCalled()
	})
})

describe('activatePollarWalletForDonation — already active, reconciliation, concurrency & timeouts', () => {
	test('returns 200 ALREADY_ACTIVE without a paid funding call when DB timestamp is verified funded', async () => {
		const h = createHarness()
		h.setProfile(makeProfile({ pollarWalletActivatedAt: '2026-12-10T08:00:00.000Z' }))
		h.mocks.checkProviderWalletState.mockImplementation(async () => ({ state: 'funded' }))

		const res = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)

		expect(res.httpStatus).toBe(200)
		expect(res.body).toEqual({
			success: true,
			ready: true,
			outcome: 'ready',
			code: 'ALREADY_ACTIVE',
			walletAddress: VALID_POLLAR_G_ADDRESS,
			alreadyActive: true,
			activatedAt: '2026-12-10T08:00:00.000Z',
		})
		expect(h.mocks.checkProviderWalletState).toHaveBeenCalledTimes(1)
		expect(h.mocks.fundProviderWallet).not.toHaveBeenCalled()
		expect(h.mocks.recordActivationCompleted).not.toHaveBeenCalled()
	})

	test('heals stale activation timestamp instead of returning ALREADY_ACTIVE when current wallet is unfunded', async () => {
		const h = createHarness()
		h.setProfile(makeProfile({ pollarWalletActivatedAt: '2026-12-10T08:00:00.000Z' }))
		h.mocks.checkProviderWalletState.mockImplementation(async () => ({ state: 'unfunded' }))

		const res = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)

		expect(res.httpStatus).toBe(200)
		expect(res.body).toMatchObject({
			ready: true,
			outcome: 'ready',
			code: 'ACTIVATED',
			alreadyActive: false,
			activatedAt: '2026-12-19T12:00:00.000Z',
		})
		expect(h.mocks.fundProviderWallet).toHaveBeenCalledTimes(1)
		expect(h.mocks.recordActivationCompleted).toHaveBeenCalledWith({
			userId: AUTHENTICATED_USER_ID,
			walletAddress: VALID_POLLAR_G_ADDRESS,
			activatedAt: '2026-12-19T12:00:00.000Z',
			staleActivatedAt: '2026-12-10T08:00:00.000Z',
		})
	})

	test('stops before paid funding if linked wallet changes during preflight or lease expires', async () => {
		// Case 1: wallet relinked during preflight check before paid dispatch.
		const hRelink = createHarness()
		hRelink.mocks.checkProviderWalletState.mockImplementation(async () => {
			hRelink.setProfile(
				makeProfile({
					pollarWalletAddress: 'GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB2',
				}),
			)
			return { state: 'unfunded' }
		})

		const relinkRes = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			hRelink.deps,
		)
		expect(relinkRes.httpStatus).toBe(503)
		expect(relinkRes.body).toMatchObject({
			outcome: 'recoverable_failure',
			code: 'WALLET_CHANGED',
			retryable: true,
		})
		expect(hRelink.mocks.fundProviderWallet).not.toHaveBeenCalled()

		// Case 2: lease expires before paid dispatch (renew returns false).
		const hExpiredLease = createHarness()
		hExpiredLease.mocks.checkProviderWalletState.mockImplementation(async () => {
			hExpiredLease.lockStore.expireKey(VALID_POLLAR_G_ADDRESS)
			return { state: 'unfunded' }
		})

		const expiredLeaseRes = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			hExpiredLease.deps,
		)
		expect(expiredLeaseRes.httpStatus).toBe(503)
		expect(expiredLeaseRes.body).toMatchObject({
			outcome: 'recoverable_failure',
			code: 'ACTIVATION_IN_PROGRESS',
			retryable: true,
		})
		expect(hExpiredLease.mocks.fundProviderWallet).not.toHaveBeenCalled()

		// Case 3: lock store unavailable still reconciles funded wallets, but refuses uncoordinated paid funding.
		const unavailableLockStore: ActivationLockStore = {
			acquire: async () => ({ status: 'unavailable' }),
			release: async () => {},
		}
		const hUnavailable = createHarness({ lockStore: unavailableLockStore })
		const blockedFund = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			hUnavailable.deps,
		)
		expect(blockedFund.httpStatus).toBe(503)
		expect(blockedFund.body).toMatchObject({
			outcome: 'recoverable_failure',
			code: 'PROVIDER_UNAVAILABLE',
			retryable: true,
		})
		expect(hUnavailable.mocks.fundProviderWallet).not.toHaveBeenCalled()

		hUnavailable.mocks.checkProviderWalletState.mockImplementation(async () => ({
			state: 'funded',
		}))
		const reconciledWithoutLock = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			hUnavailable.deps,
		)
		expect(reconciledWithoutLock.httpStatus).toBe(200)
		expect(reconciledWithoutLock.body.code).toBe('RECONCILED_ACTIVE')
		expect(hUnavailable.mocks.fundProviderWallet).not.toHaveBeenCalled()
	})

	test('stops before provider or funding calls if linked wallet changes after acquiring lock', async () => {
		let profileReads = 0
		const h = createHarness({
			loadProfile: mock(async () => {
				profileReads += 1
				if (profileReads === 1) {
					return makeProfile()
				}
				return makeProfile({
					pollarWalletAddress: 'GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB2',
				})
			}),
		})

		const res = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)

		expect(res.httpStatus).toBe(503)
		expect(res.body).toMatchObject({
			success: false,
			ready: false,
			outcome: 'recoverable_failure',
			code: 'WALLET_CHANGED',
			retryable: true,
		})
		expect(h.mocks.checkProviderWalletState).not.toHaveBeenCalled()
		expect(h.mocks.fundProviderWallet).not.toHaveBeenCalled()
		expect(h.lockStore.heldKeys.size).toBe(0)
	})

	test('aborts before paid funding call if project closes during provider preflight', async () => {
		const h = createHarness()
		h.mocks.checkProviderWalletState.mockImplementation(async () => {
			h.setProject(makeEligibleProject({ status: 'funded' }))
			return { state: 'unfunded' }
		})

		const res = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)

		expect(res.httpStatus).toBe(422)
		expect(res.body).toMatchObject({
			success: false,
			ready: false,
			outcome: 'ineligible_donation',
			code: 'CAMPAIGN_COMPLETE',
		})
		expect(h.mocks.checkProviderWalletState).toHaveBeenCalledTimes(1)
		expect(h.mocks.fundProviderWallet).not.toHaveBeenCalled()
		expect(h.mocks.recordActivationCompleted).not.toHaveBeenCalled()
		expect(h.lockStore.heldKeys.size).toBe(0)
	})

	test('keeps distributed lock held until completion persistence settles', async () => {
		let resolvePersist!: (value: { ok: true; activatedAt: string }) => void
		let markPersistStarted!: () => void
		const persistStarted = new Promise<void>((resolve) => {
			markPersistStarted = resolve
		})

		const h = createHarness({
			recordActivationCompleted: mock(async () => {
				markPersistStarted()
				return new Promise<{ ok: true; activatedAt: string }>((resolve) => {
					resolvePersist = resolve
				})
			}),
		})

		const pending = activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)

		await persistStarted
		expect(h.lockStore.heldKeys.size).toBe(1)
		expect(h.lockStore.releaseCalls).toBe(0)

		resolvePersist({ ok: true, activatedAt: '2026-12-19T12:00:00.000Z' })
		const res = await pending
		expect(res.httpStatus).toBe(200)
		expect(h.lockStore.heldKeys.size).toBe(0)
		expect(h.lockStore.releaseCalls).toBe(1)
	})

	test('reconciles provider state before funding and skips paid call when Pollar already funded the wallet', async () => {
		const h = createHarness()
		h.mocks.checkProviderWalletState.mockImplementation(async () => ({ state: 'funded' }))

		const res = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)

		expect(res.httpStatus).toBe(200)
		expect(res.body).toEqual({
			success: true,
			ready: true,
			outcome: 'ready',
			code: 'RECONCILED_ACTIVE',
			walletAddress: VALID_POLLAR_G_ADDRESS,
			alreadyActive: true,
			activatedAt: '2026-12-19T12:00:00.000Z',
		})
		expect(h.mocks.checkProviderWalletState).toHaveBeenCalledTimes(1)
		expect(h.mocks.fundProviderWallet).not.toHaveBeenCalled()
		expect(h.mocks.recordActivationCompleted).toHaveBeenCalledTimes(1)
	})

	test('treats 409 WALLET_ALREADY_FUNDED from Pollar fund call as confirmed ready and records activation', async () => {
		const h = createHarness()
		h.mocks.checkProviderWalletState.mockImplementation(async () => ({ state: 'unfunded' }))
		h.mocks.fundProviderWallet.mockImplementation(async () => ({ state: 'already_funded' }))

		const res = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)

		expect(res.httpStatus).toBe(200)
		expect(res.body).toMatchObject({
			ready: true,
			outcome: 'ready',
			code: 'RECONCILED_ACTIVE',
			alreadyActive: true,
		})
		expect(h.mocks.recordActivationCompleted).toHaveBeenCalledTimes(1)
	})

	test('coalesces concurrent same-instance retries into one provider activation call and one DB write', async () => {
		let resolveFund!: (result: PollarWalletFundResult) => void
		let markFundStarted!: () => void
		const fundStarted = new Promise<void>((resolve) => {
			markFundStarted = resolve
		})

		const h = createHarness({
			fundProviderWallet: mock(async () => {
				markFundStarted()
				return new Promise<PollarWalletFundResult>((resolve) => {
					resolveFund = resolve
				})
			}),
		})

		const p1 = activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		const p2 = activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		const p3 = activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)

		await fundStarted
		resolveFund({ state: 'funded' })

		const results = await Promise.all([p1, p2, p3])
		for (const res of results) {
			expect(res.httpStatus).toBe(200)
			expect(res.body).toMatchObject({
				ready: true,
				outcome: 'ready',
				code: 'ACTIVATED',
				walletAddress: VALID_POLLAR_G_ADDRESS,
			})
		}

		expect(h.mocks.checkProviderWalletState).toHaveBeenCalledTimes(1)
		expect(h.deps.fundProviderWallet).toHaveBeenCalledTimes(1)
		expect(h.mocks.recordActivationCompleted).toHaveBeenCalledTimes(1)
		expect(h.lockStore.heldKeys.size).toBe(0)
		expect(h.inFlightActivations.size).toBe(0)
	})

	test('does not leak project A preflight ineligibility into a concurrent donation for project B', async () => {
		let releasePreflight!: () => void
		let markPreflightStarted!: () => void
		const preflightStarted = new Promise<void>((resolve) => {
			markPreflightStarted = resolve
		})
		let projectA = makeEligibleProject({ id: VALID_PROJECT_ID })
		const projectB = makeEligibleProject({ id: SECOND_PROJECT_ID })

		const h = createHarness({
			loadProject: mock(async (id: string) => (id === VALID_PROJECT_ID ? projectA : projectB)),
			checkProviderWalletState: mock(async (): Promise<PollarWalletBalanceCheckResult> => {
				markPreflightStarted()
				await new Promise<void>((resolve) => {
					releasePreflight = resolve
				})
				projectA = makeEligibleProject({ id: VALID_PROJECT_ID, status: 'funded' })
				return { state: 'unfunded' }
			}),
		})

		const reqA = activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		await preflightStarted

		// Project B arrives while Project A holds the wallet lock: gets retryable ACTIVATION_IN_PROGRESS, never Project A's 422.
		const resB = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: SECOND_PROJECT_ID, amount: 25 },
			h.deps,
		)
		releasePreflight()
		const resA = await reqA

		expect(resA.httpStatus).toBe(422)
		expect(resA.body.code).toBe('CAMPAIGN_COMPLETE')
		expect(resB.httpStatus).toBe(503)
		expect(resB.body.code).toBe('ACTIVATION_IN_PROGRESS')
		expect(h.mocks.fundProviderWallet).not.toHaveBeenCalled()
	})

	test('prevents duplicate paid calls across separate instances via durable lock and recovers on retry', async () => {
		const sharedLockStore = createInMemoryLockStore()
		let sharedProfile: DonationActivationProfileRecord = makeProfile()
		let resolveFund!: (result: PollarWalletFundResult) => void
		let markFundStarted!: () => void
		const fundStarted = new Promise<void>((resolve) => {
			markFundStarted = resolve
		})

		const sharedRecord = mock(
			async (params: { userId: string; walletAddress: string; activatedAt: string }) => {
				sharedProfile = { ...sharedProfile, pollarWalletActivatedAt: params.activatedAt }
				return { ok: true as const, activatedAt: params.activatedAt }
			},
		)
		const sharedLoadProfile = mock(async () => sharedProfile)
		const sharedFund = mock(async () => {
			markFundStarted()
			return new Promise<PollarWalletFundResult>((resolve) => {
				resolveFund = resolve
			})
		})

		const instanceA = createHarness({
			loadProfile: sharedLoadProfile,
			fundProviderWallet: sharedFund,
			recordActivationCompleted: sharedRecord,
			lockStore: sharedLockStore,
		})
		const instanceB = createHarness({
			loadProfile: sharedLoadProfile,
			fundProviderWallet: sharedFund,
			recordActivationCompleted: sharedRecord,
			lockStore: sharedLockStore,
		})

		const requestA = activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			instanceA.deps,
		)
		await fundStarted

		// Instance B hits while Instance A holds the durable lock: zero provider calls.
		const requestB = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			instanceB.deps,
		)
		expect(requestB.httpStatus).toBe(503)
		expect(requestB.body).toMatchObject({
			ready: false,
			outcome: 'recoverable_failure',
			code: 'ACTIVATION_IN_PROGRESS',
			retryable: true,
			retryAfterSeconds: 2,
		})
		expect(instanceB.mocks.checkProviderWalletState).not.toHaveBeenCalled()

		resolveFund({ state: 'funded' })
		const resultA = await requestA
		expect(resultA.httpStatus).toBe(200)
		expect(resultA.body.code).toBe('ACTIVATED')
		expect(sharedFund).toHaveBeenCalledTimes(1)

		// Subsequent retry on Instance B verifies provider funded state and returns ready with zero new paid calls.
		instanceB.mocks.checkProviderWalletState.mockImplementation(async () => ({ state: 'funded' }))
		const retryB = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			instanceB.deps,
		)
		expect(retryB.httpStatus).toBe(200)
		expect(retryB.body).toMatchObject({
			ready: true,
			outcome: 'ready',
			code: 'ALREADY_ACTIVE',
			alreadyActive: true,
		})
		expect(sharedFund).toHaveBeenCalledTimes(1)
	})

	test('does not record completion on ambiguous timeout when post-timeout check is unfunded, then reconciles on retry', async () => {
		let checkCall = 0
		const h = createHarness({
			checkProviderWalletState: mock(async (): Promise<PollarWalletBalanceCheckResult> => {
				checkCall += 1
				// 1st (pre-check): unfunded, 2nd (post-timeout): still unfunded, 3rd (later retry): funded!
				return checkCall >= 3 ? { state: 'funded' } : { state: 'unfunded' }
			}),
			fundProviderWallet: mock(
				async (): Promise<PollarWalletFundResult> => ({
					state: 'timeout',
					message: 'Timed out while activating Pollar wallet. Please retry.',
				}),
			),
		})

		const firstAttempt = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		expect(firstAttempt.httpStatus).toBe(504)
		expect(firstAttempt.body).toMatchObject({
			success: false,
			ready: false,
			outcome: 'recoverable_failure',
			code: 'PROVIDER_TIMEOUT',
			retryable: true,
		})
		expect(h.mocks.recordActivationCompleted).not.toHaveBeenCalled()
		expect(h.lockStore.heldKeys.size).toBe(0)

		// Later retry reconciles provider state (now funded) without sending a second paid call.
		const retryAttempt = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		expect(retryAttempt.httpStatus).toBe(200)
		expect(retryAttempt.body).toMatchObject({
			ready: true,
			outcome: 'ready',
			code: 'RECONCILED_ACTIVE',
			alreadyActive: true,
		})
		expect(h.deps.fundProviderWallet).toHaveBeenCalledTimes(1)
		expect(h.mocks.recordActivationCompleted).toHaveBeenCalledTimes(1)
	})

	test('reconciles immediately to ready when activation times out but post-timeout balance confirms funded', async () => {
		let checkCall = 0
		const h = createHarness({
			checkProviderWalletState: mock(async (): Promise<PollarWalletBalanceCheckResult> => {
				checkCall += 1
				return checkCall === 1 ? { state: 'unfunded' } : { state: 'funded' }
			}),
			fundProviderWallet: mock(
				async (): Promise<PollarWalletFundResult> => ({
					state: 'timeout',
					message: 'Timed out while activating Pollar wallet. Please retry.',
				}),
			),
		})

		const res = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)

		expect(res.httpStatus).toBe(200)
		expect(res.body).toMatchObject({
			ready: true,
			outcome: 'ready',
			code: 'RECONCILED_ACTIVE',
			alreadyActive: false,
		})
		expect(h.deps.checkProviderWalletState).toHaveBeenCalledTimes(2)
		expect(h.deps.fundProviderWallet).toHaveBeenCalledTimes(1)
		expect(h.mocks.recordActivationCompleted).toHaveBeenCalledTimes(1)
	})

	test('does not record completion when Pollar responds 202 pending user approval or 502 funding failure', async () => {
		const h = createHarness()
		h.mocks.fundProviderWallet.mockImplementation(async () => ({
			state: 'pending_user_approval',
			requestId: 'req_123',
			message: 'Wallet activation requires user approval on your device.',
		}))

		const pending = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		expect(pending.httpStatus).toBe(503)
		expect(pending.body).toMatchObject({
			ready: false,
			outcome: 'recoverable_failure',
			code: 'ACTIVATION_PENDING_USER_APPROVAL',
			retryable: true,
			requestId: 'req_123',
		})
		expect(h.mocks.recordActivationCompleted).not.toHaveBeenCalled()

		h.mocks.fundProviderWallet.mockImplementation(async () => ({
			state: 'funding_failed',
			message: 'Funding wallet insufficient XLM.',
		}))
		const failed = await activatePollarWalletForDonation(
			{ userId: AUTHENTICATED_USER_ID, projectId: VALID_PROJECT_ID, amount: 25 },
			h.deps,
		)
		expect(failed.httpStatus).toBe(503)
		expect(failed.body).toMatchObject({
			ready: false,
			outcome: 'recoverable_failure',
			code: 'PROVIDER_FUNDING_FAILED',
			retryable: true,
		})
		expect(h.mocks.recordActivationCompleted).not.toHaveBeenCalled()
	})
})

describe('createPollarProviderClient & resolvePollarServerApiBaseUrl', () => {
	test('normalizes default, legacy, versionless, and versioned Pollar server URLs', () => {
		expect(resolvePollarServerApiBaseUrl(undefined)).toBe(POLLAR_SERVER_API_DEFAULT_URL)
		expect(resolvePollarServerApiBaseUrl('https://api.pollar.xyz')).toBe(
			POLLAR_SERVER_API_DEFAULT_URL,
		)
		expect(resolvePollarServerApiBaseUrl('https://server.api.pollar.xyz/')).toBe(
			'https://server.api.pollar.xyz/v3',
		)
		expect(resolvePollarServerApiBaseUrl('https://server.api.pollar.xyz/v1/')).toBe(
			'https://server.api.pollar.xyz/v1',
		)
	})

	test('maps Pollar balance and fund HTTP responses, Retry-After headers, and AbortError timeouts cleanly', async () => {
		const requests: Array<{ url: string; method?: string; apiKey?: string | null }> = []

		const makeClient = (responder: (url: string, init?: RequestInit) => Promise<Response>) =>
			createPollarProviderClient({
				getSettings: () => ({
					secretKey: 'sec_test_placeholder',
					baseUrl: 'https://server.api.pollar.xyz/v3',
				}),
				timeoutMs: 50,
				fetchImpl: (async (input: string | URL | Request, init?: RequestInit) => {
					const url = typeof input === 'string' ? input : input.toString()
					const headers = new Headers(init?.headers)
					requests.push({ url, method: init?.method, apiKey: headers.get('x-pollar-api-key') })
					return responder(url, init)
				}) as typeof fetch,
			})

		const fundedBalanceClient = makeClient(
			async () =>
				new Response(
					JSON.stringify({
						success: true,
						code: 'SERVER_WALLET_BALANCE',
						content: { chain: 'stellar', address: VALID_POLLAR_G_ADDRESS, exists: true },
					}),
					{ status: 200 },
				),
		)
		expect(await fundedBalanceClient.checkProviderWalletState(VALID_POLLAR_G_ADDRESS)).toEqual({
			state: 'funded',
		})
		expect(requests[0]).toEqual({
			url: `https://server.api.pollar.xyz/v3/wallets/${VALID_POLLAR_G_ADDRESS}/balance?chain=stellar`,
			method: 'GET',
			apiKey: 'sec_test_placeholder',
		})

		const alreadyFundedClient = makeClient(
			async () =>
				new Response(JSON.stringify({ success: false, code: 'WALLET_ALREADY_FUNDED' }), {
					status: 409,
				}),
		)
		expect(await alreadyFundedClient.fundProviderWallet(VALID_POLLAR_G_ADDRESS)).toEqual({
			state: 'already_funded',
		})

		const rateLimitedClient = makeClient(
			async () =>
				new Response(JSON.stringify({ success: false, code: 'RATE_LIMITED' }), {
					status: 429,
					headers: { 'Retry-After': '15' },
				}),
		)
		expect(await rateLimitedClient.fundProviderWallet(VALID_POLLAR_G_ADDRESS)).toMatchObject({
			state: 'rate_limited',
			retryAfterSeconds: 15,
		})

		const missingWalletClient = makeClient(
			async () =>
				new Response(JSON.stringify({ success: false, code: 'WALLET_NOT_FOUND' }), {
					status: 404,
				}),
		)
		expect(await missingWalletClient.fundProviderWallet(VALID_POLLAR_G_ADDRESS)).toMatchObject({
			state: 'missing_wallet',
			code: 'PROVIDER_WALLET_NOT_FOUND',
		})

		const timeoutClient = makeClient(async (_url, init) => {
			return new Promise<Response>((_resolve, reject) => {
				init?.signal?.addEventListener('abort', () => {
					reject(init.signal?.reason ?? new DOMException('Aborted', 'AbortError'))
				})
			})
		})
		expect(await timeoutClient.fundProviderWallet(VALID_POLLAR_G_ADDRESS)).toMatchObject({
			state: 'timeout',
		})

		// Non-boolean `success: "false"` must never be accepted as funded on either balance or fund.
		const stringFalseBalanceClient = makeClient(
			async () =>
				new Response(
					JSON.stringify({
						success: 'false',
						content: { chain: 'stellar', address: VALID_POLLAR_G_ADDRESS, exists: true },
					}),
					{ status: 200 },
				),
		)
		expect(
			await stringFalseBalanceClient.checkProviderWalletState(VALID_POLLAR_G_ADDRESS),
		).toMatchObject({
			state: 'unavailable',
		})

		const stringFalseFundClient = makeClient(
			async () => new Response(JSON.stringify({ success: 'false' }), { status: 200 }),
		)
		expect(await stringFalseFundClient.fundProviderWallet(VALID_POLLAR_G_ADDRESS)).toMatchObject({
			state: 'unavailable',
		})

		// Timeout must stay active while consuming response body streams after headers arrive.
		const makeStalledBodyResponse = () =>
			({
				ok: true,
				status: 200,
				headers: new Headers(),
				text: () => new Promise<string>(() => {}),
			}) as unknown as Response
		const stalledBodyClient = makeClient(async () => makeStalledBodyResponse())
		expect(await stalledBodyClient.checkProviderWalletState(VALID_POLLAR_G_ADDRESS)).toMatchObject({
			state: 'timeout',
		})
		expect(await stalledBodyClient.fundProviderWallet(VALID_POLLAR_G_ADDRESS)).toMatchObject({
			state: 'timeout',
		})
	})
})
