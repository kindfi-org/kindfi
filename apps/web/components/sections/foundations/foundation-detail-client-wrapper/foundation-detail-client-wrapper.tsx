'use client'

import { useReducedMotion } from 'framer-motion'
import { SITE_URL } from '~/lib/seo/structured-data'
import { FoundationBreadcrumb } from './components/foundation-breadcrumb'
import { FoundationCampaigns } from './components/foundation-campaigns'
import { FoundationDetailSkeleton } from './components/foundation-detail-skeleton'
import {
	FoundationConnectCard,
	FoundationFounderCard,
} from './components/foundation-founder-connect'
import { FoundationHero } from './components/foundation-hero'
import { FoundationMilestones } from './components/foundation-milestones'
import { FoundationMissionVision } from './components/foundation-mission-vision'
import { FoundationNotFound } from './components/foundation-not-found'
import { FoundationStoryImpact } from './components/foundation-story-impact'
import { FoundationTeamSection } from './components/foundation-team-section'
import { useFoundationDetail } from './hooks/use-foundation-detail'

interface FoundationDetailClientWrapperProps {
	slug: string
}

export function FoundationDetailClientWrapper({ slug }: FoundationDetailClientWrapperProps) {
	const shouldReduceMotion = useReducedMotion()
	const {
		foundation,
		isLoading,
		error,
		yearFounded,
		formattedDonations,
		campaignsWithSlug,
		isFounder,
	} = useFoundationDetail(slug)

	if (isLoading) {
		return <FoundationDetailSkeleton />
	}

	if (error || !foundation) {
		return (
			<div className="field-wrap py-12">
				<FoundationNotFound />
			</div>
		)
	}

	const featuredCampaign = campaignsWithSlug.find(
		(campaign) => campaign.status === 'active' && campaign.imageUrl?.trim(),
	)

	return (
		<>
			<div className="border-b border-(--field-line) bg-(--field-paper)">
				<div className="field-wrap py-6 sm:py-9">
					<FoundationBreadcrumb />
					<FoundationHero
						foundation={foundation}
						slug={slug}
						yearFounded={yearFounded}
						formattedDonations={formattedDonations}
						shareUrl={`${SITE_URL}/foundations/${slug}`}
						isFounder={isFounder}
						hasCampaigns={campaignsWithSlug.length > 0}
						featuredCampaign={featuredCampaign}
					/>
				</div>
			</div>

			<div className="field-wrap space-y-12 py-12 sm:space-y-16 sm:py-16">
				<FoundationCampaigns campaigns={campaignsWithSlug} />
				<FoundationStoryImpact foundation={foundation} />
				<FoundationMissionVision foundation={foundation} />

				{foundation.milestones && foundation.milestones.length > 0 ? (
					<FoundationMilestones
						milestones={foundation.milestones}
						shouldReduceMotion={shouldReduceMotion}
					/>
				) : null}

				<FoundationTeamSection slug={slug} shouldReduceMotion={shouldReduceMotion} />

				<div className="grid gap-6 md:grid-cols-[repeat(auto-fit,minmax(16rem,1fr))] empty:hidden">
					{foundation.founder ? (
						<FoundationFounderCard
							founder={foundation.founder}
							shouldReduceMotion={shouldReduceMotion}
						/>
					) : null}

					<FoundationConnectCard
						websiteUrl={foundation.websiteUrl}
						socialLinks={foundation.socialLinks}
						shouldReduceMotion={shouldReduceMotion}
					/>
				</div>
			</div>
		</>
	)
}
