'use client'

import { useI18n } from '~/lib/i18n'
import type { getFoundationBySlug } from '~/lib/queries/foundations/get-foundation-by-slug'
import { cn } from '~/lib/utils'

type Foundation = NonNullable<Awaited<ReturnType<typeof getFoundationBySlug>>>

export function FoundationMissionVision({
	foundation,
}: {
	foundation: Pick<Foundation, 'mission' | 'vision'>
}) {
	const { t } = useI18n()
	const entries = [
		{ title: t('foundations.mission'), text: foundation.mission?.trim() },
		{ title: t('foundations.vision'), text: foundation.vision?.trim() },
	].filter(({ text }) => text)

	if (entries.length === 0) return null

	return (
		<section
			aria-label={t('foundations.missionVisionAria')}
			className={cn(
				'grid gap-8 rounded-lg bg-(--field-lilac) p-6 sm:p-9',
				entries.length === 2 && 'md:grid-cols-2 md:gap-12',
			)}
		>
			{entries.map(({ title, text }) => (
				<div key={title}>
					<h2 className="field-display mb-3 text-3xl sm:text-4xl">{title}</h2>
					<p className="max-w-prose whitespace-pre-line leading-relaxed text-(--field-ink)/80">
						{text}
					</p>
				</div>
			))}
		</section>
	)
}
