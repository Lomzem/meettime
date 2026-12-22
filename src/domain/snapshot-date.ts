export type IsoDate = string;

export type NonEmptyReadonlyArray<T> = readonly [T, ...T[]];

export interface MeetingDateRange {
	readonly startDate: IsoDate;
	readonly endDate: IsoDate;
}

interface ActiveSegment {
	readonly start: number;
	readonly end: number;
	readonly count: number;
}

const MS_PER_DAY = 86_400_000;

function toEpochDay(iso: IsoDate): number {
	const [year, month, day] = iso.split('-').map(Number);
	return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

function fromEpochDay(day: number): IsoDate {
	return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

function buildSegments(meetings: NonEmptyReadonlyArray<MeetingDateRange>): {
	readonly segments: readonly ActiveSegment[];
	readonly peak: number;
} {
	const deltas = new Map<number, number>();
	for (const meeting of meetings) {
		const start = toEpochDay(meeting.startDate);
		const endExclusive = toEpochDay(meeting.endDate) + 1;
		deltas.set(start, (deltas.get(start) ?? 0) + 1);
		deltas.set(endExclusive, (deltas.get(endExclusive) ?? 0) - 1);
	}

	const eventDays = [...deltas.keys()].sort((left, right) => left - right);
	const segments: ActiveSegment[] = [];
	let active = 0;
	let peak = 0;

	for (let index = 0; index < eventDays.length; index += 1) {
		const day = eventDays[index];
		active += deltas.get(day) ?? 0;
		peak = Math.max(peak, active);
		const nextDay = eventDays[index + 1];
		if (nextDay !== undefined && active > 0) {
			segments.push({ start: day, end: nextDay - 1, count: active });
		}
	}

	return { segments, peak };
}

export function snapshotDate(
	meetings: NonEmptyReadonlyArray<MeetingDateRange>,
	today: IsoDate
): IsoDate {
	const { segments, peak } = buildSegments(meetings);
	const threshold = Math.ceil(peak / 2);
	const todayDay = toEpochDay(today);

	let bestDay = segments[0].start;
	let bestDistance = Number.POSITIVE_INFINITY;

	for (const segment of segments) {
		if (segment.count < threshold) continue;
		const candidate = Math.min(Math.max(todayDay, segment.start), segment.end);
		const distance = Math.abs(candidate - todayDay);
		if (distance < bestDistance || (distance === bestDistance && candidate < bestDay)) {
			bestDistance = distance;
			bestDay = candidate;
		}
	}

	return fromEpochDay(bestDay);
}
