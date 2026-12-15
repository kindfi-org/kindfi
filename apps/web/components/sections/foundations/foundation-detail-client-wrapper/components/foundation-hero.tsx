'use client'

import { ArrowDown, ArrowUpRight, Building2, Settings2 } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useState } from 'react'
import { useI18n } from '~/lib/i18n'
import type { getFoundationBySlug } from '~/lib/queries/foundations/get-foundation-by-slug'
import { cn } from '~/lib/utils'
import { SocialShareButtons } from './social-share-buttons'

type Foundation = NonNullable<Awaited<ReturnType<typeof getFoundationBySlug>>>

interface FoundationHeroProps {
	foundation: Foundation
	slug: string
	yearFounded: number | null
	formattedDonations: string
	shareUrl: string
	isFounder: boolean
	hasCampaigns: boolean
	featuredCampaign?: Pick<Foundation['campaigns'][number], 'title' | 'imageUrl'> & { slug: string }
}

export function FoundationHero({
	foundation,
	slug,
	yearFounded,
	formattedDonations,
	shareUrl,
	isFounder,
	hasCampaigns,
	featuredCampaign,
}: FoundationHeroProps) {
	const { t } = useI18n()
	const [failedCover, setFailedCover] = useState<string>()
	const [failedCampaignImage, setFailedCampaignImage] = useState<string>()
	const [failedLogo, setFailedLogo] = useState<string>()
	const cover = foundation.coverImageUrl?.trim()
	const useCover = Boolean(cover && cover !== failedCover)
	const image = useCover ? cover : featuredCampaign?.imageUrl?.trim()
	const showImage = Boolean(image && (useCover || image !== failedCampaignImage))
	const logo = foundation.logoUrl?.trim()
	const stats = [
		{ label: t('foundations.raised'), value: formattedDonations },
		{
			label: t('foundations.statActiveCampaigns'),
			value: foundation.campaigns.filter(({ slug, status }) => slug && status === 'active').length,
		},
		{ label: t('foundations.completed'), value: foundation.totalCampaignsCompleted },
		{ label: t('foundations.founded'), value: yearFounded },
	]

	return (
		<section aria-labelledby="foundation-hero-title">
			<div
				className={cn(
					'grid items-center gap-8 pb-8 pt-4 sm:pb-12 lg:gap-14',
					showImage && 'lg:grid-cols-2',
				)}
			>
				<div className="min-w-0">
					<div className="relative mb-5 grid size-16 place-items-center overflow-hidden rounded-lg border border-(--field-line) bg-white sm:size-20">
						{logo && logo !== failedLogo ? (
							<Image
								src={logo}
								alt=""
								fill
								sizes="(max-width: 439px) 64px, 80px"
								className="object-contain p-1.5"
								onError={() => setFailedLogo(logo)}
							/>
						) : (
							<Building2 className="size-7 text-(--field-plum)" aria-hidden="true" />
						)}
					</div>
					<h1
						id="foundation-hero-title"
						className="field-display max-w-[19ch] wrap-break-word text-[clamp(3rem,6vw,6.25rem)]"
					>
						{foundation.name}
					</h1>
					{foundation.description ? (
						<p className="mt-5 max-w-prose whitespace-pre-line text-pretty leading-relaxed text-(--field-ink)/80 sm:text-lg">
							{foundation.description}
						</p>
					) : null}
					{hasCampaigns || isFounder ? (
						<div className="field-actions mt-6">
							{hasCampaigns ? (
								<a href="#foundation-campaigns" className="field-button">
									{t('foundations.viewCampaigns')}
									<ArrowDown className="size-4" aria-hidden="true" />
								</a>
							) : null}
							{isFounder ? (
								<Link
									href={`/foundations/${slug}/manage`}
									className="field-button field-button-outline"
								>
									<Settings2 className="size-4" aria-hidden="true" />
									{t('foundations.manageFoundation')}
								</Link>
							) : null}
						</div>
					) : null}
				</div>

				{image && showImage ? (
					<figure className="field-hero-figure">
						<div className="relative aspect-[4/3]">
							<Image
								src={image}
								alt=""
								fill
								sizes="(max-width: 1079px) 94vw, (max-width: 1472px) 46vw, 650px"
								className="object-cover"
								preload
								onError={() => (useCover ? setFailedCover(image) : setFailedCampaignImage(image))}
							/>
						</div>
						{!useCover && featuredCampaign ? (
							<figcaption>
								<Link
									className="field-text-link min-h-8"
									href={`/projects/${featuredCampaign.slug}`}
								>
									{featuredCampaign.title}
									<ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />
								</Link>
							</figcaption>
						) : null}
					</figure>
				) : null}
			</div>

			<dl
				aria-label={t('foundations.detailStatsAria')}
				className={cn(
					'grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-(--field-line) bg-(--field-line)',
					yearFounded === null ? 'sm:grid-cols-3' : 'sm:grid-cols-4',
				)}
			>
				{stats.map(({ label, value }) =>
					value === null ? null : (
						<div
							key={label}
							className="min-w-0 bg-[#edf1cf] px-4 py-4 last:nth-3:col-span-2 sm:px-6 sm:last:nth-3:col-auto"
						>
							<dt className="text-sm font-medium text-(--field-ink)/75">{label}</dt>
							<dd className="mt-1 wrap-break-word font-(family-name:--field-serif) text-3xl leading-none tabular-nums sm:text-4xl">
								{value}
							</dd>
						</div>
					),
				)}
			</dl>
			<div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2">
				<p className="text-sm font-semibold">{t('foundations.share')}</p>
				<SocialShareButtons
					url={shareUrl}
					title={foundation.name}
					description={foundation.description}
				/>
			</div>
		</section>
	)
}
