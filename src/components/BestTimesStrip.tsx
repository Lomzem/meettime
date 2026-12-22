import { cn } from 'cn';
import { formatTimeLabel, type BestWindow, type TimeFormat } from '../domain/heatmap';
import { Button } from './ui/button';

export interface BestTimesStripProps {
	readonly windows: readonly BestWindow[];
	readonly timeFormat: TimeFormat;
	readonly activeWindowKey: string | null;
	readonly onToggleWindow: (window: BestWindow) => void;
}

export function bestWindowKey(window: BestWindow): string {
	return `${window.dayIndex}:${window.startIndex}:${window.endIndex}`;
}

function formatCoreRange(timeFormat: TimeFormat): string {
	const start = formatTimeLabel('09:00', timeFormat).replace(':00 ', ' ');
	const end = formatTimeLabel('17:00', timeFormat).replace(':00 ', ' ');
	return `${start}–${end}`;
}

export function BestTimesStrip({
	windows,
	timeFormat,
	activeWindowKey,
	onToggleWindow
}: BestTimesStripProps) {
	if (windows.length === 0) return null;

	return (
		<section aria-labelledby="best-times-heading" className="flex min-w-0 flex-col gap-2">
			<h2 id="best-times-heading" className="text-xs font-medium text-muted-foreground sm:text-sm">
				Best meeting times ({formatCoreRange(timeFormat)}, peak enrollment)
			</h2>
			<div className="flex flex-wrap gap-2">
				{windows.map((window) => {
					const key = bestWindowKey(window);
					const isActive = activeWindowKey === key;
					const range = `${formatTimeLabel(window.startTime, timeFormat)}–${formatTimeLabel(window.endTime, timeFormat)}`;
					return (
						<Button
							key={key}
							variant="outline"
							aria-pressed={isActive}
							onClick={() => onToggleWindow(window)}
							className={cn(
								'h-auto max-w-full shrink flex-wrap justify-start gap-x-1.5 gap-y-0.5 px-2.5 py-1.5 text-left text-xs font-normal whitespace-normal sm:text-sm',
								isActive
									? 'border-primary bg-accent text-accent-foreground hover:bg-accent hover:text-accent-foreground'
									: 'border-border bg-card text-card-foreground hover:bg-muted'
							)}
						>
							<span className="font-medium">{window.day}</span>
							<span className="tabular-nums">{range}</span>
							<span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
								{window.peakEnrollment} peak
							</span>
						</Button>
					);
				})}
			</div>
		</section>
	);
}
