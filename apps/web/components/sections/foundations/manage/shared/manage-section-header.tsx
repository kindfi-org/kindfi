'use client'

import type { ReactNode } from 'react'

type ManageSectionHeaderProps = {
	icon: ReactNode
	title: string
	description?: string
}

/**
 * Shared header for foundation manage sub-pages.
 * Single component to avoid duplicated layout and copy.
 */
export function ManageSectionHeader({ icon, title, description }: ManageSectionHeaderProps) {
	return (
		<header className="mb-8 border-b pb-4">
			<div className="flex items-center gap-3">
				<div className="rounded-lg bg-accent p-3 text-primary" aria-hidden="true">
					{icon}
				</div>
				<div>
					<h1 className="field-display text-4xl sm:text-5xl">{title}</h1>
					{description ? <p className="mt-2 text-muted-foreground">{description}</p> : null}
				</div>
			</div>
		</header>
	)
}
