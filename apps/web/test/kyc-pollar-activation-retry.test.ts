import { beforeEach, describe, expect, it, mock } from 'bun:test'
import { canonicalFromDbStatus } from '../lib/kyc/status'
import type { CanonicalKycStatus, KycDbStatus } from '../lib/kyc/types'

/**
 * Issue #1169: KYC approval must not trigger automatic Pollar wallet creation,
 * activation, or funding across webhook, callback, status-refresh, or replay paths.
 *
 * Status persistence, transition history, replay deduplication, staleness checks,
 * and pending/denied outcomes remain intact, and a Pollar outage cannot block KYC.
 */

interface DiditSessionRow {
	id: string
	user_id: string
	kyc_review_id: string | null
	session_id: string
	verification_url: string | null
	didit_status: string | null
	canonical_status: string
	last_provider_event_id: string | null
	last_provider_event_at: string | null
}

interface KycReviewRow {
	id: string
	user_id: string
	status: string
	updated_at?: string
}

interface WebhookEventRow {
	event_id: string
	session_id: string
	user_id: string | null
	didit_status: string
	processing_result: string
	provider_event_at: string | null
}

interface StatusHistoryRow {
	user_id: string
	session_id: string | null
	from_canonical_status: string | null
	to_canonical_status: string
	source: string
}

const pollarSpy = {
	createCalls: 0,
	activateCalls: 0,
	fundCalls: 0,
	outage: false,
}

const db = {
	sessions: new Map<string, DiditSessionRow>(),
	reviews: new Map<string, KycReviewRow>(),
	webhookEvents: new Map<string, WebhookEventRow>(),
	statusHistory: [] as StatusHistoryRow[],
	profileQueries: 0,
	nextReviewSeq: 1,
}

const resetFixtures = () => {
	pollarSpy.createCalls = 0
	pollarSpy.activateCalls = 0
	pollarSpy.fundCalls = 0
	pollarSpy.outage = false

	db.sessions.clear()
	db.reviews.clear()
	db.webhookEvents.clear()
	db.statusHistory = []
	db.profileQueries = 0
	db.nextReviewSeq = 1
}

const seedSession = (
	overrides: Partial<DiditSessionRow> & { session_id: string; user_id: string },
) => {
	const row: DiditSessionRow = {
		id: `row-${overrides.session_id}`,
		kyc_review_id: null,
		verification_url: 'https://verify.didit.example/session',
		didit_status: 'Not Started',
		canonical_status: 'pending',
		last_provider_event_id: null,
		last_provider_event_at: null,
		...overrides,
	}
	db.sessions.set(row.session_id, row)
	return row
}

const createServiceRoleMock = () => ({
	from: (table: string) => {
		if (table === 'profiles') {
			db.profileQueries += 1
			throw new Error('KYC approval must not query profiles for Pollar activation')
		}

		if (table === 'kyc_reviews') {
			return {
				select: () => ({
					eq: (_col: string, userId: string) => ({
						order: () => ({
							limit: () => ({
								maybeSingle: async () => {
									const match = [...db.reviews.values()].find((r) => r.user_id === userId) ?? null
									return { data: match, error: null }
								},
							}),
						}),
					}),
				}),
				update: (patch: { status: string; updated_at: string }) => ({
					eq: async (_col: string, reviewId: string) => {
						const row = db.reviews.get(reviewId)
						if (row) {
							row.status = patch.status
							row.updated_at = patch.updated_at
						}
						return { error: null }
					},
				}),
				insert: (payload: { user_id: string; status: string }) => ({
					select: () => ({
						maybeSingle: async () => {
							const id = `review-${db.nextReviewSeq++}`
							const row: KycReviewRow = { id, user_id: payload.user_id, status: payload.status }
							db.reviews.set(id, row)
							return { data: { id }, error: null }
						},
					}),
				}),
			}
		}

		throw new Error(`Unexpected public table in KYC test: ${table}`)
	},
})

const createKycSchemaMock = () => ({
	from: (table: string) => {
		if (table === 'didit_sessions') {
			return {
				select: () => ({
					eq: (_col: string, value: string) => ({
						maybeSingle: async () => ({ data: db.sessions.get(value) ?? null, error: null }),
					}),
				}),
				update: (patch: Partial<DiditSessionRow>) => ({
					eq: (_col: string, sessionId: string) => ({
						or: () => ({
							select: async () => {
								const row = db.sessions.get(sessionId)
								if (!row) return { data: [], error: null }
								Object.assign(row, patch)
								return { data: [{ session_id: sessionId }], error: null }
							},
						}),
					}),
				}),
			}
		}

		if (table === 'webhook_events') {
			return {
				insert: async (payload: WebhookEventRow) => {
					if (db.webhookEvents.has(payload.event_id)) {
						return {
							error: { code: '23505', message: 'duplicate key value violates unique constraint' },
						}
					}
					db.webhookEvents.set(payload.event_id, { ...payload })
					return { error: null }
				},
				select: () => ({
					eq: (_col: string, eventId: string) => ({
						maybeSingle: async () => ({
							data: db.webhookEvents.get(eventId) ?? null,
							error: null,
						}),
					}),
				}),
				update: (patch: { processing_result: string }) => {
					const filters: Array<[string, unknown]> = []
					const chain = {
						eq: (col: string, val: unknown) => {
							filters.push([col, val])
							return chain
						},
						select: async () => {
							const eventId = String(filters.find(([c]) => c === 'event_id')?.[1] ?? '')
							const row = db.webhookEvents.get(eventId)
							if (!row) return { data: [], error: null }
							const matches = filters.every(([c, v]) =>
								c === 'event_id' ? row.event_id === v : row.processing_result === v,
							)
							if (!matches) return { data: [], error: null }
							row.processing_result = patch.processing_result
							return { data: [{ event_id: row.event_id }], error: null }
						},
						then: (
							onFulfilled?: (value: { error: null }) => unknown,
							onRejected?: (reason: unknown) => unknown,
						) => {
							const eventId = String(filters.find(([c]) => c === 'event_id')?.[1] ?? '')
							const row = db.webhookEvents.get(eventId)
							if (row) row.processing_result = patch.processing_result
							return Promise.resolve({ error: null }).then(onFulfilled, onRejected)
						},
					}
					return chain
				},
			}
		}

		if (table === 'status_history') {
			return {
				insert: async (payload: StatusHistoryRow) => {
					db.statusHistory.push(payload)
					return { error: null }
				},
			}
		}

		throw new Error(`Unexpected kyc table: ${table}`)
	},
})

const installSuiteMocks = () => {
	mock.module('@packages/lib/supabase', () => ({
		supabase: createServiceRoleMock(),
	}))

	mock.module('@/lib/logger', () => ({
		logger: { error: () => undefined, warn: () => undefined, info: () => undefined },
	}))

	mock.module('~/lib/logger', () => ({
		logger: { error: () => undefined, warn: () => undefined, info: () => undefined },
	}))

	mock.module('../lib/kyc/supabase-kyc-client', () => ({
		getKycSchemaClient: () => createKycSchemaMock(),
	}))

	mock.module('~/lib/kyc/supabase-kyc-client', () => ({
		getKycSchemaClient: () => createKycSchemaMock(),
	}))

	mock.module('../lib/kyc/session-service', () => ({
		findDiditSessionBySessionId: async (sessionId: string) => {
			const row = db.sessions.get(sessionId)
			if (!row) return null
			return {
				id: row.id,
				userId: row.user_id,
				kycReviewId: row.kyc_review_id,
				sessionId: row.session_id,
				verificationUrl: row.verification_url,
				diditStatus: row.didit_status,
				canonicalStatus: row.canonical_status,
				lastProviderEventId: row.last_provider_event_id,
				lastProviderEventAt: row.last_provider_event_at,
			}
		},
		findLatestDiditSessionForUser: async (userId: string) => {
			const row = [...db.sessions.values()].find((s) => s.user_id === userId)
			if (!row) return null
			return {
				id: row.id,
				userId: row.user_id,
				kycReviewId: row.kyc_review_id,
				sessionId: row.session_id,
				verificationUrl: row.verification_url,
				diditStatus: row.didit_status,
				canonicalStatus: row.canonical_status,
				lastProviderEventId: row.last_provider_event_id,
				lastProviderEventAt: row.last_provider_event_at,
			}
		},
		resolveKycStatus: (params: {
			sessionStatus: CanonicalKycStatus | null
			reviewStatus: KycDbStatus | null
		}): CanonicalKycStatus => {
			if (
				params.sessionStatus === 'approved' ||
				canonicalFromDbStatus(params.reviewStatus) === 'approved'
			) {
				return 'approved'
			}
			return params.sessionStatus ?? canonicalFromDbStatus(params.reviewStatus)
		},
		hasAnyApprovedSessionForUser: async (userId: string) =>
			[...db.sessions.values()].some(
				(s) => s.user_id === userId && s.canonical_status === 'approved',
			),
		getCanonicalKycStatusForUser: async (userId: string): Promise<CanonicalKycStatus> => {
			const session = [...db.sessions.values()].find((s) => s.user_id === userId)
			const review = [...db.reviews.values()].find((r) => r.user_id === userId)
			const reviewCanonical = canonicalFromDbStatus((review?.status as KycDbStatus) ?? null)
			if (session?.canonical_status === 'approved' || reviewCanonical === 'approved') {
				return 'approved'
			}
			return (session?.canonical_status as CanonicalKycStatus | undefined) ?? reviewCanonical
		},
		upsertKycReviewStatus: async (params: {
			userId: string
			canonicalStatus: string
			existingReviewId?: string | null
		}) => {
			const existing = params.existingReviewId
				? db.reviews.get(params.existingReviewId)
				: [...db.reviews.values()].find((r) => r.user_id === params.userId)
			if (existing) {
				existing.status = params.canonicalStatus
				return existing.id
			}
			const id = `review-${db.nextReviewSeq++}`
			db.reviews.set(id, { id, user_id: params.userId, status: params.canonicalStatus })
			return id
		},
		recordKycStatusTransition: async (entry: {
			userId: string
			sessionId?: string | null
			fromCanonicalStatus?: string | null
			toCanonicalStatus: string
			source: string
		}) => {
			if (entry.fromCanonicalStatus === entry.toCanonicalStatus) {
				return
			}
			db.statusHistory.push({
				user_id: entry.userId,
				session_id: entry.sessionId ?? null,
				from_canonical_status: entry.fromCanonicalStatus ?? null,
				to_canonical_status: entry.toCanonicalStatus,
				source: entry.source,
			})
		},
	}))

	mock.module('~/lib/pollar/bridge/link-pollar-user', () => ({
		activatePollarWalletForProfile: async () => {
			pollarSpy.activateCalls += 1
			if (pollarSpy.outage) throw new Error('Pollar upstream 503')
		},
		linkPollarUser: async () => {
			pollarSpy.createCalls += 1
			if (pollarSpy.outage) throw new Error('Pollar upstream 503')
		},
	}))

	mock.module('~/lib/pollar/bridge/verify-pollar-token', () => ({
		activatePollarWallet: async () => {
			pollarSpy.activateCalls += 1
			pollarSpy.fundCalls += 1
			if (pollarSpy.outage) throw new Error('Pollar upstream 503')
		},
	}))
}

installSuiteMocks()

const { applyDiditStatusUpdate } = await import('~/lib/kyc/webhook-service')

beforeEach(() => {
	installSuiteMocks()
	resetFixtures()
})

describe('KYC approval without automatic Pollar wallet activation', () => {
	it('decouples KYC session and webhook services from Pollar wallet activation helpers', async () => {
		const sessionServiceSource = await Bun.file(
			new URL('../lib/kyc/session-service.ts', import.meta.url),
		).text()
		const webhookServiceSource = await Bun.file(
			new URL('../lib/kyc/webhook-service.ts', import.meta.url),
		).text()

		expect(sessionServiceSource).not.toContain('activatePollarWalletForProfile')
		expect(sessionServiceSource).not.toContain('activatePollarIfApproved')
		expect(sessionServiceSource).not.toContain('~/lib/pollar/')
		expect(webhookServiceSource).not.toContain('activatePollarIfApproved')
		expect(webhookServiceSource).not.toContain('~/lib/pollar/')
	})

	it('approves a new account across webhook, callback, and check_status with zero Pollar calls', async () => {
		for (const source of ['webhook', 'callback', 'check_status'] as const) {
			resetFixtures()
			const sessionId = `session-new-${source}`
			seedSession({ session_id: sessionId, user_id: `user-${source}` })

			const result = await applyDiditStatusUpdate({
				sessionId,
				diditStatus: 'Approved',
				userId: `user-${source}`,
				source,
				eventId: `evt-new-${source}`,
				providerEventAt: new Date('2026-10-01T12:00:00.000Z'),
			})

			expect(result).toEqual({
				applied: true,
				canonicalStatus: 'approved',
				userId: `user-${source}`,
			})
			expect(db.sessions.get(sessionId)?.canonical_status).toBe('approved')
			expect([...db.reviews.values()][0]?.status).toBe('approved')
			expect(db.statusHistory).toHaveLength(1)
			expect(db.statusHistory[0]?.to_canonical_status).toBe('approved')
			expect(db.statusHistory[0]?.source).toBe(source)
			expect(pollarSpy).toEqual({
				createCalls: 0,
				activateCalls: 0,
				fundCalls: 0,
				outage: false,
			})
			expect(db.profileQueries).toBe(0)
		}
	})

	it('approves a returning account without triggering Pollar even during a Pollar outage', async () => {
		pollarSpy.outage = true
		db.reviews.set('review-existing', {
			id: 'review-existing',
			user_id: 'returning-user',
			status: 'pending',
		})
		seedSession({
			session_id: 'session-returning',
			user_id: 'returning-user',
			kyc_review_id: 'review-existing',
			didit_status: 'In Progress',
			canonical_status: 'pending',
			last_provider_event_at: '2026-10-01T10:00:00.000Z',
		})

		const result = await applyDiditStatusUpdate({
			sessionId: 'session-returning',
			diditStatus: 'Approved',
			userId: 'returning-user',
			source: 'webhook',
			eventId: 'evt-returning-approve',
			providerEventAt: new Date('2026-10-01T12:00:00.000Z'),
		})

		expect(result).toEqual({
			applied: true,
			canonicalStatus: 'approved',
			userId: 'returning-user',
		})
		expect(db.reviews.get('review-existing')?.status).toBe('approved')
		expect(db.sessions.get('session-returning')?.canonical_status).toBe('approved')
		expect(pollarSpy.createCalls).toBe(0)
		expect(pollarSpy.activateCalls).toBe(0)
		expect(pollarSpy.fundCalls).toBe(0)
		expect(db.profileQueries).toBe(0)
	})

	it('retains expected results for repeated approval, webhook replay, and stale events', async () => {
		seedSession({
			session_id: 'session-replay',
			user_id: 'user-replay',
			canonical_status: 'pending',
		})

		const firstApproval = await applyDiditStatusUpdate({
			sessionId: 'session-replay',
			diditStatus: 'Approved',
			source: 'webhook',
			eventId: 'evt-approve-1',
			providerEventAt: new Date('2026-10-01T12:00:00.000Z'),
		})
		expect(firstApproval).toEqual({
			applied: true,
			canonicalStatus: 'approved',
			userId: 'user-replay',
		})

		// Exact replay of the same event ID is deduplicated
		const replay = await applyDiditStatusUpdate({
			sessionId: 'session-replay',
			diditStatus: 'Approved',
			source: 'webhook',
			eventId: 'evt-approve-1',
			providerEventAt: new Date('2026-10-01T12:00:00.000Z'),
		})
		expect(replay).toEqual({
			applied: false,
			reason: 'duplicate',
			canonicalStatus: 'approved',
			userId: 'user-replay',
		})

		// Repeated approval with a newer event ID succeeds without adding duplicate transition noise
		const repeatedApproval = await applyDiditStatusUpdate({
			sessionId: 'session-replay',
			diditStatus: 'Approved',
			source: 'callback',
			eventId: 'evt-approve-2',
			providerEventAt: new Date('2026-10-01T12:05:00.000Z'),
		})
		expect(repeatedApproval).toEqual({
			applied: true,
			canonicalStatus: 'approved',
			userId: 'user-replay',
		})
		expect(db.statusHistory).toHaveLength(1)

		// Older non-approved event is rejected as stale and cannot downgrade approval
		const stalePending = await applyDiditStatusUpdate({
			sessionId: 'session-replay',
			diditStatus: 'In Progress',
			source: 'webhook',
			eventId: 'evt-stale-pending',
			providerEventAt: new Date('2026-10-01T11:00:00.000Z'),
		})
		expect(stalePending).toEqual({
			applied: false,
			reason: 'stale',
			canonicalStatus: 'pending',
			userId: 'user-replay',
		})
		expect(db.sessions.get('session-replay')?.canonical_status).toBe('approved')
		expect(pollarSpy.createCalls + pollarSpy.activateCalls + pollarSpy.fundCalls).toBe(0)
	})

	it('preserves pending and denied KYC fixture outcomes with zero Pollar calls', async () => {
		seedSession({
			session_id: 'session-pending',
			user_id: 'user-pending',
			canonical_status: 'not_started',
		})
		const pendingResult = await applyDiditStatusUpdate({
			sessionId: 'session-pending',
			diditStatus: 'In Progress',
			source: 'webhook',
			eventId: 'evt-pending',
			providerEventAt: new Date('2026-10-01T10:00:00.000Z'),
		})
		expect(pendingResult).toEqual({
			applied: true,
			canonicalStatus: 'pending',
			userId: 'user-pending',
		})
		expect(db.sessions.get('session-pending')?.canonical_status).toBe('pending')

		seedSession({
			session_id: 'session-denied',
			user_id: 'user-denied',
			canonical_status: 'pending',
		})
		const deniedResult = await applyDiditStatusUpdate({
			sessionId: 'session-denied',
			diditStatus: 'Declined',
			source: 'webhook',
			eventId: 'evt-denied',
			providerEventAt: new Date('2026-10-01T10:30:00.000Z'),
		})
		expect(deniedResult).toEqual({
			applied: true,
			canonicalStatus: 'rejected',
			userId: 'user-denied',
		})
		expect(db.sessions.get('session-denied')?.canonical_status).toBe('rejected')
		expect(db.statusHistory.map((h) => h.to_canonical_status)).toEqual(['pending', 'rejected'])
		expect(pollarSpy.createCalls + pollarSpy.activateCalls + pollarSpy.fundCalls).toBe(0)
	})
})
