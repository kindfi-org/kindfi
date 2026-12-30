import {
	colors,
	type Format,
	formats,
	illustrations,
	type Profile,
	profiles,
	sizes,
	themes,
} from './brand'
import { type Art, bio, type Language, languages, type Post, plan, tagline } from './content'
import { layouts, logo, tones } from './logos'
import {
	altText,
	type Changes,
	calendarCsv,
	type Draft,
	dateFor,
	postKey,
	readDraft,
	statuses,
	validDraft,
	validLink,
} from './planner'
import { renderPost, renderProfile, type Surface } from './render'

function get<T extends HTMLElement = HTMLElement>(id: string) {
	const node = document.getElementById(id)
	if (!node) throw new Error(`Missing element ${id}`)
	return node as T
}
function button(label: string, action: () => void, className = '') {
	const el = document.createElement('button')
	el.type = 'button'
	el.textContent = label
	el.onclick = action
	el.className = className
	return el
}
function surface(canvas: HTMLCanvasElement, [width, height]: number[]): Surface {
	canvas.width = width
	canvas.height = height
	const c = canvas.getContext('2d')
	if (!c) throw new Error('A canvas-enabled browser is required')
	return { c, path: (d) => new Path2D(d) }
}
function download(file: Blob, name: string) {
	const a = document.createElement('a')
	a.href = URL.createObjectURL(file)
	a.download = name
	a.click()
	setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
function png(canvas: HTMLCanvasElement, name: string) {
	canvas.toBlob((image) =>
		image ? download(image, `${name}.png`) : notify('PNG export failed. Please try again.'),
	)
}
let timer = 0
function notify(message: string) {
	get('toast').textContent = message
	clearTimeout(timer)
	timer = window.setTimeout(() => {
		get('toast').textContent = ''
	}, 2400)
}
async function copy(text: string) {
	try {
		await navigator.clipboard.writeText(text)
		notify('Copied to clipboard')
	} catch {
		const selection = get<HTMLTextAreaElement>('selection')
		selection.value = text
		get<HTMLDialogElement>('manual').showModal()
		selection.select()
	}
}

const prefix = 'kindfi:brand:v1:'
let persistent = true
function storage(key: string, value?: string) {
	try {
		if (value === undefined) return localStorage.getItem(prefix + key)
		if (value === '') localStorage.removeItem(prefix + key)
		else localStorage.setItem(prefix + key, value)
	} catch {
		persistent = false
		get('storage').textContent = 'Browser storage unavailable. Export before closing this page.'
	}
}
const drafts: Changes = {}
for (const i of plan.keys()) {
	for (const lang of languages) {
		const key = postKey(i, lang)
		try {
			const item: unknown = JSON.parse(storage(key) ?? 'null')
			if (validDraft(item)) drafts[key] = item
		} catch {
			/* Use the source draft if a stored value cannot be read. */
		}
	}
}
let lang: Language = storage('lang') === 'en' ? 'en' : 'es'
const initial = Number(storage('entry'))
let index = Number.isInteger(initial) && plan[initial] ? initial : 0
let format: Format = 'feed'
let current = readDraft(drafts, index, lang)
const canvas = get<HTMLCanvasElement>('post')
const fields = {
	title: get<HTMLTextAreaElement>('headline'),
	body: get<HTMLTextAreaElement>('description'),
	action: get<HTMLInputElement>('action'),
	place: get<HTMLInputElement>('place'),
	caption: get<HTMLTextAreaElement>('copy'),
	url: get<HTMLInputElement>('link'),
}
const entry = get<HTMLSelectElement>('entry')
const start = get<HTMLInputElement>('start')
start.value = storage('start') ?? ''
const save = get<HTMLButtonElement>('save')
const copyButton = get<HTMLButtonElement>('copy-post')
const artButtons = new Map<Art, HTMLButtonElement>()
const themeButtons = new Map<Post['theme'], HTMLButtonElement>()

function persist(i: number, draft: Draft) {
	const key = postKey(i, lang)
	drafts[key] = draft
	storage(key, JSON.stringify(draft))
}
function update(post: Post) {
	current = { post, status: 'Draft' }
	persist(index, current)
	preview()
}
function preview() {
	const p = current.post
	const ok = renderPost(surface(canvas, sizes[format]), p, format)
	const alt = altText(p, lang)
	canvas.lang = lang
	canvas.setAttribute('aria-label', alt)
	get('alt').textContent = alt
	get('alt').lang = lang
	get('pixels').textContent = `${sizes[format].join(' × ')} px`
	const canCopy = Boolean(p.caption.trim()) && validLink(p.url)
	save.disabled = !ok
	copyButton.disabled = !canCopy
	const warning = get('warning')
	warning.hidden = ok && canCopy
	warning.textContent = ok
		? 'Add a caption and a valid HTTPS link.'
		: 'Fill in the graphic and shorten long lines to fit this format.'
	get('saved').textContent = persistent
		? drafts[postKey(index, lang)]
			? 'Saved locally'
			: 'Original'
		: 'Session only'
	for (const [theme, el] of themeButtons) el.setAttribute('aria-pressed', String(p.theme === theme))
	for (const [art, el] of artButtons) el.setAttribute('aria-pressed', String(p.art === art))
}
function edit(i: number) {
	index = i
	storage('entry', String(index))
	current = readDraft(drafts, index, lang)
	entry.value = String(index)
	get('position').textContent = `${i + 1} of ${plan.length}`
	get('check').textContent = plan[index].check
	for (const k of Object.keys(fields) as (keyof typeof fields)[]) {
		fields[k].value = current.post[k]
		fields[k].lang = lang
	}
	preview()
}
function showPanel(name: string) {
	for (const b of document.querySelectorAll<HTMLButtonElement>('[data-panel]')) {
		const panel = b.dataset.panel ?? ''
		get(panel).hidden = panel !== name
		b.setAttribute('aria-pressed', String(panel === name))
	}
}
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-panel]'))
	b.onclick = () => showPanel(b.dataset.panel ?? 'message')
for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
	fields[key].oninput = () => update({ ...current.post, [key]: fields[key].value })
}
entry.onchange = () => edit(Number(entry.value))
get('prev').onclick = () => edit((index + plan.length - 1) % plan.length)
get('next').onclick = () => edit((index + 1) % plan.length)
get('format').onchange = () => {
	format = formats[get<HTMLSelectElement>('format').selectedIndex]
	preview()
}
save.onclick = () => png(canvas, `${postKey(index, lang)}-${format}`)
copyButton.onclick = () => copy(`${current.post.caption.trim()}\n\n${current.post.url}`)
get('copy-alt').onclick = () => copy(altText(current.post, lang))
get('reset').onclick = () => {
	if (!confirm('Restore this language’s original text, design and status?')) return
	const key = postKey(index, lang)
	delete drafts[key]
	storage(key, '')
	edit(index)
}
function choices() {
	for (const theme of themes) {
		const b = button(theme[0].toUpperCase() + theme.slice(1), () =>
			update({ ...current.post, theme }),
		)
		const swatch = document.createElement('i')
		swatch.style.background = colors[theme]
		b.prepend(swatch)
		themeButtons.set(theme, b)
		get('palette').append(b)
	}
	for (const art of Object.keys(illustrations) as Art[]) {
		const b = button(illustrations[art], () => update({ ...current.post, art }))
		const thumb = document.createElement('canvas')
		const src = document.createElement('canvas')
		renderPost(surface(src, sizes.feed), { ...current.post, art, theme: 'lilac' }, 'feed')
		surface(thumb, [280, 140]).c.drawImage(src, 90, 477, 960, 462, 0, 0, 280, 140)
		b.prepend(thumb)
		get('art').append(b)
		artButtons.set(art, b)
	}
}
function summarize() {
	const published = plan.filter((_, i) => readDraft(drafts, i, lang).status === 'Published').length
	get('summary').textContent =
		published +
		' of ' +
		plan.length +
		' marked published · ' +
		(lang === 'es' ? 'Spanish' : 'English')
}
function planner() {
	const weeks = get('weeks')
	weeks.replaceChildren()
	summarize()
	for (let first = 0; first < plan.length; first += 3) {
		const title = document.createElement('h2')
		title.textContent = `Week ${first / 3 + 1}`
		const grid = document.createElement('div')
		grid.className = 'cards'
		weeks.append(title, grid)
		for (let i = first; i < Math.min(first + 3, plan.length); i++) {
			const draft = readDraft(drafts, i, lang)
			const card = document.createElement('article')
			const open = button(
				draft.post.title.replaceAll('\n', ' ') || 'Untitled draft',
				() => {
					edit(i)
					showPanel('message')
					location.hash = 'create'
				},
				'open-post',
			)
			open.lang = lang
			const thumb = document.createElement('span')
			thumb.className = 'thumb'
			const image = document.createElement('canvas')
			const s = surface(image, [432, 540])
			s.c.scale(0.4, 0.4)
			renderPost(s, draft.post, 'feed')
			thumb.append(image)
			open.prepend(thumb)
			const line = document.createElement('div')
			line.className = 'calendar-info'
			const day = dateFor(start.value, i)
			line.textContent = (day ? `${day} · ` : '') + plan[i].channel
			const status = document.createElement('select')
			status.setAttribute('aria-label', `Status for ${plan[i].id}`)
			for (const value of statuses) status.add(new Option(value, value))
			status.value = draft.status
			status.onchange = () => {
				persist(i, { post: draft.post, status: statuses[status.selectedIndex] })
				summarize()
			}
			line.append(status)
			card.append(open, line)
			grid.append(card)
		}
	}
}
start.onchange = () => {
	storage('start', start.value)
	planner()
}
get('csv').onclick = () =>
	download(
		new Blob([calendarCsv(lang, start.value, drafts)], { type: 'text/csv;charset=utf-8' }),
		`kindfi-plan-${lang}.csv`,
	)

function asset(name: string, content: Element, color: string, ...actions: HTMLElement[]) {
	const wrap = document.createElement('div')
	const preview = document.createElement('div')
	preview.className = 'asset'
	preview.style.background = color
	preview.append(content)
	const links = document.createElement('div')
	links.className = 'profile-links'
	const title = document.createElement('strong')
	title.textContent = name
	links.append(title, ...actions)
	wrap.append(preview, links)
	return wrap
}
const layout = get<HTMLSelectElement>('logo-layout')
for (const name of layouts) layout.add(new Option(name[0].toUpperCase() + name.slice(1), name))
layout.onchange = showLogos
function showLogos() {
	const logosList = get('logos')
	logosList.replaceChildren()
	for (const tone of tones) {
		const {
			svg: source,
			filename,
			width,
			height,
			background,
		} = logo(layouts[layout.selectedIndex], tone)
		const image = new Image()
		image.alt = `KindFi ${layout.value} logo in ${tone}`
		image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`
		const svg = button(
			'SVG ↓',
			() => download(new Blob([source], { type: 'image/svg+xml' }), `${filename}.svg`),
			'link',
		)
		const bitmap = button(
			'PNG ↓',
			async () => {
				await image.decode()
				const dest = document.createElement('canvas')
				surface(dest, [width, height]).c.drawImage(image, 0, 0, width, height)
				png(dest, filename)
			},
			'link',
		)
		svg.setAttribute('aria-label', `Download ${image.alt} as SVG`)
		bitmap.setAttribute('aria-label', `Download ${image.alt} as PNG`)
		logosList.append(asset(tone[0].toUpperCase() + tone.slice(1), image, background, svg, bitmap))
	}
}
function library() {
	showLogos()
	const list = get('profiles')
	list.replaceChildren()
	for (const type of Object.keys(profiles) as Profile[]) {
		const image = document.createElement('canvas')
		renderProfile(surface(image, profiles[type]), type, lang)
		const name = { avatar: 'Avatar', banner: 'X banner', cover: 'LinkedIn cover' }[type]
		list.append(
			asset(
				name,
				image,
				colors.paper,
				button('PNG ↓', () => png(image, `kindfi-${type}-${lang}`), 'link'),
			),
		)
	}
	get('bio').textContent = bio[lang]
	get('sample').textContent = tagline[lang]
	get('bio').lang = lang
	get('sample').lang = lang
	get('copy-bio').onclick = () => copy(bio[lang])
	get('swatches').replaceChildren()
	for (const [name, color] of Object.entries(colors)) {
		const b = button(name, () => copy(color))
		const code = document.createElement('span')
		code.textContent = color
		b.append(code)
		b.style.background = color
		b.style.color = name === 'ink' || name === 'plum' ? colors.paper : colors.ink
		get('swatches').append(b)
	}
}
function showPage() {
	const id = location.hash.slice(1)
	const page = ['create', 'plan', 'assets', 'guide'].includes(id) ? id : 'create'
	for (const section of document.querySelectorAll<HTMLElement>('.page'))
		section.hidden = section.id !== page
	for (const a of document.querySelectorAll('nav a')) {
		if (a.getAttribute('href') === `#${page}`) a.setAttribute('aria-current', 'page')
		else a.removeAttribute('aria-current')
	}
	if (page === 'plan') planner()
	if (page === 'assets') library()
	if (page === 'create') edit(index)
	window.scrollTo(0, 0)
}
function localize() {
	entry.replaceChildren()
	for (const [i, item] of plan.entries())
		entry.add(
			new Option(
				`${String(i + 1).padStart(2, '0')} · ${item[lang].title.replaceAll('\n', ' ')}`,
				String(i),
			),
		)
	entry.lang = lang
	for (const el of document.querySelectorAll<HTMLButtonElement>('[data-lang]')) {
		el.setAttribute('aria-pressed', String(el.dataset.lang === lang))
	}
	showPage()
}
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-lang]')) {
	b.onclick = () => {
		lang = languages.find((l) => l === b.dataset.lang) ?? 'es'
		storage('lang', lang)
		localize()
	}
}
window.addEventListener('hashchange', showPage)
Promise.all([
	document.fonts.load('400 80px "Instrument Serif"'),
	document.fonts.load('400 32px "DM Sans"'),
	document.fonts.load('700 32px "DM Sans"'),
])
	.then(() => {
		choices()
		localize()
	})
	.catch(() => {
		get('warning').hidden = false
		get('warning').textContent = 'Could not render the studio. Use the exported posts folder.'
	})
