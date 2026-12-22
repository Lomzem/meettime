<script lang="ts">
	import type { ScheduleDataset } from '$lib/features/schedule';
	import type { TimeFormat } from '$lib/features/session';
	import {
		formatTimeLabel,
		getVisibleTimeIndexes,
		HEAT_SWATCH_CLASSES,
		heatClass
	} from './heatmap';

	let {
		dataset,
		totals,
		unfilteredTotals,
		visibleDayCount,
		timeFormat
	}: {
		readonly dataset: ScheduleDataset;
		readonly totals: ReadonlyArray<ReadonlyArray<number>>;
		readonly unfilteredTotals: ReadonlyArray<ReadonlyArray<number>>;
		readonly visibleDayCount: number;
		readonly timeFormat: TimeFormat;
	} = $props();

	const visibleDays = $derived(dataset.days.slice(0, visibleDayCount));
	const visibleTimeIndexes = $derived(
		getVisibleTimeIndexes(dataset.times, unfilteredTotals, visibleDayCount)
	);
	const maximum = $derived(Math.max(0, ...totals.slice(0, visibleDayCount).flat()));
	const rows = $derived(
		visibleTimeIndexes.map((timeIndex) => ({
			key: dataset.times[timeIndex],
			isFullHour: dataset.times[timeIndex].endsWith(':00'),
			time: formatTimeLabel(dataset.times[timeIndex], timeFormat),
			cells: visibleDays.map((day, dayIndex) => ({
				day,
				value: totals[dayIndex][timeIndex]
			}))
		}))
	);
</script>

<section aria-label="Enrollment by day and time" class="flex min-w-0 flex-col gap-1.5">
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
					{#each HEAT_SWATCH_CLASSES as swatchClass (swatchClass)}
						<span class={['h-3 w-4', swatchClass]}></span>
					{/each}
				</span>
				<span aria-hidden="true" class="tabular-nums">{maximum}</span>
			</div>
		{:else}
			<span aria-hidden="true" class="text-xs">&nbsp;</span>
		{/if}
	</div>

	<div class="rounded-md border bg-card text-card-foreground">
		<table
			aria-describedby={maximum > 0 ? 'enrollment-legend' : undefined}
			class="w-full table-fixed border-collapse text-center text-xs sm:text-sm"
		>
			<caption class="sr-only">
				Enrollment by day and time
			</caption>
			<colgroup>
				<col class="w-16 sm:w-24" />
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
							<span class="lg:hidden" aria-hidden="true">{day.slice(0, 3)}</span>
							<span class="sr-only lg:not-sr-only lg:inline">{day}</span>
						</th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each rows as row (row.key)}
					<tr class="group/row">
						<th
							scope="row"
							class={[
								'border-t px-0.5 py-1 text-left text-2xs leading-tight whitespace-nowrap tabular-nums sm:px-3 sm:py-1.5 sm:text-sm pointer-fine:group-hover/row:bg-muted/60',
								row.isFullHour
									? 'border-border font-medium text-foreground'
									: 'border-border/45 font-normal text-muted-foreground'
							]}
						>
							{row.time}
						</th>
						{#each row.cells as cell (cell.day)}
							<td
								class={[
									'border-t px-0.5 py-1 text-xs font-medium tabular-nums sm:px-2 sm:py-1.5 sm:text-sm',
									row.isFullHour ? 'border-border' : 'border-border/45',
									heatClass(cell.value, maximum)
								]}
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
