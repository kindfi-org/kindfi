'use client'

import { Globe } from 'lucide-react'
import { Button } from '~/components/base/button'
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from '~/components/base/dropdown-menu'
import { useHasMounted } from '~/hooks/use-has-mounted'
import type { Language } from '~/lib/i18n/context'
import { useI18n } from '~/lib/i18n/context'
import { cn } from '~/lib/utils'

export function LanguageSelector() {
	const { language, setLanguage, t } = useI18n()
	const hasMounted = useHasMounted()

	const handleLanguageChange = (lang: Language) => {
		setLanguage(lang)
	}

	if (!hasMounted) {
		return (
			<Button
				variant="ghost"
				size="sm"
				type="button"
				tabIndex={-1}
				aria-label={t('language.select')}
				className={cn('h-9 gap-1.5 px-2 text-xs font-bold pointer-events-none select-none')}
			>
				<Globe size={15} aria-hidden />
				<span className="uppercase">{language}</span>
			</Button>
		)
	}

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					variant="ghost"
					size="sm"
					aria-label={t('language.select')}
					className="h-9 gap-1.5 px-2 text-xs font-bold"
				>
					<Globe size={15} aria-hidden />
					<span className="uppercase">{language}</span>
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-40">
				<DropdownMenuItem
					onClick={() => handleLanguageChange('en')}
					className={`cursor-pointer ${language === 'en' ? 'bg-accent' : ''}`}
				>
					<span>{t('language.english')}</span>
				</DropdownMenuItem>
				<DropdownMenuItem
					onClick={() => handleLanguageChange('es')}
					className={`cursor-pointer ${language === 'es' ? 'bg-accent' : ''}`}
				>
					<span>{t('language.spanish')}</span>
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	)
}
