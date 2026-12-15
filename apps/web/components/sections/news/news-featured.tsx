'use client'

import { ArrowUpRight } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useI18n } from '~/lib/i18n'
import type { MdxPost } from '~/lib/mdx'
import { formatDate } from '~/lib/utils/date-utils'
import { formatNewsCategoryLabel } from '~/lib/utils/news'

export function NewsFeatured({ post }: { post: MdxPost }) {
	const { t } = useI18n()

	return (
		<article className="news-feature" aria-labelledby="news-feature-title">
			<div className="news-feature-copy">
				<p className="text-sm font-semibold">{t('news.featuredLatest')}</p>
				<h2 id="news-feature-title" className="field-display my-4 text-4xl md:text-6xl">
					<Link href={`/news/${post.slug}`} className="news-feature-link">
						{post.title}
					</Link>
				</h2>
				<p className="max-w-[43ch] leading-relaxed">{post.description}</p>
				<p className="mt-5 flex flex-wrap gap-x-4 gap-y-1 text-sm">
					<time dateTime={post.date}>{formatDate(post.date)}</time>
					{post.category ? <span>{formatNewsCategoryLabel(post.category)}</span> : null}
				</p>
				<p className="mt-5 flex items-center gap-2 text-sm font-bold" aria-hidden="true">
					{t('news.readArticle')} <ArrowUpRight size={17} />
				</p>
			</div>
			{post.image ? (
				<div className="news-feature-image">
					<Image
						src={post.image}
						alt=""
						fill
						className="object-cover"
						sizes="(max-width: 760px) 100vw, 48vw"
					/>
				</div>
			) : null}
		</article>
	)
}
