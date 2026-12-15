'use client'

import { Menu } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { Button } from '~/components/base/button'
import { LogoOrg } from '~/components/base/logo-org'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '~/components/base/sheet'
import { NotificationBell } from '~/components/shared/notification-bell'
import { useAuth } from '~/hooks/use-auth'
import { useI18n } from '~/lib/i18n/context'
import { LanguageSelector } from './language-selector'
import { MobileUserMenu } from './mobile-navigation'
import { Navigation } from './navigation'
import { UserMenu } from './user-menu'

function AuthLinks({ onNavigate }: { onNavigate?: () => void }) {
	const { t } = useI18n()

	return (
		<div className={onNavigate ? 'field-auth-links field-auth-links-mobile' : 'field-auth-links'}>
			<Link href="/sign-in" className="field-sign-in" onClick={onNavigate}>
				{t('nav.signIn')}
			</Link>
			<Link href="/sign-up" className="field-button" onClick={onNavigate}>
				{t('nav.signUp')}
			</Link>
		</div>
	)
}

export function Header() {
	const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
	const { user } = useAuth()
	const { t } = useI18n()
	const closeMenu = () => setMobileMenuOpen(false)

	return (
		<header className="field-header">
			<a className="field-skip-link" href="#main-content">
				{t('aria.skipToContent')}
			</a>
			<div className="field-wrap field-header-inner">
				<Link href="/" aria-label="KindFi" className="field-brand">
					<LogoOrg width={121} height={34} monochrome />
				</Link>
				<div className="hidden lg:block">
					<Navigation />
				</div>
				<div className="field-header-actions">
					<LanguageSelector />
					{user ? (
						<div className="hidden items-center gap-2 lg:flex">
							<NotificationBell />
							<UserMenu user={user} />
						</div>
					) : (
						<div className="hidden lg:block">
							<AuthLinks />
						</div>
					)}
					<Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
						<SheetTrigger asChild>
							<Button
								variant="outline"
								size="icon"
								aria-label={t('aria.openMobileMenu')}
								className="lg:hidden"
							>
								<Menu aria-hidden />
							</Button>
						</SheetTrigger>
						<SheetContent
							side="right"
							className="w-[min(22rem,100vw)] overflow-y-auto bg-background px-6"
							aria-describedby={undefined}
						>
							<SheetHeader>
								<SheetTitle>{t('nav.menu')}</SheetTitle>
							</SheetHeader>
							<div className="mt-5 space-y-5 pb-6">
								{user ? <NotificationBell /> : null}
								<Navigation onNavigate={closeMenu} />
								{user ? (
									<MobileUserMenu user={user} onNavigate={closeMenu} />
								) : (
									<AuthLinks onNavigate={closeMenu} />
								)}
							</div>
						</SheetContent>
					</Sheet>
				</div>
			</div>
		</header>
	)
}
