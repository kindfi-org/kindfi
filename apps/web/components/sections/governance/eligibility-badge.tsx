'use client'

import { useQuery } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, Loader2, Shield, Vote } from 'lucide-react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { Badge } from '~/components/base/badge'
import { Button } from '~/components/base/button'
import type { EligibilityResult, NftTier } from '~/lib/governance/types'
import { TIER_COLORS, TIER_LABELS, TIER_VOTE_WEIGHTS } from '~/lib/governance/vote-weight'
import { useI18n } from '~/lib/i18n'
import { cn } from '~/lib/utils'

interface EligibilityResponse extends EligibilityResult {
	error?: string
}

const surfaceClass = 'gov-surface'

export function EligibilityBadge() {
	const { t } = useI18n()
	const { data: session, status: sessionStatus } = useSession()

	const { data, isLoading } = useQuery<EligibilityResponse>({
		queryKey: ['governance-eligibility', session?.user?.id],
		queryFn: async () => {
			const res = await fetch('/api/governance/eligibility')
			if (!res.ok) throw new Error('Failed to check eligibility')
			return res.json()
		},
		enabled: !!session?.user?.id,
		staleTime: 5 * 60_000,
	})

	if (sessionStatus === 'loading' || isLoading) {
		return (
			<div className={surfaceClass}>
				<div className="flex h-full items-center justify-center gap-2 py-4">
					<Loader2 className="h-4 w-4 text-primary motion-safe:animate-spin" />
					<span className="text-sm text-muted-foreground">
						{t('governancePage.eligibilityChecking')}
					</span>
				</div>
			</div>
		)
	}

	if (!session?.user?.id) {
		return (
			<div className={surfaceClass}>
				<div className="flex h-full flex-col justify-center gap-4 lg:flex-row lg:items-center">
					<div className="flex items-start gap-4">
						<div className="gov-icon">
							<Shield className="h-6 w-6" aria-hidden="true" />
						</div>
						<div>
							<p className="text-base font-semibold">
								{t('governancePage.eligibilitySignInTitle')}
							</p>
							<p className="mt-1 text-sm leading-relaxed text-muted-foreground">
								{t('governancePage.eligibilitySignInDescription')}
							</p>
						</div>
					</div>
					<Button asChild variant="outline" className="shrink-0">
						<Link href="/sign-in?callbackUrl=/governance">{t('nav.signIn')}</Link>
					</Button>
				</div>
			</div>
		)
	}

	if (!data?.eligible) {
		return (
			<div className={cn(surfaceClass, 'bg-[var(--field-paper)]')}>
				<div className="flex h-full flex-col justify-center gap-4 lg:flex-row lg:items-center">
					<div className="flex items-start gap-4">
						<div className="gov-icon">
							<AlertCircle className="h-6 w-6" aria-hidden="true" />
						</div>
						<div>
							<p className="text-base font-semibold">
								{t('governancePage.eligibilityLockedTitle')}
							</p>
							<p className="mt-1 text-sm leading-relaxed text-muted-foreground">
								{t('governancePage.eligibilityLockedDescription')}
							</p>
						</div>
					</div>
					<Button asChild className="field-button shrink-0">
						<Link href="/projects">{t('governancePage.eligibilityLockedCta')}</Link>
					</Button>
				</div>
			</div>
		)
	}

	const tier = data.tier as NftTier
	const tierLabel = TIER_LABELS[tier]
	const voteWeight = TIER_VOTE_WEIGHTS[tier]
	const tierColor = TIER_COLORS[tier]

	return (
		<div className={cn(surfaceClass, 'bg-[var(--field-lime)]')}>
			<div className="flex h-full flex-col justify-between gap-5 lg:flex-row lg:items-center">
				<div className="flex items-start gap-4">
					<div className="gov-icon">
						<CheckCircle2 className="h-6 w-6" aria-hidden="true" />
					</div>
					<div>
						<p className="text-base font-semibold">{t('governancePage.eligibilityReadyTitle')}</p>
						<p className="mt-1 text-sm leading-relaxed text-muted-foreground">
							{t('governancePage.eligibilityReadyDescription')}
						</p>
					</div>
				</div>
				<div className="flex items-center gap-4">
					<Badge className={cn('border px-3 py-1', tierColor)}>{tierLabel}</Badge>
					<div className="rounded-md border bg-card px-4 py-3 text-center">
						<div className="flex items-center justify-center gap-1.5 text-primary">
							<Vote className="h-4 w-4" aria-hidden="true" />
							<p className="text-2xl font-bold tabular-nums leading-none">{voteWeight}</p>
						</div>
						<p className="mt-1 text-xs text-muted-foreground">
							{t('governancePage.eligibilityWeight')}
						</p>
					</div>
				</div>
			</div>
		</div>
	)
}
