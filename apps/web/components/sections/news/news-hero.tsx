'use client'

import { Rss } from 'lucide-react'
import Link from 'next/link'
import { FieldMasthead } from '~/components/shared/field-masthead'
import { useI18n } from '~/lib/i18n'
import { formatDate } from '~/lib/utils/date-utils'

interface NewsHeroProps {
	articleCount: number
	categoryCount: number
	latestDate?: string
}

export function NewsHero({ articleCount, categoryCount, latestDate }: NewsHeroProps) {
	const { t } = useI18n()

	return (
		<FieldMasthead
			id="news-page-title"
			title={`${t('news.pageTitle')} ${t('news.pageTitleHighlight')}`}
			description={t('news.pageSubtitle')}
			action={
				<Link href="/news/rss" className="field-button field-button-outline">
					<Rss size={16} aria-hidden /> {t('news.rssFeed')}
				</Link>
			}
			statsLabel={t('news.statsAriaLabel')}
			stats={[
				{ label: t('news.statArticles'), value: articleCount },
				{ label: t('news.statCategories'), value: categoryCount },
				{ label: t('news.statLatest'), value: latestDate ? formatDate(latestDate) : null },
			]}
		/>
	)
}
