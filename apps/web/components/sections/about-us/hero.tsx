'use client'

import Link from 'next/link'
import { FieldMasthead } from '~/components/shared/field-masthead'
import { useI18n } from '~/lib/i18n'

export function Hero() {
	const { t } = useI18n()

	return (
		<FieldMasthead
			id="about-hero-title"
			title={`${t('about.heroTitleLead')} ${t('about.heroTitleHighlight')}`}
			description={t('about.heroDescription')}
			tone="lilac"
			action={
				<>
					<Link href="/projects" className="field-button">
						{t('about.discoverCauses')}
					</Link>
					<a
						className="field-button field-button-outline"
						href="https://www.youtube.com/watch?v=Hlh4R8u-lWU"
						target="_blank"
						rel="noopener noreferrer"
					>
						{t('about.seeHowItWorks')}
					</a>
				</>
			}
		/>
	)
}
