'use client'

import { useQuery } from '@tanstack/react-query'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/base/tabs'
import { FieldMasthead } from '~/components/shared/field-masthead'
import type { GovernanceRound } from '~/lib/governance/types'
import { useI18n } from '~/lib/i18n'
import { CommunityFundBalance, useCommunityFundBalance } from './community-fund-balance'
import { EligibilityBadge } from './eligibility-badge'
import { GovernanceRoundCard } from './governance-round-card'

const steps = [
	['governancePage.step1Title', 'governancePage.step1Description'],
	['governancePage.step2Title', 'governancePage.step2Description'],
	['governancePage.step3Title', 'governancePage.step3Description'],
]

const tabClass =
	'min-h-11 whitespace-normal px-3 text-left data-[state=active]:bg-secondary data-[state=active]:text-secondary-foreground data-[state=active]:shadow-none'

export function GovernanceSection() {
	const { t } = useI18n()
	const balance = useCommunityFundBalance()
	const { data, isLoading, isError, refetch } = useQuery<{
		success: boolean
		data: GovernanceRound[]
	}>({
		queryKey: ['governance-rounds'],
		queryFn: async () => {
			const response = await fetch('/api/governance/rounds')
			if (!response.ok) throw new Error('Failed to fetch rounds')
			return response.json()
		},
		refetchInterval: 60_000,
	})
	const rounds = data?.data ?? []
	const groups = [
		{
			key: 'active',
			tab: 'governancePage.tabActive',
			emptyTitle: 'governancePage.emptyActiveTitle',
			emptyDescription: 'governancePage.emptyActiveDescription',
			rounds: rounds.filter((round) => round.status === 'active' || round.status === 'upcoming'),
		},
		{
			key: 'past',
			tab: 'governancePage.tabPast',
			emptyTitle: 'governancePage.emptyPastTitle',
			emptyDescription: 'governancePage.emptyPastDescription',
			rounds: rounds.filter((round) => round.status === 'ended'),
		},
	]

	return (
		<>
			<FieldMasthead
				id="governance-page-title"
				title={`${t('governancePage.title')} ${t('governancePage.titleHighlight')}`}
				description={t('governancePage.subtitle')}
				tone="lilac"
				action={
					<a href="#governance-rounds" className="field-button">
						{t('governancePage.roundsSectionTitle')}
					</a>
				}
			/>

			<section
				className="field-wrap field-section grid gap-3 md:grid-cols-2"
				aria-label={t('governancePage.participationLabel')}
			>
				<CommunityFundBalance query={balance} />
				<EligibilityBadge />
			</section>

			<section
				id="governance-rounds"
				className="scroll-mt-24 border-y bg-[var(--field-paper)]"
				aria-labelledby="governance-rounds-title"
			>
				<div className="field-wrap field-section">
					<h2 id="governance-rounds-title" className="field-display">
						{t('governancePage.roundsSectionTitle')}
					</h2>
					<p className="field-section-description">
						{t('governancePage.roundsSectionDescription')}
					</p>

					<Tabs defaultValue="active" className="mt-6">
						<TabsList
							className="h-auto max-w-full gap-1 border bg-card p-1"
							aria-labelledby="governance-rounds-title"
						>
							{groups.map((group) => (
								<TabsTrigger key={group.key} value={group.key} className={tabClass}>
									{t(group.tab)}
									{group.rounds.length > 0 ? (
										<span className="ml-2 tabular-nums">({group.rounds.length})</span>
									) : null}
								</TabsTrigger>
							))}
						</TabsList>
						{groups.map((group) => (
							<TabsContent key={group.key} value={group.key} className="mt-5">
								{isLoading ? (
									<div
										className="h-32 rounded-lg border bg-muted motion-safe:animate-pulse"
										aria-hidden="true"
									/>
								) : isError && !data ? (
									<div className="gov-empty">
										<p role="alert">{t('governancePage.roundsLoadError')}</p>
										<button
											type="button"
											className="field-button field-button-outline mt-4"
											onClick={() => refetch()}
										>
											{t('governancePage.retry')}
										</button>
									</div>
								) : group.rounds.length > 0 ? (
									<div className="space-y-8">
										{group.rounds.map((round) => (
											<GovernanceRoundCard
												key={round.id}
												roundId={round.id}
												fundBalance={balance.data?.data.balance}
											/>
										))}
									</div>
								) : (
									<div className="gov-empty">
										<h3 className="story-subheading">{t(group.emptyTitle)}</h3>
										<p className="mt-2 max-w-[55ch] text-muted-foreground">
											{t(group.emptyDescription)}
										</p>
									</div>
								)}
							</TabsContent>
						))}
					</Tabs>
				</div>
			</section>

			<section className="field-process" aria-labelledby="governance-process">
				<div className="field-wrap field-section field-process-grid">
					<h2 id="governance-process" className="field-display">
						{t('governancePage.howItWorksTitle')}
					</h2>
					<ol>
						{steps.map(([title, description], index) => (
							<li key={title}>
								<span className="field-step-number" aria-hidden="true">
									{index + 1}
								</span>
								<div>
									<h3>{t(title)}</h3>
									<p>{t(description)}</p>
								</div>
							</li>
						))}
					</ol>
				</div>
			</section>
		</>
	)
}
