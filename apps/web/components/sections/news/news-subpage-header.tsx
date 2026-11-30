'use client'

import { ChevronLeft } from 'lucide-react'
import Link from 'next/link'
import { useI18n } from '~/lib/i18n'

interface NewsSubpageHeaderProps {
	id: string
	title: string
	subtitle: string
}

export function NewsSubpageHeader({ id, title, subtitle }: NewsSubpageHeaderProps) {
	const { t } = useI18n()

	return (
		<>
			<Link href="/news" className="field-text-link mb-4">
				<ChevronLeft className="h-4 w-4 shrink-0" aria-hidden />
				{t('news.allNews')}
			</Link>

			<header>
				<h1 id={id} className="field-display">
					{title}
				</h1>
				<p className="field-section-description">{subtitle}</p>
			</header>
		</>
	)
}
