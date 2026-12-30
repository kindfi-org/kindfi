import { illustrations, themes } from './brand'
import { type Language, original, type Post, plan } from './content'

export const statuses = ['Draft', 'Reviewed', 'Published'] as const
export type Status = (typeof statuses)[number]
export type Draft = { post: Post; status: Status }
export type Changes = Record<string, Draft>

export const postKey = (index: number, lang: Language) => `${plan[index].id}-${lang}`
export function readDraft(changes: Changes, index: number, lang: Language): Draft {
	return changes[postKey(index, lang)] ?? { post: original(plan[index], lang), status: 'Draft' }
}

export function validLink(value: string) {
	try {
		const url = new URL(value)
		return url.protocol === 'https:' && !url.username && !url.password && !/\s/.test(value)
	} catch {
		return false
	}
}

export function validDraft(value: unknown): value is Draft {
	if (!value || typeof value !== 'object' || !('post' in value) || !('status' in value))
		return false
	const { post, status } = value as Draft
	return (
		statuses.includes(status) &&
		Boolean(post) &&
		themes.includes(post.theme) &&
		Object.hasOwn(illustrations, post.art) &&
		['title', 'body', 'action', 'place', 'caption', 'url'].every(
			(key) => typeof post[key as keyof Post] === 'string',
		)
	)
}

export function dateFor(start: string, index: number) {
	if (!start) return ''
	const date = new Date(`${start}T00:00:00Z`)
	if (Number.isNaN(date.getTime())) return ''
	date.setUTCDate(date.getUTCDate() + Math.floor(index / 3) * 7 + (index % 3) * 2)
	return date.toISOString().split('T')[0]
}

export function altText(post: Post, lang: Language) {
	const art =
		lang === 'es'
			? {
					football: 'Un balón en la cancha',
					meal: 'Un plato de comida',
					sprout: 'Una planta que brota',
					heart: 'Un corazón con un apretón de manos',
				}
			: {
					football: 'A football on a pitch',
					meal: 'A bowl of food',
					sprout: 'A sprouting plant',
					heart: 'A heart with a handshake',
				}
	return [
		`${art[post.art]}.`,
		`${post.place}.`,
		post.title.replaceAll('\n', ' '),
		post.body,
		`${post.action} · kindfi.org`,
	].join(' ')
}

// Quote newlines and commas. Treat leading spreadsheet operators as literal text.
function cell(value: string) {
	const safe = /^\s*[=+@-]/.test(value) ? `'${value}` : value
	return `"${safe.replaceAll('"', '""')}"`
}
export function calendarCsv(lang: Language, start = '', drafts: Changes = {}) {
	const rows = [
		[
			'Week',
			'Planned date',
			'Channel ideas',
			'Post',
			'Language',
			'Status',
			'Headline',
			'Body',
			'Action',
			'Location',
			'Illustration',
			'Theme',
			'Caption',
			'URL',
			'Alt text',
			'Before posting',
			'Published URL',
			'Visits',
			'Donations',
			'Introductions',
			'Notes',
		],
	]
	for (const [index, entry] of plan.entries()) {
		const { post: p, status } = readDraft(drafts, index, lang)
		rows.push([
			String(1 + Math.floor(index / 3)),
			dateFor(start, index),
			entry.channel,
			entry.id,
			lang,
			status,
			p.title,
			p.body,
			p.action,
			p.place,
			p.art,
			p.theme,
			p.caption,
			p.url,
			altText(p, lang),
			entry.check,
			'',
			'',
			'',
			'',
			'',
		])
	}
	return `\ufeff${rows.map((row) => row.map(cell).join(',')).join('\r\n')}`
}
