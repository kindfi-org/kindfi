import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import http from 'node:http'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const SCRIPT_PATH = fileURLToPath(new URL('./rpc-preflight.mjs', import.meta.url))

const TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015'
const MAINNET_PASSPHRASE = 'Public Global Stellar Network ; September 2015'

/**
 * Start a local fixture HTTP server simulating a Stellar RPC endpoint.
 *
 * @param {(body: unknown, req: http.IncomingMessage, res: http.ServerResponse) => void} handler
 * @returns {Promise<{ url: string, close: () => Promise<void> }>}
 */
async function startFixtureRpcServer(handler) {
	const server = http.createServer((req, res) => {
		const chunks = []
		req.on('data', (chunk) => chunks.push(chunk))
		req.on('end', () => {
			let body = null
			try {
				body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
			} catch {
				body = null
			}
			handler(body, req, res)
		})
	})

	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
	const address = server.address()
	if (!address || typeof address === 'string') {
		throw new Error('Failed to bind fixture server')
	}

	return {
		url: `http://127.0.0.1:${address.port}`,
		close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
	}
}

/**
 * Reserve an ephemeral port and immediately close it so connections are refused.
 */
async function getUnreachableUrl() {
	const server = http.createServer()
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
	const address = server.address()
	if (!address || typeof address === 'string') {
		throw new Error('Failed to allocate port')
	}
	const port = address.port
	await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
	return `http://127.0.0.1:${port}`
}

/**
 * Execute the CLI script as a child process and return exit code, stdout, and stderr.
 *
 * @param {string[]} args
 */
async function runCli(args) {
	try {
		const { stdout, stderr } = await execFileAsync(process.execPath, [SCRIPT_PATH, ...args], {
			encoding: 'utf8',
		})
		return { code: 0, stdout, stderr }
	} catch (error) {
		return {
			code: typeof error.code === 'number' ? error.code : 1,
			stdout: error.stdout ?? '',
			stderr: error.stderr ?? '',
		}
	}
}

describe('rpc-preflight CLI fixture tests', () => {
	it('passes (exit 0) for a compatible target with matching passphrase and protocol >= required', async () => {
		let seenMethod = null
		const fixture = await startFixtureRpcServer((body, _req, res) => {
			seenMethod = body?.method ?? null
			res.writeHead(200, { 'content-type': 'application/json' })
			res.end(
				JSON.stringify({
					jsonrpc: '2.0',
					id: body?.id ?? 1,
					result: {
						friendbotUrl: 'https://friendbot.stellar.org/',
						passphrase: TESTNET_PASSPHRASE,
						protocolVersion: 23,
					},
				}),
			)
		})

		try {
			const result = await runCli([
				'--rpc-url',
				fixture.url,
				'--network-passphrase',
				TESTNET_PASSPHRASE,
				'--required-protocol',
				'22',
			])

			assert.equal(seenMethod, 'getNetwork')
			assert.equal(result.code, 0)
			assert.match(result.stdout, /Preflight status:\s+COMPATIBLE/)
			assert.match(result.stdout, /Network identity:\s+Test SDF Network ; September 2015/)
			assert.match(result.stdout, /Observed protocol:\s+23/)
			assert.match(result.stdout, /Required protocol:\s+22/)
		} finally {
			await fixture.close()
		}
	})

	it('passes (exit 0) when observed protocol exactly equals required protocol and supports --json', async () => {
		const fixture = await startFixtureRpcServer((body, _req, res) => {
			res.writeHead(200, { 'content-type': 'application/json' })
			res.end(
				JSON.stringify({
					jsonrpc: '2.0',
					id: body?.id ?? 1,
					result: {
						passphrase: TESTNET_PASSPHRASE,
						protocolVersion: 22,
					},
				}),
			)
		})

		try {
			const result = await runCli([
				'--rpc-url',
				fixture.url,
				'--network-passphrase',
				TESTNET_PASSPHRASE,
				'--required-protocol',
				'22',
				'--json',
			])

			assert.equal(result.code, 0)
			const report = JSON.parse(result.stdout)
			assert.equal(report.compatible, true)
			assert.equal(report.observedProtocol, 22)
			assert.equal(report.requiredProtocol, 22)
			assert.equal(report.networkIdentity.observedPassphrase, TESTNET_PASSPHRASE)
			assert.deepEqual(report.reasons, [])
		} finally {
			await fixture.close()
		}
	})

	it('fails (nonzero exit) when target protocol is too old', async () => {
		const fixture = await startFixtureRpcServer((body, _req, res) => {
			res.writeHead(200, { 'content-type': 'application/json' })
			res.end(
				JSON.stringify({
					jsonrpc: '2.0',
					id: body?.id ?? 1,
					result: {
						passphrase: TESTNET_PASSPHRASE,
						protocolVersion: 21,
					},
				}),
			)
		})

		try {
			const result = await runCli([
				'--rpc-url',
				fixture.url,
				'--network-passphrase',
				TESTNET_PASSPHRASE,
				'--required-protocol',
				'22',
			])

			assert.notEqual(result.code, 0)
			assert.equal(result.code, 1)
			assert.match(result.stdout, /Preflight status:\s+INCOMPATIBLE/)
			assert.match(result.stdout, /Observed protocol:\s+21/)
			assert.match(result.stdout, /Required protocol:\s+22/)
			assert.match(result.stdout, /older than required protocol 22/)
		} finally {
			await fixture.close()
		}
	})

	it('fails (nonzero exit) when target network passphrase does not match', async () => {
		const fixture = await startFixtureRpcServer((body, _req, res) => {
			res.writeHead(200, { 'content-type': 'application/json' })
			res.end(
				JSON.stringify({
					jsonrpc: '2.0',
					id: body?.id ?? 1,
					result: {
						passphrase: MAINNET_PASSPHRASE,
						protocolVersion: 23,
					},
				}),
			)
		})

		try {
			const result = await runCli([
				'--rpc-url',
				fixture.url,
				'--network-passphrase',
				TESTNET_PASSPHRASE,
				'--required-protocol',
				'22',
			])

			assert.notEqual(result.code, 0)
			assert.equal(result.code, 1)
			assert.match(result.stdout, /Preflight status:\s+INCOMPATIBLE/)
			assert.match(result.stdout, /Network identity:\s+Public Global Stellar Network ; September 2015/)
			assert.match(result.stdout, /Network passphrase mismatch/)
		} finally {
			await fixture.close()
		}
	})

	it('fails (nonzero exit) when the RPC endpoint is unreachable', async () => {
		const unreachableUrl = await getUnreachableUrl()

		const result = await runCli([
			'--rpc-url',
			unreachableUrl,
			'--network-passphrase',
			TESTNET_PASSPHRASE,
			'--required-protocol',
			'22',
			'--timeout-ms',
			'2000',
		])

		assert.notEqual(result.code, 0)
		assert.equal(result.code, 1)
		assert.match(result.stderr, /Preflight status:\s+ERROR/)
		assert.match(result.stderr, /Failed to reach RPC endpoint/)
	})

	it('fails (nonzero exit) when RPC returns a JSON-RPC error payload', async () => {
		const fixture = await startFixtureRpcServer((body, _req, res) => {
			res.writeHead(200, { 'content-type': 'application/json' })
			res.end(
				JSON.stringify({
					jsonrpc: '2.0',
					id: body?.id ?? 1,
					error: {
						code: -32603,
						message: 'Internal error',
					},
				}),
			)
		})

		try {
			const result = await runCli([
				'--rpc-url',
				fixture.url,
				'--network-passphrase',
				TESTNET_PASSPHRASE,
				'--required-protocol',
				'22',
			])

			assert.notEqual(result.code, 0)
			assert.equal(result.code, 1)
			assert.match(result.stderr, /RPC getNetwork error/)
		} finally {
			await fixture.close()
		}
	})
})
