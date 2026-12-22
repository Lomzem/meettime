import type { TimeFormat } from '$lib/features/session';

export function formatTimeLabel(time: string, format: TimeFormat): string {
	if (format === '24h') return time;
	const [hours, minutes] = time.split(':').map(Number);
	const suffix = hours < 12 ? 'am' : 'pm';
	return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

export function getVisibleTimeIndexes(
	times: ReadonlyArray<string>,
	totals: ReadonlyArray<ReadonlyArray<number>>,
	visibleDayCount: number
): number[] {
	return times
		.map((time, index) => ({ time, index }))
		.filter(
			({ time, index }) =>
				(time >= '07:00' && time <= '19:00') ||
				totals.slice(0, visibleDayCount).some((dayTotals) => dayTotals[index] > 0)
		)
		.map(({ index }) => index);
}

export function heatClass(value: number, maximum: number): string {
	if (value === 0 || maximum === 0) return 'bg-muted text-muted-foreground';
	const ratio = value / maximum;
	if (ratio <= 0.2) return 'bg-chart-1/15 text-foreground';
	if (ratio <= 0.4) return 'bg-chart-1/30 text-foreground';
	if (ratio <= 0.8) return 'bg-chart-1/50 text-foreground';
	return 'bg-chart-1 text-primary-foreground';
}
