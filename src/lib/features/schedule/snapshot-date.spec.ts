import { describe, expect, it } from 'vitest';
import { snapshotDate, type MeetingDateRange, type NonEmptyReadonlyArray } from './snapshot-date';

function repeat(range: MeetingDateRange, count: number): NonEmptyReadonlyArray<MeetingDateRange> {
	return [range, ...Array.from({ length: Math.max(0, count - 1) }, () => range)];
}

function ranges(
	first: NonEmptyReadonlyArray<MeetingDateRange>,
	...rest: readonly (readonly MeetingDateRange[])[]
): NonEmptyReadonlyArray<MeetingDateRange> {
	return [first[0], ...first.slice(1), ...rest.flat()];
}

describe('snapshotDate (Rule 2C)', () => {
	it('keeps today when active meetings meet the half-peak threshold', () => {
		const meetings = ranges(
			repeat({ startDate: '2026-08-24', endDate: '2026-12-11' }, 10),
			repeat({ startDate: '2026-10-01', endDate: '2026-12-11' }, 6)
		);
		expect(snapshotDate(meetings, '2026-09-02')).toBe('2026-09-02');
	});

	it('snaps pre-term Spring 2027 to the main term start, skipping small intersession', () => {
		const meetings = ranges(
			repeat({ startDate: '2027-01-04', endDate: '2027-01-15' }, 5),
			repeat({ startDate: '2027-01-19', endDate: '2027-05-14' }, 400)
		);
		expect(snapshotDate(meetings, '2026-12-21')).toBe('2027-01-19');
	});

	it('snaps Fall 2026 finals collapse back to the last full-instruction day', () => {
		const meetings = ranges(
			repeat({ startDate: '2026-08-24', endDate: '2026-12-11' }, 500),
			repeat({ startDate: '2026-08-24', endDate: '2026-12-18' }, 20)
		);
		expect(snapshotDate(meetings, '2026-12-15')).toBe('2026-12-11');
		expect(snapshotDate(meetings, '2026-12-21')).toBe('2026-12-11');
	});

	it('handles sparse Summer 2026 with six distinct date spans', () => {
		const meetings = ranges(
			[{ startDate: '2026-06-01', endDate: '2026-06-19' }],
			[{ startDate: '2026-06-08', endDate: '2026-06-26' }],
			[{ startDate: '2026-06-15', endDate: '2026-07-03' }],
			[{ startDate: '2026-06-29', endDate: '2026-07-17' }],
			[{ startDate: '2026-07-06', endDate: '2026-07-24' }],
			[{ startDate: '2026-07-20', endDate: '2026-08-07' }]
		);
		expect(snapshotDate(meetings, '2026-05-20')).toBe('2026-06-08');
		expect(snapshotDate(meetings, '2026-06-16')).toBe('2026-06-16');
		expect(snapshotDate(meetings, '2026-08-15')).toBe('2026-07-24');
	});

	it('picks the nearest qualifying session in multi-session Summer', () => {
		const meetings = ranges(
			repeat({ startDate: '2026-06-01', endDate: '2026-07-02' }, 25),
			repeat({ startDate: '2026-07-06', endDate: '2026-08-07' }, 25)
		);
		expect(snapshotDate(meetings, '2026-07-03')).toBe('2026-07-02');
		expect(snapshotDate(meetings, '2026-07-05')).toBe('2026-07-06');
	});

	it('prefers the earlier date on an exact distance tie', () => {
		const meetings = ranges(
			repeat({ startDate: '2026-06-01', endDate: '2026-06-10' }, 10),
			repeat({ startDate: '2026-06-20', endDate: '2026-06-30' }, 10)
		);
		expect(snapshotDate(meetings, '2026-06-15')).toBe('2026-06-10');
	});

	it('tolerates a moderate single-day workshop spike and jumps only when the spike dominates', () => {
		const moderateSpike = ranges(
			repeat({ startDate: '2027-01-19', endDate: '2027-05-14' }, 100),
			repeat({ startDate: '2027-03-15', endDate: '2027-03-15' }, 80)
		);
		expect(snapshotDate(moderateSpike, '2027-02-01')).toBe('2027-02-01');

		const dominantSpike = ranges(
			repeat({ startDate: '2027-01-19', endDate: '2027-05-14' }, 100),
			repeat({ startDate: '2027-03-15', endDate: '2027-03-15' }, 120)
		);
		expect(snapshotDate(dominantSpike, '2027-02-01')).toBe('2027-03-15');
	});
});
