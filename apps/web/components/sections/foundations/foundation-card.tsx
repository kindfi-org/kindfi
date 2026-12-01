'use client'

import { ArrowRight, Building2, Calendar, Globe, Heart } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { memo } from 'react'
import { useI18n } from '~/lib/i18n'
import { getSocialIcon } from '~/lib/icons/social-icons'
import { cn } from '~/lib/utils'

interface FoundationCardProps {
	foundation: {
		id: string
		name: string
		slug: string
		description: string
		story?: string | null
		impactHighlights?: string[]
		logoUrl: string | null
		coverImageUrl: string | null
		foundedYear: number
		websiteUrl: string | null
		socialLinks: Record<string, string>
		totalDonationsReceived: number
		totalCampaignsCompleted: number
		totalCampaignsOpen: number
		founder: {
			id: string
			displayName: string | null
			imageUrl: string | null
			slug: string | null
		} | null
	}
}

const FoundationCardComponent = ({ foundation }: FoundationCardProps) => {
	const { t } = useI18n()
	const yearFounded = foundation.foundedYear > 0 ? foundation.foundedYear : null
	const cardSummary = foundation.story?.trim() || foundation.description
	const impactCount =
		foundation.impactHighlights?.filter((item) => item.trim().length > 0).length ?? 0
	const hasActiveCampaigns = foundation.totalCampaignsOpen > 0
	const hasSocialLinks =
		foundation.websiteUrl != null ||
		(foundation.socialLinks != null && Object.keys(foundation.socialLinks).length > 0)

	return (
		<article className="group relative flex h-full flex-col rounded-lg border border-(--field-line) bg-white text-(--field-ink) transition-colors hover:border-(--field-plum)">
			<Link
				href={`/foundations/${foundation.slug}`}
				className="absolute inset-0 rounded-lg"
				aria-label={`${t('foundations.exploreFoundation')}: ${foundation.name}`}
			/>
			<div
				className={cn(
					'pointer-events-none relative overflow-hidden rounded-t-lg bg-(--field-lilac)',
					foundation.coverImageUrl ? 'h-36' : 'h-24',
				)}
			>
				{foundation.coverImageUrl ? (
					<Image
						src={foundation.coverImageUrl}
						alt=""
						fill
						className="object-cover"
						sizes="(max-width: 719px) 94vw, (max-width: 1439px) 46vw, 370px"
					/>
				) : null}
				{hasActiveCampaigns ? (
					<span className="absolute right-4 top-4 rounded-md bg-(--field-lime) px-2.5 py-1.5 text-xs font-semibold">
						{t('foundations.statActiveCampaigns')}
					</span>
				) : null}
			</div>

			<div className="pointer-events-none relative flex flex-grow flex-col p-6">
				<div className="relative -mt-16 mb-4 grid size-20 place-items-center overflow-hidden rounded-lg border border-(--field-line) bg-white">
					{foundation.logoUrl ? (
						<Image
							src={foundation.logoUrl}
							alt=""
							fill
							sizes="80px"
							className="object-contain p-1.5"
						/>
					) : (
						<Building2 className="size-7 text-(--field-plum)" aria-hidden="true" />
					)}
				</div>

				<h3 className="field-display mb-2 line-clamp-2 text-[2rem] group-hover:underline group-hover:underline-offset-4">
					{foundation.name}
				</h3>

				<p className="mb-2 line-clamp-2 min-w-0 text-sm leading-relaxed text-muted-foreground">
					{cardSummary}
				</p>

				{impactCount > 0 ? (
					<p className="mb-5 text-xs font-medium text-(--field-plum)">
						{t('foundations.impactHighlightsCount').replace('{count}', String(impactCount))}
					</p>
				) : (
					<div className="mb-6" />
				)}

				<div
					className={cn(
						'mb-5 grid gap-4 border-y border-(--field-line) py-4',
						yearFounded != null ? 'grid-cols-3' : 'grid-cols-2',
					)}
				>
					{yearFounded != null ? (
						<div className="text-center">
							<div className="mb-1 flex items-center justify-center gap-1 text-primary">
								<Calendar className="h-4 w-4" aria-hidden="true" />
							</div>
							<p className="text-lg font-bold tabular-nums text-slate-900">{yearFounded}</p>
							<p className="text-xs text-muted-foreground">{t('foundations.founded')}</p>
						</div>
					) : null}
					<div className="text-center">
						<div className="mb-1 flex items-center justify-center gap-1 text-primary">
							<Building2 className="h-4 w-4" aria-hidden="true" />
						</div>
						<p className="text-lg font-bold tabular-nums text-slate-900">
							{foundation.totalCampaignsCompleted}
						</p>
						<p className="text-xs text-muted-foreground">{t('foundations.completed')}</p>
					</div>
					<div className="text-center">
						<div className="mb-1 flex items-center justify-center gap-1 text-primary">
							<Heart className="h-4 w-4" aria-hidden="true" />
						</div>
						<p className="text-lg font-bold tabular-nums text-slate-900">
							{new Intl.NumberFormat('en-US', {
								style: 'currency',
								currency: 'USD',
								minimumFractionDigits: 0,
								maximumFractionDigits: 0,
							}).format(foundation.totalDonationsReceived)}
						</p>
						<p className="text-xs text-muted-foreground">{t('foundations.raised')}</p>
					</div>
				</div>

				{hasSocialLinks ? (
					<div className="relative z-10 mb-4 flex flex-wrap items-center gap-2">
						{foundation.websiteUrl ? (
							<a
								href={foundation.websiteUrl}
								target="_blank"
								rel="noopener noreferrer"
								className="pointer-events-auto relative z-10 rounded-lg border border-slate-200 bg-white p-2 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
								aria-label={t('foundations.visitWebsite')}
							>
								<Globe className="h-4 w-4 text-primary" aria-hidden="true" />
							</a>
						) : null}
						{foundation.socialLinks != null
							? Object.entries(foundation.socialLinks).map(([platform, url]) => {
									const Icon = getSocialIcon(platform)
									return (
										<a
											key={platform}
											href={url}
											target="_blank"
											rel="noopener noreferrer"
											className="pointer-events-auto relative z-10 rounded-lg border border-slate-200 bg-white p-2 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
											aria-label={t('foundations.visitPlatform').replace('{platform}', platform)}
										>
											<Icon className="h-4 w-4 text-primary" aria-hidden="true" />
										</a>
									)
								})
							: null}
					</div>
				) : null}

				{foundation.founder ? (
					<div className="flex items-center gap-3">
						{foundation.founder.imageUrl ? (
							<div className="relative h-8 w-8 flex-shrink-0 overflow-hidden rounded-full ring-2 ring-slate-200">
								<Image
									src={foundation.founder.imageUrl}
									alt=""
									fill
									className="object-cover"
									sizes="32px"
								/>
							</div>
						) : (
							<div className="h-8 w-8 flex-shrink-0 rounded-full bg-slate-100" />
						)}
						<div className="min-w-0 flex-1">
							<p className="text-xs text-muted-foreground">{t('foundations.foundedBy')}</p>
							{foundation.founder.slug ? (
								<Link
									href={`/u/${foundation.founder.slug}`}
									className="pointer-events-auto relative z-10 line-clamp-1 rounded text-sm font-semibold text-slate-900 transition-colors hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
								>
									{foundation.founder.displayName ?? 'Anonymous'}
								</Link>
							) : (
								<p className="line-clamp-1 text-sm font-semibold text-slate-900">
									{foundation.founder.displayName ?? 'Anonymous'}
								</p>
							)}
						</div>
					</div>
				) : null}
				<div
					className="mt-auto flex items-center justify-between gap-2 pt-4 text-sm font-semibold text-(--field-plum)"
					aria-hidden="true"
				>
					{t('foundations.exploreFoundation')}
					<ArrowRight className="size-4 shrink-0" />
				</div>
			</div>
		</article>
	)
}

export const FoundationCard = memo(FoundationCardComponent)
