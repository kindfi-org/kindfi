'use client'

import { ChevronLeft } from 'lucide-react'
import Link from 'next/link'
import { useI18n } from '~/lib/i18n'

export function FoundationBreadcrumb() {
	const { t } = useI18n()

	return (
		<nav aria-label="Breadcrumb">
			<Link href="/foundations" className="field-text-link mb-3">
				<ChevronLeft className="h-4 w-4 shrink-0" aria-hidden />
				{t('foundations.allFoundations')}
			</Link>
		</nav>
	)
}
