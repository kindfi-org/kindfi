import { cn } from '~/lib/utils'

interface ProfileSectionHeaderProps {
	eyebrow?: string
	title: string
	highlight?: string
	description?: string
	className?: string
	align?: 'left' | 'center'
}

export function ProfileSectionHeader({
	eyebrow,
	title,
	highlight,
	description,
	className,
	align = 'left',
}: ProfileSectionHeaderProps) {
	return (
		<div className={cn('space-y-2', align === 'center' && 'text-center', className)}>
			{eyebrow ? <p className="text-sm font-semibold text-primary">{eyebrow}</p> : null}
			<h2 className="field-display text-4xl sm:text-5xl">
				{title}
				{highlight ? ` ${highlight}` : null}
			</h2>
			{description ? (
				<p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
					{description}
				</p>
			) : null}
		</div>
	)
}
