<script lang="ts">
	import { cn } from '$lib/components/ui/cn';
	import type { ScheduleDataset } from '$lib/features/schedule';
	import type { TimeFormat } from '$lib/features/session';
	import { formatTimeLabel, getVisibleTimeIndexes, heatClass } from './heatmap';

	let {
		dataset,
		totals,
		unfilteredTotals,
		visibleDayCount,
		timeFormat,
		reveal
	}: {
		readonly dataset: ScheduleDataset;
		readonly totals: ReadonlyArray<ReadonlyArray<number>>;
		readonly unfilteredTotals: ReadonlyArray<ReadonlyArray<number>>;
		readonly visibleDayCount: number;
		readonly timeFormat: TimeFormat;
		readonly reveal: boolean;
	} = $props();

	const visibleDays = $derived(dataset.days.slice(0, visibleDayCount));
	const visibleTimeIndexes = $derived(
		getVisibleTimeIndexes(dataset.times, unfilteredTotals, visibleDayCount)
	);
	const maximum = $derived(Math.max(0, ...totals.slice(0, visibleDayCount).flat()));
	const rows = $derived(
		visibleTimeIndexes.map((timeIndex) => ({
			key: dataset.times[timeIndex],
			time: formatTimeLabel(dataset.times[timeIndex], timeFormat),
			cells: visibleDays.map((day, dayIndex) => ({
				day,
				value: totals[dayIndex][timeIndex]
			}))
		}))
	);
</script>

<section
	aria-label="Enrollment by day and time"
	class={cn('flex min-w-0 flex-col gap-1.5', reveal && 'heatmap-enter')}
>
	<div class="flex min-h-5 items-center justify-end">
		{#if maximum > 0}
			<div
				id="enrollment-legend"
				role="img"
				aria-label={`Enrollment: 0 to ${maximum}`}
				class="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-xs text-muted-foreground"
			>
				<span aria-hidden="true">Enrollment</span>
				<span aria-hidden="true" class="tabular-nums">0</span>
				<span aria-hidden="true" class="flex overflow-hidden rounded-sm border">
					<span class="h-3 w-4 bg-muted"></span>
					<span class="h-3 w-4 bg-chart-1/15"></span>
					<span class="h-3 w-4 bg-chart-1/30"></span>
					<span class="h-3 w-4 bg-chart-1/50"></span>
					<span class="h-3 w-4 bg-chart-1"></span>
				</span>
				<span aria-hidden="true" class="tabular-nums">{maximum}</span>
			</div>
		{:else}
			<span aria-hidden="true" class="text-xs">&nbsp;</span>
		{/if}
	</div>

	<div class="rounded-lg border bg-card text-card-foreground">
		<table
			aria-describedby={maximum > 0 ? 'enrollment-legend' : undefined}
			class="w-full table-fixed border-collapse text-center text-xs sm:text-sm"
		>
			<caption class="sr-only">
				Enrollment by day and time
			</caption>
			<colgroup>
				<col class="w-16 sm:w-20" />
				{#each visibleDays as day (day)}
					<col />
				{/each}
			</colgroup>
			<thead>
				<tr>
					<th
						scope="col"
						class="sticky top-0 z-10 border-b bg-card px-0.5 py-1.5 text-left font-medium sm:px-3 sm:py-2"
					>
						Time
					</th>
					{#each visibleDays as day (day)}
						<th
							scope="col"
							class="sticky top-0 z-10 border-b bg-card px-0.5 py-1.5 font-medium sm:px-3 sm:py-2"
						>
							<span class="sm:hidden" aria-hidden="true">{day.slice(0, 3)}</span>
							<span class="sr-only sm:not-sr-only sm:inline">{day}</span>
						</th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each rows as row (row.key)}
					<tr>
						<th
							scope="row"
							class="border-t px-0.5 py-1.5 text-left text-2xs leading-tight font-normal whitespace-nowrap tabular-nums sm:px-3 sm:py-2 sm:text-sm"
						>
							{row.time}
						</th>
						{#each row.cells as cell (cell.day)}
							<td
								class={cn(
									'border-t px-0.5 py-1.5 text-xs font-medium tabular-nums transition-colors duration-150 sm:p-2 sm:text-sm',
									heatClass(cell.value, maximum)
								)}
							>
								<span class="sr-only">{cell.day} at {row.time}:{' '}</span>{cell.value}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>
