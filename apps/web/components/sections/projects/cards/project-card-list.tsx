/** biome-ignore-all lint/a11y/useAriaPropsSupportedByRole:any */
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
import type { Project } from '~/lib/types/project'

interface ProjectCardListProps {
	project: Project
}

export function ProjectCardList({ project }: ProjectCardListProps) {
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

	return (
		<Link
			href={`/projects/${project.slug}`}
			className="long-list-item-compact block h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-lg"
		>
			<article className="flex h-full flex-row overflow-hidden rounded-lg border bg-card transition-colors hover:border-primary">
				<div className="relative w-1/4 min-w-[100px] max-w-[180px] overflow-hidden">
					<Image
						src={project.image || '/images/placeholder.png'}
						alt=""
						fill
						className="object-cover"
						sizes="(max-width: 768px) 100vw, 180px"
						loading="lazy"
					/>
				</div>

				{/* Content section */}
				<div className="flex min-w-0 flex-col flex-grow p-3 sm:p-4 md:p-5">
					<div className="flex flex-col gap-2 mb-2 md:flex-row md:justify-between md:items-start">
						<h3 className="field-display line-clamp-2 text-2xl leading-none md:text-3xl">
							{project.title}
						</h3>
						<div className="flex max-w-full shrink-0 flex-wrap items-center justify-end gap-1.5">
							{project.category ? (
								<CategoryBadge category={project.category} variant="display" />
							) : null}
							{project.escrowContractAddress ? <AcceptingDonationsBadge /> : null}
						</div>
					</div>

					<p className="mb-2 text-xs sm:text-sm text-muted-foreground sm:mb-3 md:mb-4 line-clamp-2">
						{project.description}
					</p>

					<div className="mt-auto space-y-2 sm:space-y-3">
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

						<div className="flex justify-between text-xs text-muted-foreground sm:text-sm tabular-nums">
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

						<div className="grid grid-cols-3 gap-1 border-t pt-2 tabular-nums sm:gap-2">
							<div className="min-w-0 break-words text-left">
								<p className="text-xs font-bold sm:text-sm">
									{new Intl.NumberFormat(language, {
										style: 'currency',
										currency: 'USD',
										maximumFractionDigits: 0,
									}).format(project.goal)}
								</p>
								<p className="text-[10px] text-muted-foreground sm:text-xs">{t('projects.goal')}</p>
							</div>
							<div className="min-w-0 break-words text-left">
								<p className="text-xs font-bold sm:text-sm">{project.investors}</p>
								<p className="text-[10px] text-muted-foreground sm:text-xs">
									{t('projects.supporters')}
								</p>
							</div>
							<div className="min-w-0 break-words text-left">
								<p className="text-xs font-bold sm:text-sm">
									{new Intl.NumberFormat(language, {
										style: 'currency',
										currency: 'USD',
										maximumFractionDigits: 0,
									}).format(project.minInvestment)}
								</p>
								<p className="text-[10px] text-muted-foreground sm:text-xs">
									{t('projects.minDonation')}
								</p>
							</div>
						</div>
						<ProjectTagList tags={project.tags} />
					</div>
				</div>
			</article>
		</Link>
	)
}
