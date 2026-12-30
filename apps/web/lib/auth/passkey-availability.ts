/** Production only supports Pollar. Never fall back to passkeys on a missing Pollar key. */
export function isPasskeyAuthEnabled(): boolean {
	const target = process.env.NEXT_PUBLIC_VERCEL_ENV
	if (target) return target === 'development' || target === 'preview'
	return process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test'
}

export function showPasskeyForm(pollarEnabled: boolean, flow: string | null): boolean {
	return isPasskeyAuthEnabled() && (!pollarEnabled || flow === 'passkey')
}
