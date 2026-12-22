import { cn } from 'cn';
import {
	formatTimeLabel,
	getVisibleTimeIndexes,
	heatClass,
	type TimeFormat
} from '../domain/heatmap';
import type { ScheduleDataset } from '../domain/schedule';

export interface ScheduleHeatmapProps {
	readonly dataset: ScheduleDataset;
	readonly totals: ReadonlyArray<ReadonlyArray<number>>;
	readonly unfilteredTotals: ReadonlyArray<ReadonlyArray<number>>;
	readonly visibleDayCount: number;
	readonly timeFormat: TimeFormat;
	readonly reveal: boolean;
}

export function ScheduleHeatmap({
	dataset,
	totals,
	unfilteredTotals,
	visibleDayCount,
	timeFormat,
	reveal
}: ScheduleHeatmapProps) {
	const visibleDays = dataset.days.slice(0, visibleDayCount);
	const visibleTimeIndexes = getVisibleTimeIndexes(
		dataset.times,
		unfilteredTotals,
		visibleDayCount
	);
	const maximum = Math.max(0, ...totals.slice(0, visibleDayCount).flat());

	return (
		<section
			aria-label="Enrollment by day and time"
			className={cn('flex min-w-0 flex-col gap-1.5', reveal && 'heatmap-enter')}
		>
			<div className="flex min-h-5 items-center justify-end">
				{maximum > 0 ? (
					<div
						id="enrollment-legend"
						// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- CSS color-swatch legend exposes a single figure description via role="img"
						role="img"
						aria-label={`Enrollment: 0 to ${maximum}`}
						className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-xs text-muted-foreground"
					>
						<span aria-hidden="true">Enrollment</span>
						<span aria-hidden="true" className="tabular-nums">
							0
						</span>
						<span aria-hidden="true" className="flex overflow-hidden rounded-sm border">
							<span className="h-3 w-4 bg-muted" />
							<span className="h-3 w-4 bg-chart-1/15" />
							<span className="h-3 w-4 bg-chart-1/30" />
							<span className="h-3 w-4 bg-chart-1/50" />
							<span className="h-3 w-4 bg-chart-1" />
						</span>
						<span aria-hidden="true" className="tabular-nums">
							{maximum}
						</span>
					</div>
				) : (
					<span aria-hidden="true" className="text-xs">
						&nbsp;
					</span>
				)}
			</div>

			<div className="rounded-lg border bg-card text-card-foreground">
				<table
					aria-describedby={maximum > 0 ? 'enrollment-legend' : undefined}
					className="w-full table-fixed border-collapse text-center text-xs sm:text-sm"
				>
					<caption className="sr-only">Enrollment by day and time</caption>
					<colgroup>
						<col className="w-16 sm:w-20" />
						{visibleDays.map((day) => (
							<col key={day} />
						))}
					</colgroup>
					<thead>
						<tr>
							<th
								scope="col"
								className="sticky top-0 z-10 border-b bg-card px-0.5 py-1.5 text-left font-medium sm:px-3 sm:py-2"
							>
								Time
							</th>
							{visibleDays.map((day) => (
								<th
									key={day}
									scope="col"
									className="sticky top-0 z-10 border-b bg-card px-0.5 py-1.5 font-medium sm:px-3 sm:py-2"
								>
									<span className="sm:hidden" aria-hidden="true">
										{day.slice(0, 3)}
									</span>
									<span className="sr-only sm:not-sr-only sm:inline">{day}</span>
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{visibleTimeIndexes.map((timeIndex) => {
							const time = formatTimeLabel(dataset.times[timeIndex], timeFormat);
							return (
								<tr key={dataset.times[timeIndex]}>
									<th
										scope="row"
										className="border-t px-0.5 py-1.5 text-left text-[11px] leading-tight font-normal whitespace-nowrap tabular-nums sm:px-3 sm:py-2 sm:text-sm"
									>
										{time}
									</th>
									{visibleDays.map((day, dayIndex) => {
										const value = totals[dayIndex][timeIndex];
										return (
											<td
												key={day}
												className={cn(
													'border-t px-0.5 py-1.5 text-xs font-medium tabular-nums transition-colors duration-150 sm:p-2 sm:text-sm',
													heatClass(value, maximum)
												)}
											>
												<span className="sr-only">
													{day} at {time}:{' '}
												</span>
												{value}
											</td>
										);
									})}
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
		</section>
	);
}
