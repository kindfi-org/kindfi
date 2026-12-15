'use client'

import { useQuery } from '@tanstack/react-query'
import { ExternalLink, RefreshCw, Vault } from 'lucide-react'
import { Button } from '~/components/base/button'
import type { CommunityFundBalance as CommunityFundBalanceData } from '~/lib/governance/types'
import { useI18n } from '~/lib/i18n'
import { cn } from '~/lib/utils'
import { getStellarExplorerAddressUrl } from '~/lib/utils/escrow/stellar-explorer'

interface BalanceApiResponse {
	success: boolean
	data: CommunityFundBalanceData
	error?: string
}

export function useCommunityFundBalance() {
	return useQuery<BalanceApiResponse>({
		queryKey: ['community-fund-balance'],
		queryFn: async () => {
			const res = await fetch('/api/governance/balance')
			if (!res.ok) throw new Error('Failed to fetch balance')
			return res.json()
		},
		refetchInterval: 60_000,
		staleTime: 30_000,
	})
}

export function CommunityFundBalance({
	query,
}: {
	query: ReturnType<typeof useCommunityFundBalance>
}) {
	const { t, language } = useI18n()
	const { data, isLoading, isError, refetch, isFetching } = query
	const balance = data?.data
	const currency = process.env.NEXT_PUBLIC_COMMUNITY_FUND_CURRENCY ?? 'USDC'

	return (
		<div className="gov-surface gov-fund">
			<div className="flex items-start gap-4">
				<div className="gov-icon">
					<Vault className="h-6 w-6" aria-hidden="true" />
				</div>

				<div className="min-w-0 flex-1">
					<div className="mb-3 flex items-start justify-between gap-3">
						<div>
							<p className="text-base font-semibold">{t('governancePage.fundLabel')}</p>
							<p className="mt-1 text-sm text-muted-foreground">
								{t('governancePage.fundSubtitle')}
							</p>
						</div>
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={() => refetch()}
							disabled={isFetching}
							className="shrink-0"
							aria-label={t('governancePage.fundRefresh')}
						>
							<RefreshCw
								className={cn('h-4 w-4', isFetching && 'motion-safe:animate-spin')}
								aria-hidden="true"
							/>
						</Button>
					</div>

					{isLoading ? (
						<div className="h-10 w-32 rounded-md bg-background motion-safe:animate-pulse" />
					) : isError ? (
						<p className="text-sm text-destructive">{t('governancePage.fundLoadError')}</p>
					) : (
						<>
							<div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
								<span className="story-subheading tabular-nums">
									{Number(balance?.balance ?? 0).toLocaleString(language, {
										minimumFractionDigits: 2,
										maximumFractionDigits: 2,
									})}
								</span>
								<span className="text-base font-semibold">{currency}</span>
							</div>

							{balance?.address ? (
								<div className="mt-4 flex flex-wrap items-center gap-2">
									<code className="rounded-full bg-background px-3 py-1 text-xs font-mono text-primary">
										{balance.address.slice(0, 6)}…{balance.address.slice(-4)}
									</code>
									<a
										href={getStellarExplorerAddressUrl(balance.address)}
										target="_blank"
										rel="noopener noreferrer"
										className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
									>
										<ExternalLink className="h-3 w-3" aria-hidden="true" />
										{t('governancePage.fundVerify')}
									</a>
								</div>
							) : null}
						</>
					)}
				</div>
			</div>
		</div>
	)
}
