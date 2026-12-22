import { cn } from 'cn';
import {
	formatTimeLabel,
	getVisibleTimeIndexes,
	heatClass,
	type BestWindow,
	type TimeFormat
} from '../domain/heatmap';
import type { ScheduleDataset } from '../domain/schedule';

export interface ScheduleHeatmapProps {
	readonly dataset: ScheduleDataset;
	readonly totals: ReadonlyArray<ReadonlyArray<number>>;
	readonly visibleDayCount: number;
	readonly timeFormat: TimeFormat;
	readonly reveal: boolean;
	readonly highlightedWindow: BestWindow | null;
}

function isCellHighlighted(
	window: BestWindow | null,
	dayIndex: number,
	timeIndex: number
): boolean {
	if (window === null) return false;
	return (
		window.dayIndex === dayIndex && timeIndex >= window.startIndex && timeIndex <= window.endIndex
	);
}

export function ScheduleHeatmap({
	dataset,
	totals,
	visibleDayCount,
	timeFormat,
	reveal,
	highlightedWindow
}: ScheduleHeatmapProps) {
	const visibleDays = dataset.days.slice(0, visibleDayCount);
	const visibleTimeIndexes = getVisibleTimeIndexes(dataset.times, totals, visibleDayCount);
	const maximum = Math.max(0, ...totals.slice(0, visibleDayCount).flat());

	return (
		<section
			aria-label="Enrollment by day and time"
			className={cn('flex min-w-0 flex-col gap-1.5', reveal && 'heatmap-enter')}
		>
			{maximum > 0 && (
				<div
					id="enrollment-legend"
					// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- CSS color-swatch legend exposes a single figure description via role="img"
					role="img"
					aria-label="Relative enrollment: lower to higher."
					className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-xs text-muted-foreground"
				>
					<span aria-hidden="true">Lower enrollment</span>
					<span aria-hidden="true" className="flex overflow-hidden rounded-sm border">
						<span className="h-3 w-4 bg-chart-1/15" />
						<span className="h-3 w-4 bg-chart-1/30" />
						<span className="h-3 w-4 bg-chart-1/50" />
						<span className="h-3 w-4 bg-chart-1" />
					</span>
					<span aria-hidden="true">Higher enrollment</span>
				</div>
			)}

			{visibleTimeIndexes.length === 0 ? (
				<output
					aria-live="polite"
					className="block rounded-lg border p-6 text-center text-sm text-muted-foreground"
				>
					No class times for the selected subjects on the enabled days.
				</output>
			) : (
				<div className="rounded-lg border bg-card text-card-foreground">
					<table
						aria-describedby={maximum > 0 ? 'enrollment-legend' : undefined}
						className="w-full table-fixed border-collapse text-center text-xs sm:text-sm"
					>
						<caption className="sr-only">Enrollment by weekday and time</caption>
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
											const highlighted = isCellHighlighted(highlightedWindow, dayIndex, timeIndex);
											return (
												<td
													key={day}
													data-highlighted={highlighted ? 'true' : undefined}
													className={cn(
														'border-t px-0.5 py-1.5 text-xs font-medium tabular-nums transition-colors duration-150 sm:p-2 sm:text-sm',
														heatClass(value, maximum),
														highlighted && 'ring-2 ring-foreground ring-inset'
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
			)}
		</section>
	);
}
