'use client'

import Link from 'next/link'
import { useI18n } from '~/lib/i18n'

export function EmptyNews() {
	const { t } = useI18n()

	return (
		<section className="border-y py-10" aria-labelledby="empty-news-heading">
			<h2 id="empty-news-heading" className="story-subheading">
				{t('news.noArticles')}
			</h2>
			<p className="field-section-description">{t('news.emptyDescription')}</p>
			<Link className="field-button mt-5" href="/projects">
				{t('news.exploreProjects')}
			</Link>
		</section>
	)
}
