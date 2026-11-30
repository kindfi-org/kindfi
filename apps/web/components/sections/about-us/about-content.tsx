'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useI18n } from '~/lib/i18n'
import { mockAboutUs } from '~/lib/mock-data/mock-about-us'

const steps = ['one', 'two', 'three', 'four']
const differences = ['transparency', 'escrow', 'access']
const priorities = ['ai', 'partnerships', 'soroban', 'rails']

export function AboutContent() {
	const { t } = useI18n()

	return (
		<>
			<section className="field-wrap field-section story-split" aria-labelledby="about-purpose">
				<div>
					<h2 id="about-purpose" className="field-display">
						{t('about.ourPurpose')}
					</h2>
					<dl className="story-list mt-7">
						{(['mission', 'vision'] as const).map((key) => (
							<div key={key} className="story-entry">
								<dt>{t(`about.${key}Title`)}</dt>
								<dd>{t(`about.${key}Desc`)}</dd>
							</div>
						))}
					</dl>
				</div>
				<div className="story-photo">
					<Image
						src="/images/bosques.webp"
						alt=""
						fill
						className="object-cover"
						sizes="(max-width: 760px) 100vw, 45vw"
					/>
				</div>
			</section>

			<section className="bg-[var(--field-paper)]" aria-labelledby="about-problems">
				<div className="field-wrap field-section story-split">
					<div>
						<h2 id="about-problems" className="field-display">
							{t('about.problems.title')}
						</h2>
						<p className="field-section-description">{t('about.problems.subtitle')}</p>
					</div>
					<dl className="story-list">
						{mockAboutUs.problems.map(({ id }) => (
							<div key={id} className="story-entry">
								<dt>{t(`about.problems.items.${id}.title`)}</dt>
								<dd>{t(`about.problems.items.${id}.description`)}</dd>
							</div>
						))}
					</dl>
				</div>
			</section>

			<section className="field-process" aria-labelledby="about-process">
				<div className="field-wrap field-section field-process-grid">
					<div>
						<h2 id="about-process" className="field-display">
							{t('about.howItWorksSectionTitle')}
						</h2>
						<p className="field-section-description">{t('about.howItWorksSectionSubtitle')}</p>
					</div>
					<ol>
						{steps.map((key, index) => (
							<li key={key}>
								<span className="field-step-number" aria-hidden>
									{index + 1}
								</span>
								<div>
									<h3>{t(`about.howSteps.${key}.title`)}</h3>
									<p>{t(`about.howSteps.${key}.description`)}</p>
								</div>
							</li>
						))}
					</ol>
				</div>
			</section>

			<section className="field-wrap field-section story-split" aria-labelledby="about-stellar">
				<div>
					<h2 id="about-stellar" className="field-display">
						{t('about.kindfiStellar.title')}
					</h2>
					<p className="field-section-description">{t('about.kindfiStellar.description')}</p>
					<ul className="mt-6 flex flex-wrap gap-2">
						{mockAboutUs.kindfiStellarFeatures.map(({ id }) => (
							<li key={id} className="rounded-full border bg-card px-3 py-1.5 text-sm font-medium">
								{t(`about.kindfiStellar.features.${id}.title`)}
							</li>
						))}
					</ul>
				</div>
				<div>
					<h3 className="story-subheading">{t('about.whyDifferentTitle')}</h3>
					<dl className="story-list mt-4">
						{differences.map((key) => (
							<div key={key} className="story-entry">
								<dt>{t(`about.whyDifferentItems.${key}.title`)}</dt>
								<dd>{t(`about.whyDifferentItems.${key}.description`)}</dd>
							</div>
						))}
					</dl>
				</div>
			</section>

			<section className="border-t" aria-labelledby="about-roadmap">
				<div className="field-wrap field-section">
					<h2 id="about-roadmap" className="field-display">
						{t('about.roadmapSectionTitle')}
					</h2>
					<p className="field-section-description">{t('about.roadmapSectionSubtitle')}</p>
					<dl className="story-list mt-8 grid gap-x-10 md:grid-cols-2">
						{priorities.map((key) => (
							<div key={key} className="story-entry">
								<dt>{t(`about.roadmapItems.${key}.title`)}</dt>
								<dd>{t(`about.roadmapItems.${key}.description`)}</dd>
							</div>
						))}
					</dl>
				</div>
			</section>

			<section className="field-organizers" aria-labelledby="about-cta">
				<div className="field-wrap field-section field-organizers-grid">
					<div>
						<h2 id="about-cta" className="field-display">
							{t('about.cta.title')}
						</h2>
						<p className="field-section-description">{t('about.cta.subtitle')}</p>
					</div>
					<div className="field-actions shrink-0">
						<Link href="/projects" className="field-button">
							{t('home.launchBrowse')}
						</Link>
						<Link href="/sign-up" className="field-button field-button-outline">
							{t('nav.signUp')}
						</Link>
					</div>
				</div>
			</section>
		</>
	)
}
