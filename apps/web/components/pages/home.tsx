'use client'

import { ArrowRight, ArrowUpRight } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useI18n } from '~/lib/i18n'
import { buildProjectsCategoryUrl } from '~/lib/utils'

const causes = [
	{ slug: 'education', image: '/images/education.webp', label: 'home.launchEducation' },
	{
		slug: 'environment-and-sustainability',
		image: '/images/bosques.webp',
		label: 'home.launchEnvironment',
	},
	{
		slug: 'community-and-civic-engagement',
		image: '/images/water.webp',
		label: 'home.launchCommunity',
	},
] as const

const steps = [
	['home.launchStepFind', 'home.launchStepFindDescription'],
	['home.launchStepGive', 'home.launchStepGiveDescription'],
	['home.launchStepFollow', 'home.launchStepFollowDescription'],
] as const

export function HomeDashboard() {
	const { t } = useI18n()

	return (
		<>
			<section className="field-wrap field-section" aria-labelledby="cause-title">
				<div className="field-section-heading">
					<h2 id="cause-title" className="field-display">
						{t('home.launchCauses')}
					</h2>
					<Link href="/projects" className="field-text-link">
						{t('home.launchBrowse')} <ArrowRight size={17} aria-hidden />
					</Link>
				</div>
				<div className="field-cause-grid">
					{causes.map(({ slug, image, label }) => (
						<Link key={slug} href={buildProjectsCategoryUrl(slug)} className="field-cause">
							<div className="field-cause-photo">
								<Image src={image} alt="" fill sizes="(max-width: 760px) 100vw, 33vw" />
							</div>
							<span>
								{t(label)} <ArrowUpRight size={22} aria-hidden />
							</span>
						</Link>
					))}
				</div>
			</section>

			<section className="field-process" id="how-it-works" aria-labelledby="process-title">
				<div className="field-wrap field-section field-process-grid">
					<div>
						<h2 id="process-title" className="field-display">
							{t('home.launchHow')}
						</h2>
						<p className="field-section-description">{t('home.launchHowDescription')}</p>
						<Link href="/about" className="field-text-link">
							{t('home.launchAbout')} <ArrowRight size={17} aria-hidden />
						</Link>
					</div>
					<ol>
						{steps.map(([title, description], index) => (
							<li key={title}>
								<span className="field-step-number" aria-hidden>
									{index + 1}
								</span>
								<div>
									<h3>{t(title)}</h3>
									<p>{t(description)}</p>
								</div>
							</li>
						))}
					</ol>
				</div>
			</section>

			<section className="field-organizers" aria-labelledby="organizers-title">
				<div className="field-wrap field-section field-organizers-grid">
					<div>
						<h2 id="organizers-title" className="field-display">
							{t('home.launchOrganizers')}
						</h2>
						<p className="field-section-description">{t('home.launchOrganizersDescription')}</p>
					</div>
					<div className="field-actions">
						<Link href="/create-project" className="field-button">
							{t('home.launchStart')} <ArrowRight size={18} aria-hidden />
						</Link>
						<Link href="/foundations" className="field-button field-button-outline">
							{t('nav.foundations')}
						</Link>
					</div>
				</div>
			</section>
		</>
	)
}
