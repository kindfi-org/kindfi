'use client'

import Link from 'next/link'
import { FieldMasthead } from '~/components/shared/field-masthead'
import { useI18n } from '~/lib/i18n'

export default function Custom404() {
	const { t } = useI18n()

	return (
		<FieldMasthead
			id="not-found-title"
			title={t('common.pageNotFound')}
			description={t('common.pageNotFoundDescription')}
			tone="lilac"
			action={
				<>
					<Link href="/projects" className="field-button">
						{t('home.launchBrowse')}
					</Link>
					<Link href="/" className="field-button field-button-outline">
						{t('nav.home')}
					</Link>
				</>
			}
		/>
	)
}
