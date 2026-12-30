import originalLogo from '../assets/logos/horizontal/kindfi-horizontal-gradient.svg' with {
	type: 'text',
}

export const gradient = originalLogo
export const colors = {
	ink: '#26192B',
	plum: '#674775',
	paper: '#F9F5EB',
	lilac: '#E8E0FA',
	lime: '#DCEB9E',
}
const { ink, plum, paper, lilac, lime } = colors
export const schemes = {
	lilac: [lilac, ink, plum, lime],
	ink: [ink, paper, lime, plum],
	lime: [lime, ink, plum, lilac],
	paper: [paper, ink, lilac, plum],
}
// The original SVG has four interior fills followed by the outline and lettering.
export const paths = Array.from(gradient.matchAll(/<path d="([^"]+)"/g), (match) => match[1]).slice(
	4,
)
if (paths.length !== 2) throw new Error('Expected the KindFi symbol and wordmark paths')
export const sizes = {
	feed: [1080, 1350],
	story: [1080, 1920],
	square: [1080, 1080],
	landscape: [1200, 630],
}
export type Format = keyof typeof sizes
export const profiles = { avatar: [1080, 1080], banner: [1500, 500], cover: [1584, 396] }
export type Profile = keyof typeof profiles
export const formats = Object.keys(sizes) as Format[]
export const illustrations = {
	football: 'Football',
	meal: 'Meal',
	heart: 'KindFi heart',
	sprout: 'Sprout',
}
export const themes = Object.keys(schemes) as Array<keyof typeof schemes>
