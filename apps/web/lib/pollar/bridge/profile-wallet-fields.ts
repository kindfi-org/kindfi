/** Omit wallet columns when no wallet was verified, preserving stored addresses. */
export const getPollarWalletProfileFields = (
	walletAddress: string | null,
	existingExternalWalletAddress: string | null = null,
) =>
	walletAddress
		? {
				pollarWalletAddress: walletAddress,
				...(existingExternalWalletAddress
					? {}
					: { externalWalletAddress: walletAddress }),
			}
		: {}

export const getPollarWalletProfileInsertFields = (walletAddress: string | null) =>
	walletAddress
		? {
				pollar_wallet_address: walletAddress,
				external_wallet_address: walletAddress,
			}
		: {}

/** A walletless token update must not clear an address already stored for Pollar. */
export const resolvePollarWalletAddress = (
	verifiedWalletAddress: string | null,
	storedPollarWalletAddress: string | null,
): string | null => verifiedWalletAddress ?? storedPollarWalletAddress