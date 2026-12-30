import { expect, mock, test } from 'bun:test'

const account = {
	id: 'kindfi-user',
	email: 'kindfi@example.com',
	displayName: 'My chosen name',
	imageUrl: 'https://example.com/my-avatar',
	onboardingProvider: 'pollar',
	pollarWalletAddress: null,
	externalWalletAddress: null,
}
const updates: Record<string, unknown> = {}
mock.module('@packages/drizzle', () => ({
	profiles: {},
	eq: () => true,
	db: {
		select: () => ({ from: () => ({ where: () => ({ limit: async () => [account] }) }) }),
		update: () => ({
			set: (fields: Record<string, unknown>) => ({
				where: async () => {
					for (const [key, value] of Object.entries(fields)) {
						if (value !== undefined) updates[key] = value
					}
				},
			}),
		}),
	},
}))
mock.module('@packages/lib/supabase', () => ({ supabase: {} }))

const { linkPollarUserToKindFi } = await import('../lib/pollar/bridge/link-pollar-user')

test('a returning Pollar sign-in preserves the existing KindFi profile and uses the saved email', async () => {
	const linked = await linkPollarUserToKindFi({
		pollarUserId: 'linked-user',
		email: 'linked@example.com',
		walletAddress: null,
		network: 'testnet',
		authProvider: 'google',
		expiresAt: null,
		profile: { firstName: 'A', avatar: 'https://example.com/provider-avatar' },
	})
	expect(linked).toMatchObject({
		userId: account.id,
		email: account.email,
		isNewUser: false,
		onboardingProvider: 'pollar',
	})
	expect({ ...account, ...updates }).toMatchObject(account)
	expect(updates).not.toHaveProperty('role')
	expect(updates).not.toHaveProperty('onboardingCompletedAt')
})
