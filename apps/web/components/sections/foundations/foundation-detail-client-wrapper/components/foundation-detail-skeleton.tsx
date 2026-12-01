export function FoundationDetailSkeleton() {
	return (
		<div aria-busy="true" className="field-wrap space-y-8 py-8 motion-safe:animate-pulse">
			<div className="h-6 w-32 rounded bg-(--field-line)" />
			<div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
				<div className="space-y-5">
					<div className="size-16 rounded-lg bg-(--field-line) sm:size-20" />
					<div className="h-16 w-4/5 rounded bg-(--field-line) sm:h-24" />
					<div className="h-16 w-full rounded bg-(--field-line)" />
				</div>
				<div className="field-hero-figure aspect-[4/3]" />
			</div>
			<div className="h-24 rounded-lg bg-(--field-lime)/50" />
		</div>
	)
}
