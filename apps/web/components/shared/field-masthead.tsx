import type { ReactNode } from 'react'

interface FieldMastheadProps {
	id: string
	title: string
	description: string
	tone?: 'lilac' | 'lime'
	action?: ReactNode
	stats?: { label: string; value: string | number | null }[]
	statsLabel?: string
}

export function FieldMasthead({
	id,
	title,
	description,
	tone,
	action,
	stats,
	statsLabel,
}: FieldMastheadProps) {
	return (
		<section
			className={tone ? `field-masthead field-masthead-${tone}` : 'field-masthead'}
			aria-labelledby={id}
		>
			<div className="field-wrap field-section field-masthead-grid">
				<div>
					<h1 id={id} className="field-display">
						{title}
					</h1>
					<p className="field-section-description">{description}</p>
					{action ? <div className="field-actions field-masthead-action">{action}</div> : null}
				</div>
				{stats?.length ? (
					<dl aria-label={statsLabel}>
						{stats.map(({ label, value }) => (
							<div key={label}>
								<dt>{label}</dt>
								<dd>{value ?? '—'}</dd>
							</div>
						))}
					</dl>
				) : null}
			</div>
		</section>
	)
}
