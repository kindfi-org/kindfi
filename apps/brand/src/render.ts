import { colors, type Format, type Profile, paths, profiles, schemes, sizes } from './brand'
import { type Language, type Post, tagline } from './content'

const { ink, plum, lime, paper } = colors

// Both the browser editor and batch export use the same drawing and text fitting.
export type Surface = { c: CanvasRenderingContext2D; path: (description: string) => Path2D }
function drawing({ c, path }: Surface) {
	const shape = (description: string, fill: string | null, stroke?: string, w = 5) => {
		const p = path(description)
		if (fill) {
			c.fillStyle = fill
			c.fill(p)
		}
		if (stroke) {
			c.lineWidth = w
			c.strokeStyle = stroke
			c.stroke(p)
		}
	}
	c.textBaseline = 'alphabetic'
	c.lineCap = 'round'
	c.lineJoin = 'round'
	function logo(x: number, y: number, scale: number, color: string, symbol = false) {
		c.save()
		c.translate(x, y)
		c.scale(scale, scale)
		shape(paths[0], null, color, 6.74497)
		if (!symbol) shape(paths[1], color)
		c.restore()
	}
	function font(size: number, serif: boolean, bold: boolean) {
		c.font = `${(bold ? '700 ' : '400 ') + size}px "${serif ? 'Instrument Serif' : 'DM Sans'}"`
	}
	function text(
		str: string,
		x: number,
		y: number,
		width: number,
		start: number,
		min: number,
		n: number,
		style: 'display' | 'regular' | 'bold',
		right = false,
	) {
		const serif = style === 'display'
		const gap = serif ? 0.96 : 1.16
		c.textAlign = right ? 'right' : 'left'
		for (let size = start; size >= min; size--) {
			font(size, serif, style === 'bold')
			const lines: string[] = []
			for (const block of str.trim().split(/\n+/)) {
				let line = ''
				for (const word of block.trim().split(/\s+/)) {
					const next = line ? `${line} ${word}` : word
					if (line && c.measureText(next).width > width) {
						lines.push(line)
						line = word
					} else line = next
				}
				if (line) lines.push(line)
			}
			if (lines.length > n || !lines.every((l) => c.measureText(l).width <= width)) continue
			for (const [i, line] of lines.entries()) {
				c.fillText(line, x, y + size * ((i - (lines.length - 1) / 2) * gap + 0.33))
			}
			return lines.length > 0
		}
		return false
	}
	return { text, logo, shape }
}

function illustration(surface: Surface, { theme, art }: Post, format: Format) {
	const { c } = surface
	const { shape } = drawing(surface)
	const [, fg, field, trim] = schemes[theme]
	const ball = paper
	c.save()
	// Compress only the field in square posts. Keep the focal illustration proportional.
	function focus(x: number) {
		if (format === 'square') {
			c.translate(x, 0)
			c.scale(0.575, 1)
			c.translate(-x, 0)
		}
	}
	function glint(x: number, y: number, r: number, color: string) {
		if (format === 'landscape' && (x < 270 || x > 805)) return
		c.save()
		c.translate(x, y)
		c.scale(r / 50, r / 50)
		shape('M0 -55 Q4 -5 47 0 Q4 5 0 55 Q-4 5 -47 0 Q-4 -5 0 -55Z', color)
		c.restore()
	}
	function football(x: number, y: number, r: number, rotation: number) {
		c.save()
		c.translate(x, y)
		c.rotate(rotation)
		c.scale(r / 165, r / 165)
		c.beginPath()
		c.arc(0, 0, 165, 0, Math.PI * 2)
		c.fillStyle = ball
		c.fill()
		c.save()
		c.clip()
		const pt = (radius: number, angle: number): [number, number] => [
			radius * Math.cos(angle),
			radius * Math.sin(angle),
		]
		function polygon(pts: [number, number][], fill: string, stroke = ink) {
			c.beginPath()
			for (const p of pts) c.lineTo(...p)
			c.closePath()
			c.fillStyle = fill
			c.fill()
			c.strokeStyle = stroke
			c.lineWidth = 5
			c.stroke()
		}
		const center: [number, number][] = []
		for (let i = 0; i < 5; i++) {
			const a = (i * 2 * Math.PI) / 5
			center.push(pt(60, a))
			c.lineWidth = 5
			c.strokeStyle = ink
			c.beginPath()
			c.moveTo(...pt(59, a))
			c.lineTo(...pt(119, a))
			c.stroke()
			polygon(
				[pt(115, a), pt(139, a - 0.35), pt(182, a - 0.3), pt(182, a + 0.3), pt(139, a + 0.35)],
				ink,
			)
			c.beginPath()
			c.moveTo(...pt(139, a + 0.35))
			c.lineTo(...pt(150, a + Math.PI / 5))
			c.lineTo(...pt(139, a + (2 * Math.PI) / 5 - 0.35))
			c.moveTo(...pt(150, a + Math.PI / 5))
			c.lineTo(...pt(168, a + Math.PI / 5))
			c.stroke()
		}
		polygon(center, ink)
		c.restore()
		c.beginPath()
		c.arc(0, 0, 165, 0, Math.PI * 2)
		c.lineWidth = 8
		c.strokeStyle = ink
		c.stroke()
		c.restore()
	}
	if (theme === 'lime' && art === 'football') {
		c.translate(1080, 0)
		c.scale(-1, 1)
	}
	const floorY = 936
	c.beginPath()
	c.rect(0, 465, 1080, floorY - 465)
	c.clip()
	if (art === 'heart') {
		shape('M-30 622 Q480 1030 1110 568 L1110 1070 L-30 1070Z', field)
		shape('M-30 758 Q540 1100 1110 683 L1110 1080 L-30 1080Z', trim)
		glint(185, 642, 54, fg)
		glint(280, 594, 24, fg)
		glint(913, 591, 52, fg)
		focus(540)
		c.save()
		c.translate(540, 694)
		c.scale(2.4, 2.4)
		c.translate(-86, -101)
		shape(
			'M135.939 116.385C146.558 105.154 157.32 91.6924 157.32 74.0769C157.32 62.8562 153.19 52.095 145.839 44.1607C138.487 36.2265 128.517 31.769 118.121 31.769C105.577 31.769 96.739 35.6152 86.0482 47.1537C75.3574 35.6152 66.5197 31.769 53.9759 31.769C43.5795 31.769 33.609 36.2265 26.2576 44.1607C18.9063 52.095 14.7764 62.8562 14.7764 74.0769C14.7764 91.7693 25.4671 105.231 36.1579 116.385L86.0482 170.231L135.939 116.385Z',
			paper,
		)
		shape(paths[0], null, ink, 5)
		c.restore()
	} else if (art === 'meal' || art === 'sprout') {
		shape('M-40 740 Q300 846 590 723 T1150 756 L1150 1100 H-40Z', field)
		shape('M-40 970 Q300 690 660 820 T1150 777 V1100 H-40Z', trim)
		glint(208, 626, 52, fg)
		glint(292, 556, 20, fg)
		glint(883, 647, 38, fg)
		focus(540)
		if (art === 'meal') {
			for (const x of [465, 540, 615]) {
				c.save()
				c.translate(x, 0)
				shape('M0 617 C45 570 -45 573 0 514', null, fg, 12)
				c.restore()
			}
			shape('M309 683 L435 754 M715 708 L817 543', null, fg, 21)
			shape(
				'M343 695 Q337 612 439 645 Q490 584 540 648 Q615 589 676 662 Q767 646 759 712Z',
				lime,
				ink,
				10,
			)
			shape('M464 817 H616 L636 880 H444Z', ink)
			shape('M316 692 H764 C739 922 341 922 316 692Z', paper, ink, 10)
			shape('M326 740 H754', null, ink, 10)
			for (let x = 405; x <= 675; x += 45) shape(`M${x} 770 l-10 26`, null, plum, 13)
		} else {
			shape('M539 857 Q486 697 578 622 M536 815 Q522 733 453 694', null, ink, 17)
			shape('M547 679 Q552 506 749 525 Q724 697 547 679Z', lime, ink, 9)
			shape('M504 749 Q333 786 330 600 Q492 607 504 749Z', paper, ink, 9)
			shape('M553 672 L671 584 M501 744 L391 660', null, ink, 9)
			shape('M315 926 Q516 731 767 926Z', ink)
		}
	} else if (theme !== 'ink') {
		shape('M-60 872 Q470 558 1240 682 L1240 1200 L-60 1200Z', field)
		shape('M-60 945 Q500 657 1280 760 L1280 1180 L-60 1180Z', trim)
		shape('M-80 1010 Q530 714 1260 838', null, ink, 6)
		shape('M238 966 Q173 854 367 818 Q615 776 777 1013 M419 774 L582 1120', null, ink, 6)
		shape('M808 992 L1045 856 L1214 872', null, ink, 6)
		glint(219, 640, 57, fg)
		glint(307, 578, 23, fg)
		glint(925, 563, 36, fg)
		shape('M398 678 Q480 633 543 633 M415 728 Q475 687 522 686', null, fg, 9)
		c.fillStyle = ink
		c.beginPath()
		c.ellipse(705, 864, 143, 19, -0.06, 0, 2 * Math.PI)
		c.fill()
		focus(716)
		football(716, 669, 160, theme === 'lilac' ? -0.45 : 0.8)
	} else {
		shape('M-50 651 Q507 768 1150 572 L1150 1080 L-50 1080Z', field)
		shape('M-50 765 Q507 868 1150 682 L1150 1080 L-50 1080Z', trim)
		shape('M-20 864 Q650 988 1160 757 M345 795 L135 990', null, paper, 6)
		glint(162, 576, 41, fg)
		glint(861, 554, 31, lime)
		glint(915, 507, 14, lime)
		c.fillStyle = ink
		c.beginPath()
		c.ellipse(445, 881, 178, 23, 0, 0, 2 * Math.PI)
		c.fill()
		focus(446)
		football(446, 679, 179, -0.73)
		shape('M722 800 Q775 705 861 658 M807 811 Q859 743 918 717', null, ink, 10)
	}
	c.restore()
}
export function renderPost(surface: Surface, post: Post, format: Format) {
	const { c } = surface
	const { text, shape, logo } = drawing(surface)
	const { theme, title, body, action, place } = post
	const [back, fg] = schemes[theme]
	c.save()
	c.fillStyle = back
	c.fillRect(0, 0, sizes[format][0], sizes[format][1])
	c.fillStyle = fg
	let checks: boolean[]
	if (format === 'landscape') {
		logo(43, 25, 0.27, fg)
		checks = [
			text(place, 1150, 54, 747, 26, 20, 1, 'bold', true),
			text(title, 45, 221, 625, 92, 46, 2, 'display'),
			text(body, 48, 393, 600, 32, 24, 3, 'regular'),
			text(action, 48, 559, 640, 32, 22, 1, 'bold'),
			text('kindfi.org', 1150, 559, 240, 30, 24, 1, 'bold', true),
		]
		shape('M48 506H1152', null, fg, 2)
		c.save()
		c.beginPath()
		c.rect(689, 94, 511, 387)
		c.clip()
		c.translate(
			post.art === 'football' ? (theme === 'lime' ? 679 : theme === 'ink' ? 593 : 388) : 505,
			-285,
		)
		c.scale(0.82, 0.82)
		illustration(surface, post, format)
		c.restore()
	} else {
		const square = format === 'square',
			story = format === 'story'
		if (story) c.translate(0, 220)
		logo(69, 42, 0.356, fg)
		const delta = story ? 100 : square ? -270 : 0
		checks = [
			text(place, 1006, 83, 605, 31, 22, 1, 'bold', true),
			text(title, 72, square ? 262 : 331, 930, square ? 110 : 140, 66, 2, 'display'),
			text(body, 74, 1068 + delta, 928, 47, 34, 3, 'regular'),
			text(action, 74, 1267 + delta, 650, 38, 24, 1, 'bold'),
			text('kindfi.org', 1006, 1267 + delta, 270, 35, 30, 1, 'bold', true),
		]
		shape(`M75 ${1200 + delta} H1005`, null, fg, 2.5)
		c.save()
		if (square) {
			c.translate(0, 126)
			c.scale(1, 0.575)
		}
		if (story) c.translate(0, 86)
		illustration(surface, post, format)
		c.restore()
	}
	c.restore()
	return checks.every(Boolean)
}

export function renderProfile(
	surface: Surface,
	format: Profile,
	lang: Language,
	avatarColor: keyof typeof colors = 'ink',
) {
	const { c } = surface
	const { text, logo, shape } = drawing(surface)
	const [w, h] = profiles[format]
	c.save()
	c.fillStyle = format === 'avatar' ? colors[avatarColor] : ink
	c.fillRect(0, 0, w, h)
	if (format === 'avatar') {
		logo(202, 142, 3.94, avatarColor === 'ink' || avatarColor === 'plum' ? paper : ink, true)
	} else {
		const left = format === 'cover' ? 465 : 395
		shape('M0 0 H315 Q155 186 0 157Z', colors.lilac)
		shape(`M${w} 45 q-230 65 -351 ${h - 45} H${w}Z`, plum)
		shape(`M${w} 175 q-103 56 -183 ${h - 175} H${w}Z`, lime)
		logo(left - 4, h * 0.152, 0.366, paper)
		c.fillStyle = paper
		text(tagline[lang], left, h * 0.54, w - left - 304, 80, 42, 1, 'display')
		text('kindfi.org', left + 2, h * 0.78, 250, 31, 22, 1, 'bold')
	}
	c.restore()
}
