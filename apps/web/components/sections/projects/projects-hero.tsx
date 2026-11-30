'use client'

import Link from 'next/link'
import { FieldMasthead } from '~/components/shared/field-masthead'
import { useI18n } from '~/lib/i18n'

export function ProjectsHero() {
	const { t } = useI18n()

	return (
		<FieldMasthead
			id="projects-page-title"
			title={`${t('projects.pageTitle')} ${t('projects.pageTitleHighlight')}`}
			description={t('projects.pageSubtitle')}
			tone="lilac"
			action={
				<Link href="/create-project" className="field-button">
					{t('home.launchStart')}
				</Link>
			}
		/>
	)
}
