import { z } from 'zod'

export const pollarClientSessionProofSchema = z.object({
	accessToken: z.string().min(1),
	pollarUserId: z.string().min(1),
	walletAddress: z.string().min(1).nullable().default(null),
	email: z.string().email().nullable(),
	authProvider: z.string().nullable(),
	network: z.string().min(1),
	profile: z
		.object({
			firstName: z.string().nullable().optional(),
			lastName: z.string().nullable().optional(),
			avatar: z.string().nullable().optional(),
		})
		.optional(),
})
