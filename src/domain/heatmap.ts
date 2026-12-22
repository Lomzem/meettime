import type { ScheduleDataset } from './schedule';

export type TimeFormat = '12h' | '24h';

export interface BestWindow {
	readonly dayIndex: number;
	readonly day: string;
	readonly startIndex: number;
	readonly endIndex: number;
	readonly startTime: string;
	readonly endTime: string;
	readonly peakEnrollment: number;
}

interface SlotWindow {
	readonly startIndex: number;
	readonly endIndex: number;
	readonly peakEnrollment: number;
}

const CORE_START_TIME = '09:00';
const CORE_LAST_ONE_HOUR_START = '16:00';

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

function addThirtyMinutes(time: string): string {
	const [hours, minutes] = time.split(':').map(Number);
	const total = hours * 60 + minutes + 30;
	const nextHours = Math.floor(total / 60);
	const nextMinutes = total % 60;
	return `${String(nextHours).padStart(2, '0')}:${String(nextMinutes).padStart(2, '0')}`;
}

function mergeAdjacentWindows(windows: readonly SlotWindow[]): readonly SlotWindow[] {
	const merged: SlotWindow[] = [];
	for (const window of windows) {
		const previous = merged.at(-1);
		if (previous && window.startIndex <= previous.endIndex + 1) {
			merged[merged.length - 1] = {
				startIndex: previous.startIndex,
				endIndex: Math.max(previous.endIndex, window.endIndex),
				peakEnrollment: previous.peakEnrollment
			};
			continue;
		}
		merged.push(window);
	}
	return merged;
}

function bestWindowForDay(
	times: ReadonlyArray<string>,
	dayTotals: ReadonlyArray<number>,
	dayIndex: number,
	day: string
): BestWindow | undefined {
	const candidates: SlotWindow[] = [];
	for (let index = 0; index + 1 < times.length; index += 1) {
		const time = times[index];
		if (time < CORE_START_TIME || time > CORE_LAST_ONE_HOUR_START) continue;
		const peakEnrollment = Math.max(dayTotals[index], dayTotals[index + 1]);
		candidates.push({ startIndex: index, endIndex: index + 1, peakEnrollment });
	}
	if (candidates.length === 0) return undefined;

	const minPeak = Math.min(...candidates.map((candidate) => candidate.peakEnrollment));
	const tied = candidates.filter((candidate) => candidate.peakEnrollment === minPeak);
	const merged = mergeAdjacentWindows(tied);
	const chosen = [...merged].sort((left, right) => {
		const spanDiff = right.endIndex - right.startIndex - (left.endIndex - left.startIndex);
		return spanDiff !== 0 ? spanDiff : left.startIndex - right.startIndex;
	})[0];

	return {
		dayIndex,
		day,
		startIndex: chosen.startIndex,
		endIndex: chosen.endIndex,
		startTime: times[chosen.startIndex],
		endTime: addThirtyMinutes(times[chosen.endIndex]),
		peakEnrollment: chosen.peakEnrollment
	};
}

export function rankBestWindows(
	dataset: Pick<ScheduleDataset, 'days' | 'times'>,
	totals: ReadonlyArray<ReadonlyArray<number>>,
	visibleDayCount: number,
	maxResults = 5
): BestWindow[] {
	const limit = Math.min(visibleDayCount, dataset.days.length, totals.length);
	const perDay: BestWindow[] = [];
	for (let dayIndex = 0; dayIndex < limit; dayIndex += 1) {
		const best = bestWindowForDay(
			dataset.times,
			totals[dayIndex],
			dayIndex,
			dataset.days[dayIndex]
		);
		if (best) perDay.push(best);
	}

	return perDay
		.sort((left, right) => {
			if (left.peakEnrollment !== right.peakEnrollment) {
				return left.peakEnrollment - right.peakEnrollment;
			}
			const spanDiff = right.endIndex - right.startIndex - (left.endIndex - left.startIndex);
			if (spanDiff !== 0) return spanDiff;
			if (left.dayIndex !== right.dayIndex) return left.dayIndex - right.dayIndex;
			return left.startIndex - right.startIndex;
		})
		.slice(0, maxResults);
}
