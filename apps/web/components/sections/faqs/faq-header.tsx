'use client'

import { FieldMasthead } from '~/components/shared/field-masthead'
import { useTranslation } from '~/hooks/use-translation'

export function FaqHeader() {
	const { t } = useTranslation()

	return (
		<FieldMasthead
			id="faq-title"
			title={`${t('faqs.title1')} ${t('faqs.title2')}`}
			description={t('faqs.subtitle')}
		/>
	)
}
