export const POLLAR_SERVER_API_DEFAULT_URL = 'https://server.api.pollar.xyz/v3'
const LEGACY_POLLAR_API_URL = 'https://api.pollar.xyz'

/**
 * Resolves the Pollar Server API base URL.
 * Prefers `https://server.api.pollar.xyz/v3` when `POLLAR_API_BASE_URL` is unset
 * or points to the legacy `https://api.pollar.xyz` origin.
 */
export function resolvePollarServerApiBaseUrl(configuredBaseUrl?: string): string {
	const raw = configuredBaseUrl?.trim()
	if (!raw) {
		return POLLAR_SERVER_API_DEFAULT_URL
	}

	const normalized = raw.replace(/\/+$/, '')
	if (normalized === LEGACY_POLLAR_API_URL) {
		return POLLAR_SERVER_API_DEFAULT_URL
	}

	if (/\/v\d+$/i.test(normalized)) {
		return normalized
	}

	return `${normalized}/v3`
}
