'use client'

import { useEffect } from 'react'
import { logger } from '@/lib/logger'
import { FieldMasthead } from '~/components/shared/field-masthead'

// biome-ignore lint/suspicious/noShadowRestrictedNames: Next.js requires this export name
export default function Error({
	error,
	reset,
}: {
	error: Error & { digest?: string }
	reset: () => void
}) {
	useEffect(() => {
		logger.error('Route error boundary caught an error', error)
	}, [error])

	return (
		<FieldMasthead
			id="route-error-title"
			title="Unable to load this page"
			description="Try loading the page again."
			tone="lilac"
			action={
				<button className="field-button" type="button" onClick={reset}>
					Try again
				</button>
			}
		/>
	)
}
