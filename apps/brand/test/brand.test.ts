import { expect, test } from 'bun:test'
import { resolve } from 'node:path'
import { canvasFor, poster, profile, repo } from '../scripts/native'
import { studio } from '../scripts/studio'
import { colors, formats, type Profile, paths, profiles, sizes } from '../src/brand'
import { languages, original, plan } from '../src/content'
import { altText, calendarCsv, dateFor, readDraft, validDraft, validLink } from '../src/planner'
import { renderPost } from '../src/render'
import { series } from '../src/series'

test('brand art matches the public site’s logo and palette', async () => {
	const css = (await Bun.file(resolve(repo, 'apps/web/app/css/field.css')).text()).toLowerCase()
	const logo = await Bun.file(resolve(repo, 'apps/web/components/base/logo-org.tsx')).text()
	for (const [name, color] of Object.entries(colors))
		expect(css).toContain(`--field-${name}: ${color.toLowerCase()}`)
	for (const d of paths) expect(logo).toContain(d)
})
test('calendar has four complete weeks with unique IDs, bilingual copy and direct links', () => {
	expect(plan).toHaveLength(12)
	expect(new Set(plan.map((p) => p.id)).size).toBe(plan.length)
	for (const entry of plan) {
		for (const lang of languages) {
			const p = original(entry, lang)
			expect(validDraft({ post: p, status: 'Draft' })).toBe(true)
			expect(validLink(p.url)).toBe(true)
			expect(new URL(p.url).origin).toBe('https://www.kindfi.org')
			expect(altText(p, lang)).toContain(p.action)
			expect(p.caption.trim().length).toBeGreaterThan(0)
			expect(entry.check.length).toBeGreaterThan(0)
		}
	}
})
test('all seeded images and profiles render at their declared size', () => {
	for (const lang of languages) {
		for (const entry of plan) {
			for (const format of formats) {
				const image = poster(original(entry, lang), format)
				expect([image.width, image.height]).toEqual(sizes[format])
			}
		}
		for (const type of Object.keys(profiles) as Profile[]) {
			const canvas = profile(lang, type)
			expect([canvas.width, canvas.height]).toEqual(profiles[type])
		}
		for (const partner of [true, false]) {
			const frames = series(lang, partner)
			expect(frames).toHaveLength(4)
			for (const frame of frames) poster(frame, partner ? 'landscape' : 'square')
		}
	}
})
test('scaled weekly thumbnails fill the entire canvas', () => {
	const { surface: s } = canvasFor(432, 540)
	s.c.scale(0.4, 0.4)
	expect(renderPost(s, original(plan[1], 'es'), 'feed')).toBe(true)
	expect(Array.from(s.c.getImageData(430, 538, 1, 1).data)).toEqual([38, 25, 43, 255])
})
test('text validation catches empty fields and oversized headlines', () => {
	const p = original(plan[0], 'en')
	expect(() => poster({ ...p, action: '' }, 'feed')).toThrow()
	expect(() => poster({ ...p, title: 'Supercalifragilistic'.repeat(9) }, 'square')).toThrow()
	expect(() => poster({ ...p, body: 'one\ntwo\nthree\nfour' }, 'landscape')).toThrow()
})
test('draft validation, date rollover and safe handoff', () => {
	const post = { ...original(plan[0], 'es'), caption: '=SUM(1,2) "hi"' }
	const changes = { 'purral-meals-es': { post, status: 'Reviewed' as const } }
	expect(validDraft({ post: { ...post, theme: 'unknown' }, status: 'Draft' })).toBe(false)
	expect(validDraft(null)).toBe(false)
	expect(readDraft(changes, 0, 'en').status).toBe('Draft')
	expect(readDraft(changes, 0, 'es').status).toBe('Reviewed')
	expect(validLink('http://kindfi.org')).toBe(false)
	expect(validLink('https://fake@example.com')).toBe(false)
	expect(dateFor('2026-12-30', 1)).toBe('2027-01-01')
	expect(dateFor('2026-12-30', 3)).toBe('2027-01-06')
	expect(dateFor('', 0)).toBe('')
	const csv = calendarCsv('es', '2026-12-30', changes)
	expect(csv).toContain('\'=SUM(1,2) ""hi""')
	expect(csv).toContain('Reviewed')
	expect(csv).toContain('2027-01-24')
})
test('the standalone editor includes fonts, controls and notices without remote resources', async () => {
	const html = await studio()
	expect(html).toContain('data:font/woff2;base64')
	expect(html).toContain('SIL OPEN FONT LICENSE')
	expect(html).toContain('KindFi Organization')
	expect(html).toContain('Download PNG')
	expect(html).not.toContain('<!-- script -->')
	expect(html).not.toMatch(/<(script|link|img) [^>]*(?:src|href)="https?:/)
})
