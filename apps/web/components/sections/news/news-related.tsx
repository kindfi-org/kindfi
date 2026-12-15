'use client'

import { NewsCard } from '~/components/cards/news-card'
import { useI18n } from '~/lib/i18n'
import type { MdxPost } from '~/lib/mdx'
import { mapPostToNewsUpdate } from '~/lib/utils/news'

interface NewsRelatedProps {
	posts: MdxPost[]
}

export function NewsRelated({ posts }: NewsRelatedProps) {
	const { t } = useI18n()

	if (posts.length === 0) return null

	return (
		<section className="border-t bg-[var(--field-paper)]" aria-labelledby="news-related-heading">
			<div className="field-wrap field-section">
				<div className="mb-6">
					<h2 id="news-related-heading" className="field-display text-4xl md:text-6xl">
						{t('news.relatedTitle')}
					</h2>
					<p className="mt-2 text-muted-foreground">{t('news.relatedSubtitle')}</p>
				</div>
				<ul className="news-grid">
					{posts.map((post, index) => (
						<li key={post.slug} className="min-w-0">
							<NewsCard update={mapPostToNewsUpdate(post, index)} showCategory />
						</li>
					))}
				</ul>
			</div>
		</section>
	)
}
