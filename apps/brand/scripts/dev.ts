import { studio } from './studio'

const server = Bun.serve({
	hostname: '127.0.0.1',
	port: Number(process.env.BRAND_PORT ?? 4174),
	async fetch(request) {
		if (new URL(request.url).pathname !== '/') return new Response(null, { status: 404 })
		return new Response(await studio(), {
			headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
		})
	},
})
console.log(`KindFi brand studio · ${server.url}`)
