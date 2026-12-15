'use client'

import { FieldMasthead } from '~/components/shared/field-masthead'
import { useI18n } from '~/lib/i18n'

export function TutorialsHero() {
	const { t } = useI18n()

	return (
		<FieldMasthead
			id="tutorials-hero-title"
			title={`${t('tutorials.title')} ${t('tutorials.titleHighlight')}`}
			description={t('tutorials.subtitle')}
			tone="lilac"
		/>
	)
}
