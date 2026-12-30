import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { formats } from '../src/brand'
import { bio, languages, original, plan } from '../src/content'
import { altText, calendarCsv, postKey } from '../src/planner'
import { series } from '../src/series'
import { identityAssets } from './assets'
import { brandBoard } from './board'
import { canvasFor, poster, root } from './native'
import { studio } from './studio'

const out = resolve(root, 'dist')
const files: string[] = []
async function output(path: string, data: string | Uint8Array) {
	await Bun.write(resolve(out, path), data)
	files.push(path)
}
await mkdir(out, { recursive: true })
await output('index.html', await studio())
const assets = await identityAssets()
for (const [file, data] of assets) await output(`identity/${file}`, data)
const assetFiles = Array.from(assets.keys(), (name) => `identity/${name}`)
await output('identity/brand-board.png', (await brandBoard()).toBuffer('image/png'))
function assetFile(name: string) {
	const data = assets.get(name)
	if (!data) throw new Error(`Missing identity file ${name}`)
	return data
}
for (const name of ['LICENSE', 'NOTICE']) await output(name, assetFile(name))
for (const path of ['START', 'foundation', 'identity', 'impact-report', 'publishing', 'sponsor']) {
	const source = `templates/${path}.md`
	await output(path === 'START' ? 'START.md' : source, await Bun.file(resolve(root, source)).text())
}
// Keep the existing studio download paths available in older handoff guides.
for (const [alias, path] of Object.entries({
	wordmark: 'horizontal/kindfi-horizontal-ink',
	white: 'horizontal/kindfi-horizontal-white',
	mark: 'symbol/kindfi-symbol-ink',
})) {
	for (const ext of ['png', 'svg'])
		await output(`identity/${alias}.${ext}`, assetFile(`logos/${path}.${ext}`))
}
await output('identity/avatar.png', assetFile('social/kindfi-avatar-ink.png'))
for (const lang of languages) {
	const { canvas: preview } = canvasFor(1140, Math.ceil(plan.length / 3) * 470 + 24)
	const board = preview.getContext('2d')
	board.fillStyle = '#FCFBF7'
	board.fillRect(0, 0, preview.width, preview.height)
	const captions: string[] = []
	await output(`${lang}/calendar.csv`, calendarCsv(lang))
	await output(`${lang}/profile.txt`, bio[lang])
	for (const type of ['banner', 'cover'] as const) {
		const network = type === 'banner' ? 'x-banner' : 'linkedin-cover'
		await output(`${lang}/${type}.png`, assetFile(`social/kindfi-${network}-${lang}.png`))
	}
	for (const [index, entry] of plan.entries()) {
		const post = original(entry, lang)
		const slug = `${String(index + 1).padStart(2, '0')}-${postKey(index, lang)}`
		captions.push(
			[
				slug,
				entry.channel,
				`Review · ${entry.check}`,
				'',
				post.caption,
				post.url,
				'',
				`Alt · ${altText(post, lang)}`,
			].join('\n'),
		)
		for (const format of formats) {
			const canvas = poster(post, format)
			await output(`${lang}/posts/${slug}/${format}.png`, canvas.toBuffer('image/png'))
			if (format === 'feed')
				board.drawImage(canvas, 24 + 372 * (index % 3), 24 + 470 * Math.floor(index / 3), 348, 435)
		}
	}
	await output(`${lang}/overview.png`, preview.toBuffer('image/png'))
	await output(`${lang}/captions.txt`, captions.join('\n\n•••\n\n'))
	for (const partner of [true, false]) {
		const name = partner ? 'sponsor-pitch' : 'carousel'
		const items = series(lang, partner)
		for (const [i, frame] of items.entries()) {
			await output(
				`${lang}/${name}/${i + 1}.png`,
				poster(frame, partner ? 'landscape' : 'square').toBuffer('image/png'),
			)
		}
		await output(
			`${lang}/${name}/descriptions.txt`,
			`${items.map((frame, i) => `${String(i + 1)}. ${altText(frame, lang)}`).join('\n\n')}\n\n${items[0].url}`,
		)
	}
}
// Only archive this build's files. Older campaigns and local notes may also live in dist.
const zip = Bun.which('zip')
if (zip) {
	for (const [name, entries] of Object.entries({
		'KindFi-Assets': assetFiles,
		'KindFi-Brand-Kit': files,
	})) {
		const archive = Bun.spawnSync([zip, '-q', '-', ...entries], { cwd: out, stdout: 'pipe' })
		if (!archive.success) throw new Error(archive.stderr.toString() || `Failed to package ${name}`)
		await Bun.write(resolve(out, `${name}.zip`), archive.stdout)
	}
} else {
	console.warn('Skipped archive creation. Install zip to include a shareable ZIP with the build.')
}
console.log(`Brand kit built in ${out}`)
