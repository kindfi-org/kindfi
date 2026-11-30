import { Skeleton } from '~/components/base/skeleton'

export function GovernanceSkeleton() {
	return (
		<div aria-hidden="true">
			<div className="field-masthead field-masthead-lilac">
				<div className="field-wrap field-section space-y-4">
					<Skeleton className="h-16 w-96 max-w-full bg-card" />
					<Skeleton className="h-5 w-72 max-w-full bg-card" />
				</div>
			</div>
			<div className="field-wrap field-section grid gap-3 md:grid-cols-2">
				<Skeleton className="h-32 rounded-lg" />
				<Skeleton className="h-32 rounded-lg" />
			</div>
		</div>
	)
}
