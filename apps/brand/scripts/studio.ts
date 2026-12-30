import { resolve } from 'node:path'
import { colors } from '../src/brand'
import { logo } from '../src/logos'
import { families, fonts, repo, root } from './native'

function htmlEscape(value: string) {
	return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}
export async function studio() {
	const build = await Bun.build({
		entrypoints: [resolve(root, 'src/studio.ts')],
		target: 'browser',
		format: 'iife',
		minify: true,
	})
	if (!build.success) throw new AggregateError(build.logs, 'Could not bundle the brand studio')
	const js = await build.outputs[0].text()
	const css = await Bun.file(resolve(root, 'src/studio.css')).text()
	const tokens = Object.entries(colors)
		.map(([k, v]) => `--${k}:${v}`)
		.join(';')
	let faces = ''
	let notices = ''
	for (const [file, name] of Object.entries(families)) {
		const buffer = await Bun.file(resolve(fonts, `${file}.woff2`)).arrayBuffer()
		const src = `data:font/woff2;base64,${Buffer.from(buffer).toString('base64')}`
		faces +=
			'@font-face{font-family:"' +
			name +
			'";src:url(' +
			src +
			') format("woff2");font-weight:' +
			(file === 'dm-sans' ? '400 700' : '400') +
			'}'
		notices += `${await Bun.file(resolve(fonts, `${file}-OFL.txt`)).text()}\n`
	}
	for (const file of ['NOTICE', 'LICENSE'])
		notices += `${await Bun.file(resolve(repo, file)).text()}\n`
	return (await Bun.file(resolve(root, 'src/index.html')).text())
		.replace('<!-- styles -->', () => `<style>${faces}:root{${tokens}}${css}</style>`)
		.replace('<!-- script -->', () => `<script>${js.replaceAll('</script', '<\\/script')}</script>`)
		.replace('<!-- logo -->', () => logo('horizontal', 'ink').svg)
		.replace('<!-- licenses -->', () => htmlEscape(notices))
}
