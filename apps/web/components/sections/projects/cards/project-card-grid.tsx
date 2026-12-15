/** biome-ignore-all lint/a11y/useAriaPropsSupportedByRole: any */
'use client'

import Image from 'next/image'
import Link from 'next/link'
import {
	AcceptingDonationsBadge,
	CategoryBadge,
	ProjectTagList,
	ReleasedProgressBar,
} from '~/components/sections/projects/shared'
import { useProjectFundingDisplay } from '~/hooks/projects/use-project-funding-display'
import { useProjectReleasedDisplay } from '~/hooks/projects/use-project-released-display'
import { useI18n } from '~/lib/i18n'
import {
	DEFAULT_PROJECT_THUMBNAIL_LOADING,
	type ProjectThumbnailLoading,
	resolveProjectThumbnailImageProps,
} from '~/lib/projects/project-thumbnail-loading'
import type { Project } from '~/lib/types/project'

interface ProjectCardGridProps {
	project: Project
	/**
	 * Loading policy for the thumbnail, decided by the page. Omit it to keep the
	 * image lazy, which never preloads.
	 */
	thumbnailLoading?: ProjectThumbnailLoading
}

export function ProjectCardGrid({
	project,
	thumbnailLoading = DEFAULT_PROJECT_THUMBNAIL_LOADING,
}: ProjectCardGridProps) {
	const thumbnailImageProps = resolveProjectThumbnailImageProps(thumbnailLoading)
	const { t, language } = useI18n()
	const { displayRaised, progressPercent, formatCurrency } = useProjectFundingDisplay({
		escrowContractAddress: project.escrowContractAddress,
		escrowType: project.escrowType,
		goal: project.goal,
		raised: project.raised,
	})

	const { displayReleased, releasedProgressPercent } = useProjectReleasedDisplay({
		escrowContractAddress: project.escrowContractAddress,
		escrowType: project.escrowType,
		goal: project.goal,
		dbReleasedAmount: project.releasedAmount,
	})

	const progressPercentage = progressPercent
	const isLoadingProgress = progressPercentage === null
	const barProgressPercent = progressPercentage ?? 0

	const imageSrc = project.image || '/images/placeholder.png'

	return (
		<Link
			href={`/projects/${project.slug}`}
			className="long-list-item block h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-xl"
		>
			<article className="group relative flex h-full flex-col overflow-hidden rounded-lg border bg-card transition-colors hover:border-primary">
				<div className="relative aspect-[1.75] overflow-hidden bg-muted">
					<Image
						src={imageSrc}
						alt=""
						fill
						className="object-cover"
						sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
						{...thumbnailImageProps}
					/>
					<div className="absolute top-3 left-3 right-3 flex max-w-full flex-wrap items-center gap-1.5 drop-shadow">
						{project.category ? (
							<CategoryBadge category={project.category} variant="display" />
						) : null}
						{project.escrowContractAddress ? <AcceptingDonationsBadge /> : null}
					</div>
				</div>

				<div className="p-5 flex flex-col flex-grow">
					<h3 className="field-display mb-2 line-clamp-2 text-[2rem] leading-[.98]">
						{project.title}
					</h3>
					<p className="text-muted-foreground mb-4 text-sm line-clamp-2">{project.description}</p>

					<div
						className="w-full bg-muted rounded-full h-1.5 sm:h-2"
						role="progressbar"
						aria-valuenow={barProgressPercent}
						aria-valuemin={0}
						aria-valuemax={100}
						aria-busy={isLoadingProgress}
						aria-label={
							isLoadingProgress ? 'Loading funding progress' : `${barProgressPercent}% funded`
						}
					>
						<div
							className="h-full rounded-full gradient-progress"
							style={{ width: `${barProgressPercent}%` }}
						/>
					</div>

					<div className="flex justify-between text-sm text-muted-foreground mb-3 tabular-nums">
						<span>
							{displayRaised === null
								? '…'
								: formatCurrency(displayRaised, { maximumFractionDigits: 0 })}{' '}
							{t('projects.raised').toLowerCase()}
						</span>
						<span>{isLoadingProgress ? '…' : `${barProgressPercent}%`}</span>
					</div>

					<ReleasedProgressBar
						releasedAmount={displayReleased}
						progressPercentage={releasedProgressPercent}
						className="mt-2"
					/>

					<div className="mb-3 grid grid-cols-3 gap-2 border-t pt-3 tabular-nums">
						<div className="min-w-0 break-words text-left">
							<p className="font-bold">
								{new Intl.NumberFormat(language, {
									style: 'currency',
									currency: 'USD',
									maximumFractionDigits: 0,
								}).format(project.goal)}
							</p>
							<p className="text-xs text-muted-foreground">{t('projects.goal')}</p>
						</div>
						<div className="min-w-0 break-words text-left">
							<p className="font-bold">{project.investors}</p>
							<p className="text-xs text-muted-foreground">{t('projects.supporters')}</p>
						</div>
						<div className="min-w-0 break-words text-left">
							<p className="font-bold">
								{new Intl.NumberFormat(language, {
									style: 'currency',
									currency: 'USD',
									maximumFractionDigits: 0,
								}).format(project.minInvestment)}
							</p>
							<p className="text-xs text-muted-foreground">{t('projects.minDonation')}</p>
						</div>
					</div>

					<ProjectTagList tags={project.tags} className="mt-auto pt-1" />
				</div>
			</article>
		</Link>
	)
}
