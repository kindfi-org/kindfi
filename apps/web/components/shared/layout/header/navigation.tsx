'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useI18n } from '~/lib/i18n'

const links = [
	['/projects', 'nav.projects'],
	['/foundations', 'nav.foundations'],
	['/governance', 'nav.governance'],
	['/about', 'nav.about'],
	['/news', 'nav.news'],
] as const

export function Navigation({ onNavigate }: { onNavigate?: () => void }) {
	const pathname = usePathname()
	const { t } = useI18n()

	return (
		<nav
			aria-label={t('aria.mainNavigation')}
			className={onNavigate ? 'field-nav field-nav-mobile' : 'field-nav'}
		>
			{links.map(([href, label]) => (
				<Link
					key={href}
					href={href}
					aria-current={pathname === href || pathname?.startsWith(`${href}/`) ? 'page' : undefined}
					onClick={onNavigate}
				>
					{t(label)}
				</Link>
			))}
		</nav>
	)
}
