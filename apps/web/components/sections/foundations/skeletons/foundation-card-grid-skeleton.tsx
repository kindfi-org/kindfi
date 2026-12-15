import { Skeleton } from '~/components/base/skeleton'

export function FoundationCardGridSkeleton() {
	return (
		<div className="flex h-full min-h-[22rem] flex-col overflow-hidden rounded-lg border border-(--field-line) bg-white">
			<Skeleton className="h-36 w-full rounded-none" />
			<div className="flex flex-grow flex-col p-6">
				<Skeleton className="relative -mt-16 mb-4 size-20 rounded-lg border border-(--field-line) bg-white" />
				<Skeleton className="mb-2 h-6 w-3/4" />
				<Skeleton className="mb-6 h-4 w-full" />
				<div className="mb-6 grid grid-cols-3 gap-4 border-y border-(--field-line) py-4">
					<Skeleton className="mx-auto h-10 w-12" />
					<Skeleton className="mx-auto h-10 w-12" />
					<Skeleton className="mx-auto h-10 w-12" />
				</div>
				<Skeleton className="mt-auto h-8 w-full" />
			</div>
		</div>
	)
}
