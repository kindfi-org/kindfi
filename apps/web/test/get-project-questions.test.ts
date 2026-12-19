import { describe, expect, test } from 'bun:test'
import { getProjectQuestions } from '../lib/queries/projects/get-project-questions'

type Row = Record<string, unknown>

interface FakeClientOptions {
	comments?: Row[]
	profiles?: Row[]
	commentsError?: Error | null
	profilesError?: Error | null
}

// Minimal chainable Supabase stand-in that records which tables were queried
// and what the final .in() call received, so tests can assert request counts.
function makeFakeClient({
	comments = [],
	profiles = [],
	commentsError = null,
	profilesError = null,
}: FakeClientOptions) {
	const queriedTables: string[] = []
	const inCalls: Array<{ table: string; column: string; values: unknown }> = []

	const client = {
		from(table: string) {
			queriedTables.push(table)
			const builder = {
				select: () => builder,
				eq: () => builder,
				in: (column: string, values: unknown) => {
					inCalls.push({ table, column, values })
					return builder
				},
				// biome-ignore lint/suspicious/noThenProperty: Supabase builders are thenable
				then: (
					resolve: (value: { data: Row[]; error: Error | null }) => void,
				) =>
					resolve(
						table === 'comments'
							? { data: comments, error: commentsError }
							: { data: profiles, error: profilesError },
					),
			}
			return builder
		},
	}

	return { client: client as never, queriedTables, inCalls }
}

const question = {
	id: 'q1',
	content: 'How are funds released?',
	created_at: '2026-12-01T00:00:00Z',
	type: 'question',
	parent_comment_id: null,
	author_id: 'author-1',
}

describe('getProjectQuestions', () => {
	test('empty project runs one comments query and zero profile queries', async () => {
		const { client, queriedTables } = makeFakeClient({ comments: [] })

		const result = await getProjectQuestions(client, 'project-1')

		expect(result).toEqual([])
		expect(queriedTables).toEqual(['comments'])
	})

	test('populated project batches unique author IDs into one profile query', async () => {
		const comments = [
			question,
			{
				id: 'a1',
				content: 'In milestones.',
				created_at: null,
				type: 'answer',
				parent_comment_id: 'q1',
				author_id: 'author-1',
			},
			{
				id: 'q2',
				content: 'Any updates?',
				created_at: '2026-12-02T00:00:00Z',
				type: 'question',
				parent_comment_id: null,
				author_id: 'missing-author',
			},
		]
		const profiles = [
			{ id: 'author-1', display_name: 'Ana', image_url: '/ana.png' },
		]
		const { client, queriedTables, inCalls } = makeFakeClient({
			comments,
			profiles,
		})

		const result = await getProjectQuestions(client, 'project-1')

		// One comments query + one batched profiles query with deduped IDs,
		// even though author-1 appears twice.
		expect(queriedTables).toEqual(['comments', 'profiles'])
		const profileLookup = inCalls.find((call) => call.table === 'profiles')
		expect(profileLookup?.column).toBe('id')
		expect(profileLookup?.values).toEqual(['author-1', 'missing-author'])

		// Order, parent IDs and repeated-author enrichment are preserved.
		expect(result.map((item) => item.id)).toEqual(['q1', 'a1', 'q2'])
		expect(result[0].author).toEqual({
			id: 'author-1',
			name: 'Ana',
			avatar: '/ana.png',
		})
		expect(result[1].author.name).toBe('Ana')
		expect(result[1].parentId).toBe('q1')
		expect(result[1].date).toBe('')

		// Missing profile keeps the existing placeholders.
		expect(result[2].author).toEqual({
			id: 'missing-author',
			name: 'Unknown',
			avatar: '/images/placeholder.png',
		})
	})

	test('comments query error is thrown before any profile query', async () => {
		const { client, queriedTables } = makeFakeClient({
			commentsError: new Error('comments failed'),
		})

		expect(getProjectQuestions(client, 'project-1')).rejects.toThrow(
			'comments failed',
		)
		expect(queriedTables).toEqual(['comments'])
	})

	test('profiles query error is thrown', async () => {
		const { client } = makeFakeClient({
			comments: [question],
			profilesError: new Error('profiles failed'),
		})

		expect(getProjectQuestions(client, 'project-1')).rejects.toThrow(
			'profiles failed',
		)
	})
})
