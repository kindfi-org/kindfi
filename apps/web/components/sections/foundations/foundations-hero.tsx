'use client'

import { useSupabaseQuery } from '@packages/lib/hooks'
import Link from 'next/link'
import { FieldMasthead } from '~/components/shared/field-masthead'
import { useI18n } from '~/lib/i18n'
import {
	type FoundationListSortSlug,
	getAllFoundations,
} from '~/lib/queries/foundations/get-all-foundations'

export function FoundationsHero({ sortSlug }: { sortSlug: FoundationListSortSlug }) {
	const { t, language } = useI18n()
	const { data: foundations } = useSupabaseQuery(
		'foundations',
		(client) => getAllFoundations(client, sortSlug, undefined, { viewerLocale: language }),
		{ additionalKeyValues: [sortSlug, language] },
	)
	const totalRaised = foundations?.reduce(
		(sum, foundation) => sum + foundation.totalDonationsReceived,
		0,
	)
	const formattedRaised =
		totalRaised === undefined
			? null
			: new Intl.NumberFormat(language, {
					style: 'currency',
					currency: 'USD',
					notation: 'compact',
					maximumFractionDigits: 1,
				}).format(totalRaised)

	return (
		<FieldMasthead
			id="foundations-page-title"
			title={`${t('foundations.pageTitle')} ${t('foundations.pageTitleHighlight')}`}
			description={t('foundations.pageSubtitle')}
			tone="lime"
			action={
				<Link href="/create-foundation" className="field-button">
					{t('foundations.createFoundation')}
				</Link>
			}
			statsLabel={t('foundations.statsAriaLabel')}
			stats={[
				{ label: t('foundations.statListed'), value: foundations?.length ?? null },
				{
					label: t('foundations.statActiveCampaigns'),
					value:
						foundations?.reduce((sum, foundation) => sum + foundation.totalCampaignsOpen, 0) ??
						null,
				},
				{ label: t('foundations.statTotalRaised'), value: formattedRaised },
			]}
		/>
	)
}
