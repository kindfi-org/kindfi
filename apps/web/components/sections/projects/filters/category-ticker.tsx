'use client'

import type { Tables } from '@services/supabase'
import { X } from 'lucide-react'
import { Button } from '~/components/base/button'
import { CategoryBadge } from '~/components/sections/projects/shared'
import { useI18n } from '~/lib/i18n'
import { cn } from '~/lib/utils'

interface CategoryTickerProps {
	categories: Tables<'categories'>[]
	selectedCategories: string[]
	onCategoryToggle: (categorySlug: string) => void
	onResetCategories: () => void
	isLoading?: boolean
	className?: string
}

export function CategoryTicker({
	categories,
	selectedCategories,
	onCategoryToggle,
	onResetCategories,
	isLoading = false,
	className,
}: CategoryTickerProps) {
	const { t } = useI18n()
	const filterableCategories = categories.filter((category) => category.slug)

	return (
		<fieldset className={cn('my-8 min-w-0 border-b pb-5', className)}>
			<legend className="mb-3 px-0 text-sm font-semibold">{t('projects.filterByCategory')}</legend>
			{isLoading ? (
				<div className="flex flex-wrap gap-2" aria-hidden="true">
					{['first', 'second', 'third'].map((key) => (
						<span key={key} className="h-8 w-24 rounded-full bg-muted" />
					))}
				</div>
			) : filterableCategories.length === 0 ? (
				<p className="text-sm text-muted-foreground">{t('projects.noCategories')}</p>
			) : (
				<div className="flex flex-wrap items-center gap-2">
					{filterableCategories.map((category) => {
						const slug = category.slug
						if (!slug) return null

						return (
							<CategoryBadge
								key={category.id}
								category={category}
								selected={selectedCategories.includes(slug)}
								onClick={() => onCategoryToggle(slug)}
							/>
						)
					})}
					{selectedCategories.length > 0 ? (
						<Button variant="ghost" size="sm" onClick={onResetCategories}>
							<X size={16} aria-hidden />
							{t('projects.clearCategories')}
						</Button>
					) : null}
				</div>
			)}
		</fieldset>
	)
}
