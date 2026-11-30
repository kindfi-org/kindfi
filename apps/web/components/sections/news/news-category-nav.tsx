'use client'

import Link from 'next/link'
import { useI18n } from '~/lib/i18n'
import { cn } from '~/lib/utils'
import { formatNewsCategoryLabel } from '~/lib/utils/news'

interface NewsCategoryNavProps {
	categories: string[]
	className?: string
}

export function NewsCategoryNav({ categories, className }: NewsCategoryNavProps) {
	const { t } = useI18n()

	if (categories.length === 0) return null

	return (
		<nav
			className={cn('flex flex-wrap items-center gap-2 border-b pb-5', className)}
			aria-label={t('news.browseCategories')}
		>
			<span className="mr-2 text-sm font-semibold">{t('news.browseCategories')}</span>
			{categories.map((cat) => (
				<Link
					key={cat}
					href={`/news/category/${encodeURIComponent(cat)}`}
					className="rounded-full border bg-card px-4 py-2 text-sm font-medium hover:border-primary hover:bg-accent"
				>
					{formatNewsCategoryLabel(cat)}
				</Link>
			))}
		</nav>
	)
}
