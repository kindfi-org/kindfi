import { resolve } from 'node:path'
import { createCanvas, GlobalFonts, Path2D as NativePath } from '@napi-rs/canvas'
import { type colors, type Format, type Profile, profiles, sizes } from '../src/brand'
import type { Language, Post } from '../src/content'
import { renderPost, renderProfile, type Surface } from '../src/render'

export const root = resolve(import.meta.dir, '..')
export const repo = resolve(root, '../..')
// Read the same licensed font assets as the website without importing the web application.
export const fonts = resolve(repo, 'apps/web/public/fonts')
export const families = { 'dm-sans': 'DM Sans', 'instrument-serif': 'Instrument Serif' }
for (const [file, name] of Object.entries(families)) {
	if (!GlobalFonts.registerFromPath(resolve(fonts, `${file}.woff2`), name))
		throw new Error(`Cannot load ${name}`)
}

export function canvasFor(width: number, height: number) {
	const canvas = createCanvas(width, height)
	// The native API matches the paths and drawing operations used in the browser.
	const surface: Surface = {
		c: canvas.getContext('2d') as unknown as CanvasRenderingContext2D,
		path: (d) => new NativePath(d) as unknown as Path2D,
	}
	return { surface, canvas }
}
export function poster(post: Post, format: Format) {
	const [w, h] = sizes[format]
	const { surface, canvas } = canvasFor(w, h)
	if (!renderPost(surface, post, format))
		throw new Error(`Check text length for ${post.title} (${format})`)
	return canvas
}
export function profile(lang: Language, format: Profile, avatarColor?: keyof typeof colors) {
	const [w, h] = profiles[format]
	const { surface, canvas } = canvasFor(w, h)
	renderProfile(surface, format, lang, avatarColor)
	return canvas
}
