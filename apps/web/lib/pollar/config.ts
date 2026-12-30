import { appEnvConfig } from '@packages/lib/config'
import type { PollarClientConfig, StellarNetwork } from '@pollar/core'

/** Client SDK origin — Pollar appends `/v3` internally. */
export const POLLAR_SDK_BASE_URL = 'https://sdk.api.pollar.xyz'

export const getPollarNetwork = (): StellarNetwork =>
	process.env.NEXT_PUBLIC_TRUSTLESS_WORK_NETWORK === 'mainnet' ? 'mainnet' : 'testnet'

export const getPollarClientConfig = (): PollarClientConfig => {
	const config = appEnvConfig('web')

	return {
		apiKey: config.externalApis.pollar.publishableKey,
		baseUrl: POLLAR_SDK_BASE_URL,
		stellarNetwork: getPollarNetwork(),
		// OAuth returns to site origin; SDK polls session status after popup closes.
		oauthRedirectUri: typeof window !== 'undefined' ? window.location.origin : undefined,
	}
}

export const isPollarConfigured = (): boolean => {
	const config = appEnvConfig('web')
	return Boolean(config.externalApis.pollar.publishableKey)
}
