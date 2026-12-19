import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const trace: Array<[string, string]> = []
let row: { id: string; name: string; founder_id: string } | null
let databaseError: Error | null = null
let userId: string | undefined
let memberRole: string | null = null
const viewerClient = {
	from(table: string) {
		trace.push(['from', table])
		return {
			select(columns: string) {
				trace.push(['select', columns])
				return {
					eq(column: string, value: string) {
						trace.push([column, value])
						return { maybeSingle: async () => ({ data: row, error: databaseError }) }
					},
				}
			},
		}
	},
}
const serverClient = mock(async () => viewerClient)
mock.module('@packages/lib/supabase-server', () => ({ createSupabaseServerClient: serverClient }))
mock.module('@/lib/logger', () => ({ logger: { error: () => {} } }))
mock.module('~/components/sections/foundations/manage/foundation-campaigns-wrapper', () => ({
	FoundationCampaignsWrapper: (props: { foundationId: string; foundationSlug: string }) => (
		<div data-foundation-id={props.foundationId} data-foundation-slug={props.foundationSlug} />
	),
}))
mock.module('~/components/sections/foundations/manage/shared/manage-page-shell', () => ({
	ManagePageShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}))
mock.module('next-auth', () => ({
	getServerSession: async () => (userId ? { user: { id: userId } } : null),
}))
mock.module('~/lib/auth/auth-options', () => ({ nextAuthOption: {} }))
mock.module('next/navigation', () => ({
	redirect: (url: string) => {
		throw new Error(`redirect:${url}`)
	},
	notFound: () => {
		throw new Error('not-found')
	},
}))
mock.module('@packages/lib/supabase', () => ({
	supabase: {
		from: (table: string) => {
			const query = {
				select: () => query,
				eq: () => query,
				in: (_column: string, roles: string[]) => {
					expect(roles).toEqual(['core', 'admin', 'editor'])
					return query
				},
				maybeSingle: async () => ({
					data: table === 'foundation_members' && memberRole ? { role: memberRole } : null,
				}),
			}
			return query
		},
	},
}))
mock.module('~/components/shared/layout/web3-providers', () => ({
	Web3Providers: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))
mock.module('~/components/sections/foundations/manage/foundation-manage-command-center', () => ({
	FoundationManageCommandCenter: () => <nav>Manage</nav>,
}))
const { default: Page } = await import('../app/(routes)/foundations/[slug]/manage/campaigns/page')
const { default: Layout } = await import('../app/(routes)/foundations/[slug]/manage/layout')
const params = () => Promise.resolve({ slug: 'community-fund' })
beforeEach(() => {
	trace.length = 0
	serverClient.mockClear()
	row = { id: 'foundation-42', name: 'Community Fund', founder_id: 'founder-7' }
	databaseError = null
	userId = 'founder-7'
	memberRole = null
})
describe('foundation campaigns metadata lookup', () => {
	test('uses the viewer client for one metadata query and preserves ID/slug', async () => {
		const html = renderToStaticMarkup(await Page({ params: params() }))
		expect(serverClient).toHaveBeenCalledWith()
		expect(trace).toEqual([
			['from', 'foundations'],
			['select', 'id, name, founder_id'],
			['slug', 'community-fund'],
		])
		expect(html).toContain('data-foundation-id="foundation-42"')
		expect(html).toContain('data-foundation-slug="community-fund"')
	})
	test('keeps missing slugs distinct from database failures', async () => {
		row = null
		expect(renderToStaticMarkup(await Page({ params: params() }))).toContain('Foundation Not Found')
		databaseError = new Error('database unavailable')
		await expect(Page({ params: params() })).rejects.toBe(databaseError)
	})
})
describe('manage layout authorization', () => {
	test('allows the founder and authorized team members', async () => {
		for (const id of ['founder-7', 'editor-8']) {
			userId = id
			memberRole = id === 'editor-8' ? 'editor' : null
			expect(
				renderToStaticMarkup(await Layout({ params: params(), children: 'Campaigns' })),
			).toContain('Campaigns')
		}
	})
	test('redirects anonymous and unauthorized viewers', async () => {
		for (const id of [undefined, 'outsider']) {
			userId = id
			await expect(Layout({ params: params(), children: null })).rejects.toThrow(
				'redirect:/foundations/community-fund',
			)
		}
	})
	test('preserves layout not-found and database-error behavior', async () => {
		row = null
		await expect(Layout({ params: params(), children: null })).rejects.toThrow('not-found')
		databaseError = new Error('database unavailable')
		await expect(Layout({ params: params(), children: null })).rejects.toBe(databaseError)
	})
})
