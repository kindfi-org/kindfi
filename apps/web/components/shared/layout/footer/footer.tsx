'use client'

import Link from 'next/link'
import { LogoOrg } from '~/components/base/logo-org'
import { useI18n } from '~/lib/i18n'
import { GithubIcon, LinkedinIcon, TwitterIcon } from '~/lib/icons/social-icons'

type FooterLinkItem = {
	label: string
	href: string
	external?: boolean
}

const FooterLinkColumn = ({ title, links }: { title: string; links: FooterLinkItem[] }) => (
	<div>
		<h3 className="mb-3 text-sm font-semibold">{title}</h3>
		<ul className="space-y-2.5">
			{links.map((link) => (
				<li key={link.href + link.label}>
					{link.external ? (
						<a
							href={link.href}
							target="_blank"
							rel="noopener noreferrer"
							className="field-footer-link"
						>
							{link.label}
						</a>
					) : (
						<Link href={link.href} className="field-footer-link">
							{link.label}
						</Link>
					)}
				</li>
			))}
		</ul>
	</div>
)

const Footer = () => {
	const { t } = useI18n()

	const platformLinks: FooterLinkItem[] = [
		{ label: t('nav.projects'), href: '/projects' },
		{ label: t('nav.foundations'), href: '/foundations' },
		{ label: t('nav.governance'), href: '/governance' },
		{ label: t('nav.about'), href: '/about' },
		{ label: t('nav.news'), href: '/news' },
	]

	const getInvolvedLinks: FooterLinkItem[] = [
		{ label: t('footer.startCampaign'), href: '/create-project' },
		{ label: t('footer.createFoundation'), href: '/create-foundation' },
	]

	const resourceLinks: FooterLinkItem[] = [
		{ label: 'MoneyGram', href: 'https://www.moneygram.com/', external: true },
		{
			label: t('footer.trustlessWork'),
			href: 'https://www.trustlesswork.com/',
			external: true,
		},
		{
			label: t('footer.documentation'),
			href: 'https://kindfi.gitbook.io/kindfi',
			external: true,
		},
		{ label: t('footer.tutorials'), href: '/tutorials' },
		{ label: t('footer.faqs'), href: '/faqs' },
	]

	const legalLinks: FooterLinkItem[] = [
		{ label: t('footer.termsOfUse'), href: '/terms' },
		{ label: t('footer.privacyPolicy'), href: '/privacy' },
		{ label: t('footer.cookiePolicy'), href: '/cookies' },
		{ label: t('footer.licenses'), href: '/licenses' },
	]

	const socialLinks = [
		{
			icon: TwitterIcon,
			href: 'https://x.com/KindFi_W3',
			label: 'X (Twitter)',
		},
		{
			icon: LinkedinIcon,
			href: 'https://linkedin.com/company/kindfi',
			label: 'LinkedIn',
		},
		{
			icon: GithubIcon,
			href: 'https://github.com/kindfi-org',
			label: 'GitHub',
		},
	] as const

	return (
		<footer className="field-footer">
			<div className="field-wrap">
				<div className="field-footer-top">
					<div>
						<Link href="/" aria-label="KindFi" className="field-brand">
							<LogoOrg width={144} height={40} monochrome />
						</Link>
						<p className="mt-5 max-w-[32ch] text-sm leading-relaxed">{t('footer.description')}</p>
						<a
							href="mailto:contact@kindfi.org"
							className="field-footer-link mt-3 inline-block underline underline-offset-4"
						>
							{t('footer.contact')}
						</a>
						<p className="mt-5 text-xs leading-relaxed">
							{t('home.supportedBy')}{' '}
							<a
								className="underline underline-offset-4"
								href="https://stellar.org/"
								target="_blank"
								rel="noopener noreferrer"
							>
								Stellar Development Foundation
							</a>
						</p>
					</div>
					<div className="field-footer-links">
						<FooterLinkColumn title={t('footer.platform')} links={platformLinks} />
						<FooterLinkColumn title={t('footer.getInvolved')} links={getInvolvedLinks} />
						<FooterLinkColumn title={t('footer.resources')} links={resourceLinks} />
						<FooterLinkColumn title={t('footer.legal')} links={legalLinks} />
					</div>
				</div>
				<div className="field-footer-bottom">
					<p>
						© {new Date().getFullYear()} KindFi. {t('footer.allRightsReserved')}.
					</p>
					<div className="flex items-center gap-2">
						{socialLinks.map(({ icon: Icon, href, label }) => (
							<a
								key={href}
								href={href}
								target="_blank"
								rel="noopener noreferrer"
								className="field-footer-social"
								aria-label={label}
							>
								<Icon className="size-4" aria-hidden />
							</a>
						))}
					</div>
				</div>
			</div>
		</footer>
	)
}

export { Footer }
