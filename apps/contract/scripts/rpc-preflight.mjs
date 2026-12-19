#!/usr/bin/env node

/**
 * Standalone, read-only Stellar RPC protocol & network preflight check.
 *
 * Queries the official Stellar RPC `getNetwork` method (JSON-RPC 2.0) to verify:
 *   1. The target endpoint serves the expected network passphrase.
 *   2. The target network's active protocol version is >= the artifact's required protocol.
 *
 * No signer is required and no transaction is ever built or submitted.
 *
 * Reference:
 *   https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/get-network
 */

import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const DEFAULT_TIMEOUT_MS = 10_000

export const USAGE = `Usage:
  node apps/contract/scripts/rpc-preflight.mjs \\
    --rpc-url <url> \\
    --network-passphrase <passphrase> \\
    --required-protocol <integer> \\
    [--timeout-ms <ms>] \\
    [--json]

Options:
  --rpc-url              Target Stellar RPC URL (or env STELLAR_RPC_URL / RPC_URL)
  --network-passphrase   Expected Stellar network passphrase (or env STELLAR_NETWORK_PASSPHRASE / NETWORK_PASSPHRASE)
  --required-protocol    Minimum Stellar protocol version required by the contract artifact (non-negative integer)
  --timeout-ms           HTTP request timeout in milliseconds (default: ${DEFAULT_TIMEOUT_MS})
  --json                 Emit machine-readable JSON output
  -h, --help             Show this help message

Exit codes:
  0  Compatible target (network passphrase matches and observed protocol >= required protocol)
  1  Incompatible target, RPC error, or unreachable endpoint
  2  Invalid CLI arguments
`

/**
 * Parse and validate CLI arguments.
 *
 * @param {string[]} argv
 * @param {Record<string, string | undefined>} [env]
 */
export function parseCliArgs(argv, env = process.env) {
	let parsed
	try {
		parsed = parseArgs({
			args: argv,
			options: {
				'rpc-url': { type: 'string' },
				'network-passphrase': { type: 'string' },
				'required-protocol': { type: 'string' },
				'timeout-ms': { type: 'string' },
				json: { type: 'boolean', default: false },
				help: { type: 'boolean', short: 'h', default: false },
			},
			strict: true,
			allowPositionals: false,
		})
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error)
		return { ok: false, help: false, error: message }
	}

	const { values } = parsed
	if (values.help) {
		return { ok: true, help: true }
	}

	const rpcUrl = (values['rpc-url'] ?? env.STELLAR_RPC_URL ?? env.RPC_URL ?? '').trim()
	const expectedPassphrase = (
		values['network-passphrase'] ??
		env.STELLAR_NETWORK_PASSPHRASE ??
		env.NETWORK_PASSPHRASE ??
		''
	).trim()
	const requiredProtocolRaw = (values['required-protocol'] ?? '').trim()
	const timeoutRaw = (values['timeout-ms'] ?? String(DEFAULT_TIMEOUT_MS)).trim()

	if (!rpcUrl) {
		return { ok: false, help: false, error: 'Missing required option: --rpc-url' }
	}

	try {
		const url = new URL(rpcUrl)
		if (url.protocol !== 'http:' && url.protocol !== 'https:') {
			return {
				ok: false,
				help: false,
				error: `Invalid --rpc-url protocol "${url.protocol}": expected http: or https:`,
			}
		}
	} catch {
		return { ok: false, help: false, error: `Invalid --rpc-url: "${rpcUrl}"` }
	}

	if (!expectedPassphrase) {
		return {
			ok: false,
			help: false,
			error: 'Missing required option: --network-passphrase',
		}
	}

	if (!requiredProtocolRaw || !/^\d+$/.test(requiredProtocolRaw)) {
		return {
			ok: false,
			help: false,
			error:
				'Missing or invalid --required-protocol: must be a non-negative integer (e.g. 22)',
		}
	}

	const requiredProtocol = Number.parseInt(requiredProtocolRaw, 10)

	if (!/^\d+$/.test(timeoutRaw) || Number.parseInt(timeoutRaw, 10) <= 0) {
		return {
			ok: false,
			help: false,
			error: 'Invalid --timeout-ms: must be a positive integer',
		}
	}

	const timeoutMs = Number.parseInt(timeoutRaw, 10)

	return {
		ok: true,
		help: false,
		config: {
			rpcUrl,
			expectedPassphrase,
			requiredProtocol,
			timeoutMs,
			json: Boolean(values.json),
		},
	}
}

/**
 * Query Stellar RPC `getNetwork` metadata (read-only).
 *
 * @param {string} rpcUrl
 * @param {number} [timeoutMs]
 * @param {typeof fetch} [fetchImpl]
 */
export async function fetchRpcNetworkMetadata(
	rpcUrl,
	timeoutMs = DEFAULT_TIMEOUT_MS,
	fetchImpl = fetch,
) {
	const controller = new AbortController()
	const timer = setTimeout(() => controller.abort(), timeoutMs)

	let response
	try {
		response = await fetchImpl(rpcUrl, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				accept: 'application/json',
			},
			body: JSON.stringify({
				jsonrpc: '2.0',
				id: 1,
				method: 'getNetwork',
			}),
			signal: controller.signal,
		})
	} catch (error) {
		const isAbort = error instanceof Error && error.name === 'AbortError'
		const detail = error instanceof Error ? error.message : String(error)
		throw new Error(
			isAbort
				? `RPC endpoint timed out after ${timeoutMs}ms: ${rpcUrl}`
				: `Failed to reach RPC endpoint (${rpcUrl}): ${detail}`,
		)
	} finally {
		clearTimeout(timer)
	}

	if (!response.ok) {
		throw new Error(`RPC endpoint returned HTTP ${response.status} ${response.statusText}`)
	}

	let payload
	try {
		payload = await response.json()
	} catch {
		throw new Error('RPC endpoint returned invalid JSON')
	}

	if (!payload || typeof payload !== 'object') {
		throw new Error('RPC response payload is not a JSON object')
	}

	if (payload.error) {
		const code = payload.error.code ?? 'unknown'
		const message = payload.error.message ?? 'Unknown RPC error'
		throw new Error(`RPC getNetwork error (code ${code}): ${message}`)
	}

	const result = payload.result
	if (!result || typeof result !== 'object') {
		throw new Error('RPC getNetwork response is missing "result" object')
	}

	if (typeof result.passphrase !== 'string' || result.passphrase.trim() === '') {
		throw new Error('RPC getNetwork response is missing a valid string "passphrase"')
	}

	if (
		typeof result.protocolVersion !== 'number' ||
		!Number.isInteger(result.protocolVersion) ||
		result.protocolVersion < 0
	) {
		throw new Error(
			'RPC getNetwork response is missing a valid non-negative integer "protocolVersion"',
		)
	}

	return {
		passphrase: result.passphrase,
		protocolVersion: result.protocolVersion,
		friendbotUrl: typeof result.friendbotUrl === 'string' ? result.friendbotUrl : undefined,
	}
}

/**
 * Evaluate compatibility between observed RPC metadata and requirements.
 *
 * Compatibility rule:
 *   1. Network identity: observedPassphrase === expectedPassphrase
 *   2. Protocol version: observedProtocol >= requiredProtocol
 *
 * @param {{
 *   rpcUrl: string,
 *   observedPassphrase: string,
 *   expectedPassphrase: string,
 *   observedProtocol: number,
 *   requiredProtocol: number,
 *   friendbotUrl?: string,
 * }} params
 */
export function evaluateCompatibility(params) {
	const reasons = []

	if (params.observedPassphrase !== params.expectedPassphrase) {
		reasons.push(
			`Network passphrase mismatch: observed "${params.observedPassphrase}", expected "${params.expectedPassphrase}"`,
		)
	}

	if (params.observedProtocol < params.requiredProtocol) {
		reasons.push(
			`Target protocol ${params.observedProtocol} is older than required protocol ${params.requiredProtocol}`,
		)
	}

	return {
		compatible: reasons.length === 0,
		rpcUrl: params.rpcUrl,
		networkIdentity: {
			observedPassphrase: params.observedPassphrase,
			expectedPassphrase: params.expectedPassphrase,
			...(params.friendbotUrl ? { friendbotUrl: params.friendbotUrl } : {}),
		},
		observedProtocol: params.observedProtocol,
		requiredProtocol: params.requiredProtocol,
		reasons,
	}
}

/**
 * Format a human-readable preflight report.
 *
 * @param {ReturnType<typeof evaluateCompatibility>} report
 */
export function formatReport(report) {
	const lines = [
		`Preflight status:    ${report.compatible ? 'COMPATIBLE' : 'INCOMPATIBLE'}`,
		`Target RPC URL:      ${report.rpcUrl}`,
		`Network identity:    ${report.networkIdentity.observedPassphrase}`,
		`Expected network:    ${report.networkIdentity.expectedPassphrase}`,
		`Observed protocol:   ${report.observedProtocol}`,
		`Required protocol:   ${report.requiredProtocol}`,
	]

	if (report.networkIdentity.friendbotUrl) {
		lines.push(`Friendbot URL:       ${report.networkIdentity.friendbotUrl}`)
	}

	if (report.reasons.length > 0) {
		lines.push('Reasons:')
		for (const reason of report.reasons) {
			lines.push(`  - ${reason}`)
		}
	}

	return lines.join('\n')
}

/**
 * Execute the full preflight check.
 *
 * @param {{
 *   rpcUrl: string,
 *   expectedPassphrase: string,
 *   requiredProtocol: number,
 *   timeoutMs?: number,
 * }} config
 * @param {typeof fetch} [fetchImpl]
 */
export async function runPreflight(config, fetchImpl = fetch) {
	const metadata = await fetchRpcNetworkMetadata(
		config.rpcUrl,
		config.timeoutMs ?? DEFAULT_TIMEOUT_MS,
		fetchImpl,
	)

	return evaluateCompatibility({
		rpcUrl: config.rpcUrl,
		observedPassphrase: metadata.passphrase,
		expectedPassphrase: config.expectedPassphrase,
		observedProtocol: metadata.protocolVersion,
		requiredProtocol: config.requiredProtocol,
		friendbotUrl: metadata.friendbotUrl,
	})
}

async function main() {
	const parsed = parseCliArgs(process.argv.slice(2))

	if (!parsed.ok) {
		console.error(`Error: ${parsed.error}\n`)
		console.error(USAGE)
		process.exitCode = 2
		return
	}

	if (parsed.help) {
		console.log(USAGE)
		process.exitCode = 0
		return
	}

	const { config } = parsed

	try {
		const report = await runPreflight(config)

		if (config.json) {
			console.log(JSON.stringify(report, null, 2))
		} else {
			console.log(formatReport(report))
		}

		process.exitCode = report.compatible ? 0 : 1
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error)

		if (config.json) {
			console.error(
				JSON.stringify(
					{
						compatible: false,
						rpcUrl: config.rpcUrl,
						networkIdentity: {
							observedPassphrase: null,
							expectedPassphrase: config.expectedPassphrase,
						},
						observedProtocol: null,
						requiredProtocol: config.requiredProtocol,
						reasons: [message],
					},
					null,
					2,
				),
			)
		} else {
			console.error(`Preflight status:    ERROR`)
			console.error(`Target RPC URL:      ${config.rpcUrl}`)
			console.error(`Expected network:    ${config.expectedPassphrase}`)
			console.error(`Required protocol:   ${config.requiredProtocol}`)
			console.error(`Error:               ${message}`)
		}

		process.exitCode = 1
	}
}

const isDirectRun =
	process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href

if (isDirectRun) {
	main()
}
