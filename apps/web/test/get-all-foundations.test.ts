import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import type { TypedSupabaseClient } from '@packages/lib/types'
import { getAllFoundations } from '~/lib/queries/foundations/get-all-foundations'

interface QueryResponse {
	data: unknown
	error: unknown
}

interface RecordedCall {
	table: string
	method: string
	args: unknown[]
}

interface Deferred<T> {
	promise: Promise<T>
	resolve: (value: T) => void
	reject: (reason: unknown) => void
}

type TableHandler = () => Promise<QueryResponse>

let trace: string[]
let calls: RecordedCall[]
let handlers: Record<string, TableHandler>

function createDeferred<T>(): Deferred<T> {
	let resolve: ((value: T) => void) | undefined
	let reject: ((reason: unknown) => void) | undefined
	const promise = new Promise<T>((done, fail) => {
		resolve = done
		reject = fail
	})
	return {
		promise,
		resolve: (value) => resolve?.(value),
		reject: (reason) => reject?.(reason),
	}
}

/**
 * Mirrors the lazy Supabase builder: chain methods only record arguments, and
 * the request is "sent" when `then` is invoked.
 */
class FakeQuery implements PromiseLike<QueryResponse> {
	constructor(private readonly table: string) {}

	private record(method: string, args: unknown[]) {
		calls.push({ table: this.table, method, args })
		return this
	}

	select(...args: unknown[]) {
		return this.record('select', args)
	}

	order(...args: unknown[]) {
		return this.record('order', args)
	}

	limit(...args: unknown[]) {
		return this.record('limit', args)
	}

	eq(...args: unknown[]) {
		return this.record('eq', args)
	}

	in(...args: unknown[]) {
		return this.record('in', args)
	}

	then<TResult1 = QueryResponse, TResult2 = never>(
		onfulfilled?: ((value: QueryResponse) => TResult1 | PromiseLike<TResult1>) | null,
		onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
	): Promise<TResult1 | TResult2> {
		trace.push(`start:${this.table}`)
		const handler = handlers[this.table]
		if (!handler) {
			return Promise.reject(new Error(`Unexpected table: ${this.table}`)).then(
				onfulfilled,
				onrejected,
			)
		}
		return handler().then(onfulfilled, onrejected)
	}
}

const fromTables: string[] = []

const client = {
	from(table: string) {
		fromTables.push(table)
		return new FakeQuery(table)
	},
} as unknown as TypedSupabaseClient

function callsFor(table: string, method?: string) {
	return calls.filter((call) => call.table === table && (!method || call.method === method))
}

function fromCount(table: string) {
	return fromTables.filter((name) => name === table).length
}

function respondWith(response: QueryResponse): TableHandler {
	return async () => response
}

function holdOn(table: string, deferred: Deferred<QueryResponse>): TableHandler {
	return () =>
		deferred.promise.then((response) => {
			trace.push(`resolve:${table}`)
			return response
		})
}

async function flushMicrotasks() {
	await new Promise((resolve) => setTimeout(resolve, 0))
}

function foundationRow(overrides: Record<string, unknown> = {}) {
	return {
		id: 'foundation-1',
		name: 'Water for All',
		slug: 'water-for-all',
		description: 'Clean water projects',
		story: 'Our story',
		impact_highlights: ['10 wells built'],
		logo_url: 'https://cdn.example/logo.png',
		cover_image_url: 'https://cdn.example/cover.png',
		founder_id: 'user-1',
		founded_year: 2019,
		mission: 'Our mission',
		vision: 'Our vision',
		website_url: 'https://water.example',
		social_links: { x: 'https://x.example/water' },
		source_locale: 'en',
		total_donations_received: '1250.50',
		total_campaigns_completed: 3,
		total_campaigns_open: 1,
		created_at: '2024-01-01T00:00:00Z',
		updated_at: '2024-02-01T00:00:00Z',
		...overrides,
	}
}

function profileRow(overrides: Record<string, unknown> = {}) {
	return {
		id: 'user-1',
		display_name: 'Ana Founder',
		image_url: 'https://cdn.example/ana.png',
		slug: 'ana-founder',
		...overrides,
	}
}

function translationRow(overrides: Record<string, unknown> = {}) {
	return {
		id: 'translation-1',
		entity_type: 'foundation',
		entity_id: 'foundation-1',
		locale: 'es',
		fields: {
			name: 'Agua para Todos',
			description: 'Proyectos de agua limpia',
			story: 'Nuestra historia',
			mission: 'Nuestra misión',
			vision: 'Nuestra visión',
			impact_highlights: ['10 pozos construidos'],
		},
		source_locale: 'en',
		source_hash: 'hash-1',
		status: 'complete',
		error_message: null,
		model_id: 'model-1',
		translated_at: '2024-02-02T00:00:00Z',
		...overrides,
	}
}

beforeEach(() => {
	trace = []
	calls = []
	fromTables.length = 0
	handlers = {
		foundations: respondWith({ data: [foundationRow()], error: null }),
		content_translations: respondWith({ data: [], error: null }),
		profiles: respondWith({ data: [profileRow()], error: null }),
	}
})

describe('getAllFoundations enrichment concurrency', () => {
	for (const order of [
		['content_translations', 'profiles'],
		['profiles', 'content_translations'],
	] as const) {
		test(`starts translations and founder profiles before either resolves (resolve ${order.join(' then ')})`, async () => {
			const deferreds: Record<string, Deferred<QueryResponse>> = {
				content_translations: createDeferred<QueryResponse>(),
				profiles: createDeferred<QueryResponse>(),
			}
			handlers.content_translations = holdOn('content_translations', deferreds.content_translations)
			handlers.profiles = holdOn('profiles', deferreds.profiles)

			const resultPromise = getAllFoundations(client, 'most-recent', undefined, {
				viewerLocale: 'es',
			})
			await flushMicrotasks()

			// Both enrichment reads are in flight and neither has resolved; their relative order is free.
			expect(trace[0]).toBe('start:foundations')
			expect(trace.slice(1).sort()).toEqual(['start:content_translations', 'start:profiles'])

			const responses: Record<string, QueryResponse> = {
				content_translations: { data: [translationRow()], error: null },
				profiles: { data: [profileRow()], error: null },
			}
			for (const table of order) {
				deferreds[table].resolve(responses[table])
				await flushMicrotasks()
			}

			const result = await resultPromise
			expect(trace.slice(3)).toEqual(order.map((table) => `resolve:${table}`))
			expect(result).toHaveLength(1)
			expect(result[0].name).toBe('Agua para Todos')
			expect(result[0].founder).toEqual({
				id: 'user-1',
				displayName: 'Ana Founder',
				imageUrl: 'https://cdn.example/ana.png',
				slug: 'ana-founder',
			})
		})
	}
})

describe('getAllFoundations lookups', () => {
	for (const data of [[], null]) {
		test(`skips both enrichment reads when foundations data is ${JSON.stringify(data)}`, async () => {
			handlers.foundations = respondWith({ data, error: null })

			const result = await getAllFoundations(client)

			expect(result).toEqual([])
			expect(fromCount('content_translations')).toBe(0)
			expect(fromCount('profiles')).toBe(0)
			expect(trace).toEqual(['start:foundations'])
		})
	}

	test('skips translations when localization is disabled and returns source fields', async () => {
		handlers.content_translations = respondWith({ data: [translationRow()], error: null })

		const result = await getAllFoundations(client, 'most-recent', undefined, {
			localize: false,
			viewerLocale: 'es',
		})

		expect(fromCount('content_translations')).toBe(0)
		expect(fromCount('profiles')).toBe(1)
		expect(trace).toEqual(['start:foundations', 'start:profiles'])
		expect(result[0].name).toBe('Water for All')
		expect(result[0].description).toBe('Clean water projects')
		expect(result[0].impactHighlights).toEqual(['10 wells built'])
		expect(result[0].founder?.displayName).toBe('Ana Founder')
	})

	test('deduplicates repeated founder ids in first-occurrence order', async () => {
		handlers.foundations = respondWith({
			data: [
				foundationRow({ id: 'foundation-1', founder_id: 'user-2' }),
				foundationRow({ id: 'foundation-2', founder_id: 'user-1' }),
				foundationRow({ id: 'foundation-3', founder_id: 'user-2' }),
				foundationRow({ id: 'foundation-4', founder_id: 'user-1' }),
			],
			error: null,
		})
		handlers.profiles = respondWith({
			data: [profileRow({ id: 'user-1' }), profileRow({ id: 'user-2', display_name: 'Ben' })],
			error: null,
		})

		const result = await getAllFoundations(client)

		expect(fromCount('profiles')).toBe(1)
		expect(callsFor('profiles', 'select')).toEqual([
			{ table: 'profiles', method: 'select', args: ['id, display_name, image_url, slug'] },
		])
		expect(callsFor('profiles', 'in')).toEqual([
			{ table: 'profiles', method: 'in', args: ['id', ['user-2', 'user-1']] },
		])
		expect(callsFor('content_translations', 'in')[0].args).toEqual([
			'entity_id',
			['foundation-1', 'foundation-2', 'foundation-3', 'foundation-4'],
		])
		expect(result.map((foundation) => foundation.founder?.displayName)).toEqual([
			'Ben',
			'Ana Founder',
			'Ben',
			'Ana Founder',
		])
	})

	test('queries translations for the default viewer locale', async () => {
		await getAllFoundations(client)

		expect(callsFor('content_translations', 'eq')).toEqual([
			{ table: 'content_translations', method: 'eq', args: ['entity_type', 'foundation'] },
			{ table: 'content_translations', method: 'eq', args: ['locale', 'en'] },
		])
		expect(callsFor('content_translations', 'in')).toEqual([
			{ table: 'content_translations', method: 'in', args: ['entity_id', ['foundation-1']] },
			{
				table: 'content_translations',
				method: 'in',
				args: ['status', ['complete', 'pending', 'stale']],
			},
		])
	})

	test('forwards an explicit viewer locale to the translations query', async () => {
		await getAllFoundations(client, 'most-recent', undefined, { viewerLocale: 'es' })

		expect(callsFor('content_translations', 'eq')).toContainEqual({
			table: 'content_translations',
			method: 'eq',
			args: ['locale', 'es'],
		})
	})
})

describe('getAllFoundations output shape', () => {
	test('maps a translated foundation and a foundation with a missing founder', async () => {
		handlers.foundations = respondWith({
			data: [
				foundationRow(),
				foundationRow({
					id: 'foundation-2',
					name: 'Seeds of Hope',
					slug: 'seeds-of-hope',
					description: 'Farming support',
					story: null,
					impact_highlights: null,
					logo_url: null,
					cover_image_url: null,
					founder_id: 'user-missing',
					founded_year: 2021,
					mission: null,
					vision: null,
					website_url: null,
					social_links: {},
					source_locale: null,
					total_donations_received: null,
					total_campaigns_completed: null,
					total_campaigns_open: null,
				}),
			],
			error: null,
		})
		handlers.content_translations = respondWith({ data: [translationRow()], error: null })
		handlers.profiles = respondWith({ data: [profileRow()], error: null })

		const result = await getAllFoundations(client, 'most-recent', undefined, {
			viewerLocale: 'es',
		})

		expect(result).toEqual([
			{
				id: 'foundation-1',
				name: 'Agua para Todos',
				slug: 'water-for-all',
				description: 'Proyectos de agua limpia',
				story: 'Nuestra historia',
				impactHighlights: ['10 pozos construidos'],
				logoUrl: 'https://cdn.example/logo.png',
				coverImageUrl: 'https://cdn.example/cover.png',
				founderId: 'user-1',
				foundedYear: 2019,
				mission: 'Nuestra misión',
				vision: 'Nuestra visión',
				websiteUrl: 'https://water.example',
				socialLinks: { x: 'https://x.example/water' },
				sourceLocale: 'en',
				totalDonationsReceived: 1250.5,
				totalCampaignsCompleted: 3,
				totalCampaignsOpen: 1,
				createdAt: '2024-01-01T00:00:00Z',
				updatedAt: '2024-02-01T00:00:00Z',
				founder: {
					id: 'user-1',
					displayName: 'Ana Founder',
					imageUrl: 'https://cdn.example/ana.png',
					slug: 'ana-founder',
				},
			},
			{
				id: 'foundation-2',
				name: 'Seeds of Hope',
				slug: 'seeds-of-hope',
				description: 'Farming support',
				story: null,
				impactHighlights: [],
				logoUrl: null,
				coverImageUrl: null,
				founderId: 'user-missing',
				foundedYear: 2021,
				mission: null,
				vision: null,
				websiteUrl: null,
				socialLinks: {},
				sourceLocale: 'en',
				totalDonationsReceived: 0,
				totalCampaignsCompleted: 0,
				totalCampaignsOpen: 0,
				createdAt: '2024-01-01T00:00:00Z',
				updatedAt: '2024-02-01T00:00:00Z',
				founder: null,
			},
		])
	})

	test('preserves the query row order', async () => {
		handlers.foundations = respondWith({
			data: [
				foundationRow({ id: 'foundation-c' }),
				foundationRow({ id: 'foundation-a' }),
				foundationRow({ id: 'foundation-b' }),
			],
			error: null,
		})

		const result = await getAllFoundations(client)

		expect(result.map((foundation) => foundation.id)).toEqual([
			'foundation-c',
			'foundation-a',
			'foundation-b',
		])
	})

	test('applies limit only when provided', async () => {
		await getAllFoundations(client, 'most-recent', 6)
		expect(callsFor('foundations', 'limit')).toEqual([
			{ table: 'foundations', method: 'limit', args: [6] },
		])

		calls = []
		await getAllFoundations(client, 'most-recent')
		expect(callsFor('foundations', 'limit')).toEqual([])
	})

	for (const [slug, column, ascending] of [
		['most-donations', 'total_donations_received', false],
		['oldest', 'founded_year', true],
		['unknown-sort', 'created_at', false],
	] as const) {
		test(`maps sort slug ${slug} to ${column} ${ascending ? 'asc' : 'desc'}`, async () => {
			await getAllFoundations(client, slug)

			expect(callsFor('foundations', 'order')).toEqual([
				{ table: 'foundations', method: 'order', args: [column, { ascending }] },
			])
		})
	}
})

describe('getAllFoundations errors', () => {
	const unhandled: unknown[] = []
	const onUnhandled = (reason: unknown) => {
		unhandled.push(reason)
	}

	beforeEach(() => {
		unhandled.length = 0
		process.on('unhandledRejection', onUnhandled)
	})

	afterEach(() => {
		process.off('unhandledRejection', onUnhandled)
	})

	test('throws the foundations query error', async () => {
		const error = new Error('foundations failed')
		handlers.foundations = respondWith({ data: null, error })

		await expect(getAllFoundations(client)).rejects.toBe(error)
		expect(fromCount('content_translations')).toBe(0)
		expect(fromCount('profiles')).toBe(0)
	})

	test('rejects with the translations error while profiles is still pending', async () => {
		const error = new Error('translations failed')
		const profiles = createDeferred<QueryResponse>()
		handlers.content_translations = respondWith({ data: null, error })
		handlers.profiles = holdOn('profiles', profiles)

		let outcome: unknown = 'pending'
		getAllFoundations(client).then(
			() => {
				outcome = 'resolved'
			},
			(reason: unknown) => {
				outcome = reason
			},
		)
		await flushMicrotasks()

		// Settled with the translations error before the profiles read has resolved.
		expect(outcome).toBe(error)
		expect(trace).not.toContain('resolve:profiles')

		profiles.reject(new Error('profiles failed late'))
		await flushMicrotasks()
		expect(outcome).toBe(error)
		expect(unhandled).toEqual([])
	})

	test('tolerates a profiles error and returns null founders', async () => {
		handlers.profiles = respondWith({ data: null, error: new Error('profiles failed') })

		const result = await getAllFoundations(client)

		expect(result).toHaveLength(1)
		expect(result[0].founder).toBeNull()
		expect(result[0].name).toBe('Water for All')
	})
})
