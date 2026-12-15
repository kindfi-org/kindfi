import type { ReactNode } from 'react'
import { cn } from '~/lib/utils'

interface AuthLayoutProps {
	children: ReactNode
	backgroundImage?: string
	aside?: ReactNode
	contentMaxWidth?: 'md' | 'lg'
}

export function AuthLayout({
	children,
	backgroundImage = '/images/bosques.webp',
	aside,
	contentMaxWidth = 'md',
}: AuthLayoutProps) {
	return (
		<div className="field-auth-layout">
			<div className="field-auth-form">
				<div className={cn('w-full', contentMaxWidth === 'lg' ? 'max-w-lg' : 'max-w-md')}>
					{children}
				</div>
			</div>
			<div
				className={cn('field-auth-aside', aside && 'field-auth-aside-content')}
				style={{ backgroundImage: `url(${backgroundImage})` }}
				aria-hidden={aside ? undefined : true}
			>
				{aside ? <div className="w-full max-w-md">{aside}</div> : null}
			</div>
		</div>
	)
}
