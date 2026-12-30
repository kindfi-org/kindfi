import { resolve } from 'node:path'
import { loadImage } from '@napi-rs/canvas'
import { colors, paths } from '../src/brand'
import { languages } from '../src/content'
import { layouts, logo, tones } from '../src/logos'
import { canvasFor, families, fonts, profile, repo, root } from './native'

const master = 'logos/horizontal/kindfi-horizontal-gradient.svg'
const dir = resolve(root, 'assets')

// Rasterize the vectors at the final resolution so fine strokes stay sharp.
export async function raster(svg: string, w: number, h: number) {
	const data = svg.replace(/width="\d+"/, `width="${w}"`).replace(/height="\d+"/, `height="${h}"`)
	const image = await loadImage(Buffer.from(data))
	const { canvas } = canvasFor(w, h)
	canvas.getContext('2d').drawImage(image, 0, 0, w, h)
	return canvas
}

// ICO stores a directory followed by its PNGs, one for each browser icon size.
function favicon(images: Map<number, Buffer>) {
	const header = Buffer.alloc(6 + images.size * 16)
	header.writeUInt16LE(1, 2)
	header.writeUInt16LE(images.size, 4)
	let offset = header.length
	let cursor = 6
	for (const [size, bytes] of images) {
		header[cursor] = header[cursor + 1] = size
		header.writeUInt16LE(1, cursor + 4)
		header.writeUInt16LE(32, cursor + 6)
		header.writeUInt32LE(bytes.length, cursor + 8)
		header.writeUInt32LE(offset, cursor + 12)
		cursor += 16
		offset += bytes.length
	}
	return Buffer.concat([header, ...images.values()])
}

export async function identityAssets() {
	const files = new Map<string, string | Uint8Array>()
	for (const name of ['LICENSE', 'NOTICE'])
		files.set(name, await Bun.file(resolve(repo, name)).text())
	files.set('README.md', await Bun.file(resolve(dir, 'README.md')).text())
	files.set('palette.json', `${JSON.stringify(colors, null, '\t')}\n`)
	for (const family of Object.keys(families)) {
		for (const ext of ['.woff2', '-OFL.txt']) {
			const file = family + ext
			files.set(`fonts/${file}`, await Bun.file(resolve(fonts, file)).bytes())
		}
	}

	const { canvas: sheet } = canvasFor(1520, 1578)
	const c = sheet.getContext('2d')
	c.fillStyle = colors.paper
	c.fillRect(0, 0, sheet.width, sheet.height)
	c.fillStyle = colors.ink
	c.font = '76px "Instrument Serif"'
	c.fillText('KindFi logos', 56, 101)
	c.textAlign = 'right'
	c.font = '24px "DM Sans"'
	c.fillText('Transparent SVG and PNG', 1464, 96)
	const columns = [428, 777, 1024, 1299]
	c.textAlign = 'center'
	for (const [i, layout] of layouts.entries()) {
		c.font = '700 24px "DM Sans"'
		c.fillText(layout[0].toUpperCase() + layout.slice(1), columns[i], 184)
	}
	for (const [j, tone] of tones.entries()) {
		const y = 212 + j * 160
		const { background } = logo('horizontal', tone)
		c.fillStyle = background === colors.paper ? '#FFFFFF' : colors.ink
		c.fillRect(54, y, 1412, 151)
		c.textAlign = 'left'
		c.fillStyle = background === colors.paper ? colors.ink : colors.paper
		c.font = '700 25px "DM Sans"'
		c.fillText(tone[0].toUpperCase() + tone.slice(1), 88, y + 84)
		for (const [i, layout] of layouts.entries()) {
			const { svg, filename, width, height } = logo(layout, tone)
			const base = `logos/${layout}/${filename}`
			const artwork = await raster(svg, width, height)
			files.set(`${base}.svg`, svg)
			files.set(`${base}.png`, artwork.toBuffer('image/png'))
			const w = [310, 142, 136, 246][i]
			const h = Math.round((w * height) / width)
			c.drawImage(await raster(svg, w, h), columns[i] - w / 2, y + Math.round((151 - h) / 2))
		}
	}
	c.fillStyle = colors.plum
	c.font = '22px "DM Sans"'
	c.fillText(
		'Use the horizontal Ink logo on light backgrounds and White on dark backgrounds.',
		56,
		1537,
	)
	files.set('logo-guide.png', sheet.toBuffer('image/png'))

	for (const color of Object.keys(colors) as (keyof typeof colors)[]) {
		files.set(
			`social/kindfi-avatar-${color}.png`,
			profile('en', 'avatar', color).toBuffer('image/png'),
		)
	}
	for (const lang of languages) {
		for (const type of ['banner', 'cover'] as const) {
			const network = type === 'banner' ? 'x-banner' : 'linkedin-cover'
			files.set(`social/kindfi-${network}-${lang}.png`, profile(lang, type).toBuffer('image/png'))
		}
	}

	// An opaque square with a slightly heavier outline stays legible in a browser tab.
	const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="202" height="202" viewBox="0 0 202 202"><title>KindFi</title><rect width="202" height="202" fill="${colors.ink}"/><path transform="translate(15 0)" d="${paths[0]}" fill="none" stroke="${colors.paper}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/></svg>`
	files.set('icons/favicon.svg', icon)
	const small = new Map<number, Buffer>()
	for (const size of [16, 32, 48, 180, 192, 512]) {
		const name =
			size === 180 ? 'apple-touch-icon' : size <= 48 ? `favicon-${size}` : `kindfi-icon-${size}`
		const png = (await raster(icon, size, size)).toBuffer('image/png')
		files.set(`icons/${name}.png`, png)
		if (size <= 48) small.set(size, png)
	}
	files.set('icons/favicon.ico', favicon(small))
	return files
}

if (import.meta.main) {
	const assets = await identityAssets()
	for (const [file, data] of assets) {
		if (file !== master && file !== 'README.md') await Bun.write(resolve(dir, file), data)
	}
	console.log(`${assets.size} KindFi identity files ready in ${dir}`)
}
