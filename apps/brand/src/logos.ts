import { colors, gradient, paths } from './brand'

export const layouts = ['horizontal', 'stacked', 'symbol', 'wordmark'] as const
export type Layout = (typeof layouts)[number]
export const tones = [
	'ink',
	'white',
	'plum',
	'paper',
	'black',
	'lilac',
	'gradient',
	'lime',
] as const
export type Tone = (typeof tones)[number]

const inks = { ...colors, black: '#000000', white: '#FFFFFF' }
const geometry = {
	horizontal: [724, 202, 4],
	stacked: [550, 460, 4],
	symbol: [202, 202, 8],
	wordmark: [550, 202, 4],
}
const painted = gradient.match(/<path [^>]+\/>/g)
const defs = gradient.match(/<defs>[\s\S]*?<\/defs>/)?.[0]
if (!painted || painted.length !== 6 || !defs) throw new Error('Check the KindFi gradient master')
const coloredHeart = painted.slice(0, 5).join('')
const coloredName = painted[5]

export function logo(layout: Layout, tone: Tone) {
	const [width, height, scale] = geometry[layout]
	const color = tone === 'gradient' ? null : inks[tone]
	const heart = color
		? `<path d="${paths[0]}" stroke="${color}" stroke-width="6.74497" stroke-linecap="round" stroke-linejoin="round"/>`
		: coloredHeart
	const name = color ? `<path d="${paths[1]}" fill="${color}"/>` : coloredName
	// The center of the heart is (86,101), the center of the lettering is (456.5,96.6).
	const content = {
		horizontal: heart + name,
		symbol: `<g transform="translate(15 0)">${heart}</g>`,
		wordmark: `<g transform="translate(-181.5 0)">${name}</g>`,
		stacked: `<g transform="translate(150 0) scale(1.45)">${heart}</g><g transform="translate(-181.5 254)">${name}</g>`,
	}
	const svg =
		layout === 'horizontal' && tone === 'gradient'
			? gradient
			: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none"><title>KindFi</title>${content[layout]}${color ? '' : defs}</svg>`
	return {
		svg,
		filename: `kindfi-${layout}-${tone}`,
		background: ['white', 'paper', 'lilac', 'lime'].includes(tone) ? colors.ink : colors.paper,
		width: width * scale,
		height: height * scale,
	}
}
