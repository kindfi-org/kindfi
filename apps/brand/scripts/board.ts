import { loadImage } from '@napi-rs/canvas'
import { colors } from '../src/brand'
import { original, plan, tagline } from '../src/content'
import { logo } from '../src/logos'
import { canvasFor, poster } from './native'

// A one-page reference built from the same colors, fonts and artwork as the studio.
export async function brandBoard() {
	const { canvas } = canvasFor(1500, 850)
	const c = canvas.getContext('2d')
	c.fillStyle = colors.paper
	c.fillRect(0, 0, canvas.width, canvas.height)
	const image = await loadImage(Buffer.from(logo('horizontal', 'ink').svg))
	c.drawImage(image, 54, 44, 258, 72)
	c.fillStyle = colors.ink
	c.font = '100px "Instrument Serif"'
	const [first, second] = tagline.en.split('. ')
	c.fillText(`${first}.`, 60, 240)
	c.fillText(second, 60, 334)
	c.font = '29px "DM Sans"'
	c.fillText(tagline.es, 62, 400)
	for (const [i, [name, color]] of Object.entries(colors).entries()) {
		const x = 62 + i * 125
		c.fillStyle = color
		c.fillRect(x, 479, 112, 84)
		if (color === colors.paper) {
			c.strokeStyle = colors.plum
			c.strokeRect(x + 0.5, 479.5, 111, 83)
		}
		c.fillStyle = colors.ink
		c.font = '700 22px "DM Sans"'
		c.fillText(name[0].toUpperCase() + name.slice(1), x, 600)
		c.font = '18px "DM Sans"'
		c.fillText(color, x, 629)
	}
	c.fillStyle = colors.plum
	c.fillRect(62, 680, 612, 1)
	c.font = '18px "DM Sans"'
	c.fillText('HEADLINES', 62, 727)
	c.fillText('BODY & ACTIONS', 416, 727)
	c.fillStyle = colors.ink
	c.font = '49px "Instrument Serif"'
	c.fillText('Instrument Serif', 62, 786)
	c.font = '700 38px "DM Sans"'
	c.fillText('DM Sans', 416, 786)
	c.drawImage(poster(original(plan[0], 'es'), 'landscape'), 734, 50, 720, 378)
	c.drawImage(poster(original(plan[1], 'en'), 'square'), 734, 452, 348, 348)
	c.drawImage(poster(original(plan[11], 'es'), 'square'), 1106, 452, 348, 348)
	return canvas
}
