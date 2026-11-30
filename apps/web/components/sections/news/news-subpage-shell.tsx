'use client'

import { NewsCard } from '~/components/cards/news-card'
import { NewsSubpageHeader } from '~/components/sections/news/news-subpage-header'
import { useI18n } from '~/lib/i18n'
import type { NewsUpdate } from '~/lib/types/learning.types'

interface NewsSubpageShellProps {
	headingId: string
	title: string
	articles: NewsUpdate[]
	showCategory?: boolean
	variant: 'category' | 'tag'
}

export function NewsSubpageShell({
	headingId,
	title,
	articles,
	showCategory = true,
	variant,
}: NewsSubpageShellProps) {
	const { t } = useI18n()

	const subtitleKey =
		articles.length === 1
			? variant === 'category'
				? 'news.categoryArticlesOne'
				: 'news.tagArticlesOne'
			: variant === 'category'
				? 'news.categoryArticlesMany'
				: 'news.tagArticlesMany'
	const subtitle = t(subtitleKey).replace('{count}', String(articles.length))

	return (
		<>
			<section className="field-masthead field-masthead-lilac" aria-labelledby={headingId}>
				<div className="field-wrap field-section">
					<NewsSubpageHeader id={headingId} title={title} subtitle={subtitle} />
				</div>
			</section>
			<div className="field-wrap field-section">
				<ul className="news-grid">
					{articles.map((update) => (
						<li key={update.slug}>
							<NewsCard update={update} showCategory={showCategory} />
						</li>
					))}
				</ul>
			</div>
		</>
	)
}
