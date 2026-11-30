'use client'

import { ArrowRight, MapPin } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useI18n } from '~/lib/i18n'

export function Hero() {
	const { t } = useI18n()

	return (
		<section className="field-hero" aria-labelledby="home-title">
			<div className="field-wrap field-hero-grid">
				<div className="field-hero-copy">
					<p className="field-location">
						<MapPin size={15} aria-hidden />
						{t('home.launchRegion')}
					</p>
					<h1 id="home-title" className="field-display">
						<span className="field-hero-line">{t('home.launchHeadlineLead')}</span>{' '}
						<span className="field-hero-line">{t('home.launchHeadlineEnd')}</span>
					</h1>
					<p className="field-hero-description">{t('home.launchDescription')}</p>
					<div className="field-actions">
						<Link href="/projects" className="field-button">
							{t('home.launchBrowse')} <ArrowRight size={18} aria-hidden />
						</Link>
						<Link href="/create-project" className="field-button field-button-outline">
							{t('home.launchStart')}
						</Link>
					</div>
				</div>
				<figure className="field-hero-figure">
					<div className="field-hero-photo">
						<Image
							src="/images/artesania.webp"
							alt={t('home.launchPhotoAlt')}
							fill
							sizes="(max-width: 760px) 100vw, 54vw"
							preload
						/>
					</div>
					<figcaption>{t('home.launchPhotoCaption')}</figcaption>
				</figure>
			</div>
		</section>
	)
}
