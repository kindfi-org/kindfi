'use client'

import { useSupabaseQuery } from '@packages/lib/hooks'
import { ArrowRight } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { ProjectCardGrid } from '~/components/sections/projects/cards/project-card-grid'
import { ProjectCardGridSkeleton } from '~/components/sections/projects/skeletons'
import { useI18n } from '~/lib/i18n'
import { getAllProjects } from '~/lib/queries/projects'

function FeaturedProjectsSection({ children }: { children: ReactNode }) {
	const { t } = useI18n()

	return (
		<section className="field-featured" aria-labelledby="featured-projects-title">
			<div className="field-wrap field-section">
				<header className="field-section-heading">
					<div>
						<h2 id="featured-projects-title" className="field-display">
							{t('home.launchFeatured')}
						</h2>
						<p className="field-section-description">{t('home.launchFeaturedDescription')}</p>
					</div>
					<Link href="/projects" className="field-text-link">
						{t('home.launchBrowse')} <ArrowRight size={17} aria-hidden />
					</Link>
				</header>
				{children}
			</div>
		</section>
	)
}

function FeaturedProjectsSkeleton() {
	return (
		<div className="field-project-grid field-project-loading" aria-hidden="true">
			<ProjectCardGridSkeleton />
			<ProjectCardGridSkeleton />
			<ProjectCardGridSkeleton />
		</div>
	)
}

export function HighlightedProjectsFallback() {
	return (
		<FeaturedProjectsSection>
			<FeaturedProjectsSkeleton />
		</FeaturedProjectsSection>
	)
}

export function HighlightedProjects() {
	const { t, language } = useI18n()
	const {
		data: projects = [],
		isLoading,
		error,
	} = useSupabaseQuery(
		'highlighted-projects',
		(client) => getAllProjects(client, [], 'most-recent', 3, { viewerLocale: language }),
		{ additionalKeyValues: [language] },
	)

	return (
		<FeaturedProjectsSection>
			{isLoading ? (
				<FeaturedProjectsSkeleton />
			) : error || projects.length === 0 ? (
				<output className="field-empty">
					{t(error ? 'home.failedToLoadProjects' : 'home.launchNoProjects')}
				</output>
			) : (
				<div className="field-project-grid">
					{projects.map((project) => (
						<ProjectCardGrid key={project.id} project={project} />
					))}
				</div>
			)}
		</FeaturedProjectsSection>
	)
}
