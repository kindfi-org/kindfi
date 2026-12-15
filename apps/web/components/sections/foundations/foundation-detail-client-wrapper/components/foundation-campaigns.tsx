'use client'

import { ArrowUpRight, Users } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useI18n } from '~/lib/i18n'
import type { getFoundationBySlug } from '~/lib/queries/foundations/get-foundation-by-slug'
import { cn } from '~/lib/utils'

type Foundation = NonNullable<Awaited<ReturnType<typeof getFoundationBySlug>>>
type CampaignWithSlug = Foundation['campaigns'][number] & { slug: string }

export function FoundationCampaigns({ campaigns }: { campaigns: CampaignWithSlug[] }) {
	const { t, language } = useI18n()

	if (campaigns.length === 0) return null

	const currency = new Intl.NumberFormat(language, {
		style: 'currency',
		currency: 'USD',
		maximumFractionDigits: 0,
	})

	return (
		<section
			id="foundation-campaigns"
			className="scroll-mt-24"
			aria-labelledby="foundation-campaigns-heading"
		>
			<div className="mb-6 flex flex-wrap items-baseline justify-between gap-3 border-b border-(--field-line) pb-4">
				<h2 id="foundation-campaigns-heading" className="field-display text-4xl sm:text-5xl">
					{t('foundations.campaigns')}
				</h2>
				<p className="text-sm text-(--field-ink)/75">
					{t(
						campaigns.length === 1
							? 'foundations.campaignsCountOne'
							: 'foundations.campaignsCountMany',
					).replace('{count}', String(campaigns.length))}
				</p>
			</div>

			<div className={cn('grid gap-5 sm:grid-cols-2', campaigns.length > 2 && 'lg:grid-cols-3')}>
				{campaigns.map((campaign) => (
					<Link
						key={campaign.id}
						href={`/projects/${campaign.slug}`}
						className="group flex min-w-0 flex-col overflow-hidden rounded-lg border border-(--field-line) bg-(--field-paper) transition-colors hover:border-(--field-plum)"
					>
						{campaign.imageUrl?.trim() ? (
							<div className="relative aspect-[16/9] bg-(--field-lilac)">
								<Image
									src={campaign.imageUrl.trim()}
									alt=""
									fill
									sizes={
										campaigns.length > 2
											? '(max-width: 439px) 94vw, (max-width: 1079px) 46vw, (max-width: 1472px) 30vw, 430px'
											: '(max-width: 439px) 94vw, (max-width: 1472px) 46vw, 650px'
									}
									className="object-cover"
								/>
							</div>
						) : null}

						<div className="flex flex-1 flex-col p-5 sm:p-6">
							<div className="flex items-start justify-between gap-3">
								<h3 className="field-display wrap-break-word text-3xl group-hover:underline group-hover:underline-offset-4">
									{campaign.title}
								</h3>
								<ArrowUpRight
									aria-hidden="true"
									className="mt-1 size-5 shrink-0 text-(--field-plum)"
								/>
							</div>
							{campaign.description ? (
								<p className="mt-3 line-clamp-2 text-sm leading-relaxed text-(--field-ink)/75">
									{campaign.description}
								</p>
							) : null}
							<div className="mt-auto pt-6">
								<p className="flex flex-wrap items-baseline gap-x-2 text-sm tabular-nums text-(--field-ink)/80">
									<strong className="text-lg text-(--field-ink)">
										{currency.format(campaign.raised)}
									</strong>
									{t('foundations.ofGoal').replace('{goal}', currency.format(campaign.goal))}
								</p>
								<progress
									className="my-2 block h-2 w-full overflow-hidden rounded-full [&::-moz-progress-bar]:bg-(--field-plum) [&::-webkit-progress-bar]:bg-(--field-lilac) [&::-webkit-progress-value]:bg-(--field-plum)"
									aria-label={t('foundations.raised')}
									value={Math.max(0, Math.min(100, campaign.percentageComplete))}
									max={100}
								/>
								<p className="mt-3 flex items-center gap-2 text-sm text-(--field-ink)/75">
									<Users className="size-4 shrink-0" aria-hidden="true" />
									{t('foundations.supportersCount').replace('{count}', String(campaign.investors))}
								</p>
							</div>
						</div>
					</Link>
				))}
			</div>
		</section>
	)
}
