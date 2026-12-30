import type { TypedSupabaseClient } from '@packages/lib/types'
import type { Tables } from '@services/supabase'
import type { CommentData } from '../types/project'

export async function fetchQuestions(
	client: TypedSupabaseClient,
	projectId: string,
): Promise<CommentData[]> {
	const { data, error } = await client
		.from('comments')
		.select('*')
		.eq('project_id', projectId)
		.eq('type', 'question')
		.is('parent_comment_id', null)
		.order('created_at', { ascending: false })

	if (error) throw error
	return attachAuthors(client, data)
}

export async function fetchChildComments(
	client: TypedSupabaseClient,
	projectId: string,
): Promise<CommentData[]> {
	const { data, error } = await client
		.from('comments')
		.select('*')
		.eq('project_id', projectId)
		.not('parent_comment_id', 'is', null)
		.order('created_at', { ascending: true })

	if (error) throw error
	return attachAuthors(client, data)
}

async function attachAuthors(
	client: TypedSupabaseClient,
	data: Tables<'comments'>[],
): Promise<CommentData[]> {
	if (!data.length) return []

	const authorIds = [...new Set(data.map((comment) => comment.author_id))]
	const { data: authors, error } = await client
		.from('profiles')
		.select('id, display_name, image_url, role')
		.in('id', authorIds)

	if (error) throw error
	const authorsMap = new Map(authors.map((author) => [author.id, author]))

	return data.map((comment) => ({
		...comment,
		created_at: comment.created_at || new Date().toISOString(),
		author:
			authorsMap.get(comment.author_id) ||
			(comment.author_id?.includes('-')
				? {
						id: comment.author_id,
						full_name: 'Guest User',
						is_team_member: false,
					}
				: null),
	})) as CommentData[]
}
