'use client'

import { Check } from 'lucide-react'
import { useI18n } from '~/lib/i18n'
import type { getFoundationBySlug } from '~/lib/queries/foundations/get-foundation-by-slug'
import { cn } from '~/lib/utils'

type Foundation = NonNullable<Awaited<ReturnType<typeof getFoundationBySlug>>>

export function FoundationStoryImpact({
	foundation,
}: {
	foundation: Pick<Foundation, 'story' | 'impactHighlights'>
}) {
	const { t } = useI18n()
	const story = foundation.story?.trim()
	const impactHighlights = [
		...new Set(foundation.impactHighlights.map((item) => item.trim()).filter(Boolean)),
	]

	if (!story && impactHighlights.length === 0) return null

	return (
		<section
			className={cn(
				'grid items-start gap-8 lg:gap-14',
				story && impactHighlights.length > 0 && 'lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]',
			)}
			aria-label={t('foundations.storyImpactAria')}
		>
			{story ? (
				<article>
					<h2 className="field-display mb-5 text-4xl sm:text-5xl">{t('foundations.ourStory')}</h2>
					<p className="max-w-prose whitespace-pre-line text-pretty leading-relaxed text-(--field-ink)/80 sm:text-lg">
						{story}
					</p>
				</article>
			) : null}

			{impactHighlights.length > 0 ? (
				<div className="rounded-lg rounded-bl-[2rem] bg-(--field-lime) p-6 sm:p-8">
					<h2 className="field-display text-3xl sm:text-4xl">{t('foundations.ourImpact')}</h2>
					<ul className="mt-4 divide-y divide-(--field-ink)/15">
						{impactHighlights.map((highlight) => (
							<li key={highlight} className="flex items-start gap-3 py-3 last:pb-0">
								<Check className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
								<span className="leading-relaxed">{highlight}</span>
							</li>
						))}
					</ul>
				</div>
			) : null}
		</section>
	)
}
