import { ArrowUpRight } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import type { NewsUpdate } from '~/lib/types/learning.types'
import { formatDate } from '~/lib/utils/date-utils'
import { formatNewsCategoryLabel } from '~/lib/utils/news'

export function NewsCard({
	update,
	showCategory = false,
}: {
	update: NewsUpdate
	showCategory?: boolean
}) {
	return (
		<article className="news-card">
			{update.image ? (
				<div className="relative aspect-video overflow-hidden rounded-md bg-accent">
					<Image
						src={update.image}
						alt=""
						fill
						className="object-cover"
						sizes="(max-width: 760px) 100vw, (max-width: 1080px) 48vw, 30vw"
					/>
				</div>
			) : null}
			<div className="py-4">
				<p className="mb-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
					<time dateTime={update.date}>{formatDate(update.date)}</time>
					{showCategory && update.category ? (
						<span>{formatNewsCategoryLabel(update.category)}</span>
					) : null}
				</p>
				<h3 className="story-subheading">
					<Link href={`/news/${update.slug}`} className="news-card-link">
						<span>{update.title}</span>
						<ArrowUpRight className="size-5 shrink-0" aria-hidden="true" />
					</Link>
				</h3>
				<p className="mt-3 line-clamp-3 text-sm leading-relaxed text-muted-foreground">
					{update.description}
				</p>
			</div>
		</article>
	)
}
