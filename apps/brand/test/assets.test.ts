import { expect, test } from 'bun:test'
import { resolve } from 'node:path'
import { loadImage } from '@napi-rs/canvas'
import { canvasFor, repo, root } from '../scripts/native'
import { colors, gradient } from '../src/brand'
import { layouts, logo, tones } from '../src/logos'

const asset = (file: string) => Bun.file(resolve(root, 'assets', file))

test('the original logo and brand colors match the public sources', async () => {
	expect(gradient).toBe(await Bun.file(resolve(repo, 'apps/web/public/icons/logo-org.svg')).text())
	expect(await asset('palette.json').json()).toEqual(colors)
})

test('all 32 logo variants have matching vectors and transparent PNGs', async () => {
	const names = new Set<string>()
	for (const layout of layouts) {
		for (const tone of tones) {
			const { filename, svg, width, height } = logo(layout, tone)
			names.add(filename)
			const path = `logos/${layout}/${filename}`
			expect(await asset(`${path}.svg`).text()).toBe(svg)
			const img = await loadImage(await asset(`${path}.png`).bytes())
			expect([img.width, img.height]).toEqual([width, height])
			const { canvas } = canvasFor(180, 90)
			const c = canvas.getContext('2d')
			c.drawImage(img, 0, 0, 180, 90)
			const alpha = c.getImageData(0, 0, 180, 90).data.filter((_, i) => i % 4 === 3)
			expect(alpha.some((a) => a === 255)).toBe(true)
			expect(
				alpha.every(
					(a, i) =>
						(i >= 180 && i < alpha.length - 180 && i % 180 !== 0 && i % 180 !== 179) || a === 0,
				),
			).toBe(true)
		}
	}
	expect(names.size).toBe(32)
})

test('favicon embeds all three small PNGs and the profile images are available', async () => {
	const ico = Buffer.from(await asset('icons/favicon.ico').bytes())
	expect(ico.readUInt16LE(4)).toBe(3)
	for (const [i, size] of [16, 32, 48].entries()) {
		const at = 6 + 16 * i
		const length = ico.readUInt32LE(at + 8)
		const start = ico.readUInt32LE(at + 12)
		expect(
			ico.subarray(start, start + length).equals(await asset(`icons/favicon-${size}.png`).bytes()),
		).toBe(true)
	}
	for (const color of Object.keys(colors)) {
		const avatar = await loadImage(await asset(`social/kindfi-avatar-${color}.png`).bytes())
		expect([avatar.width, avatar.height]).toEqual([1080, 1080])
	}
})
