import { describe, expect, it } from 'vitest';
import { DAYS } from './schedule';
import { formatTimeLabel, getVisibleTimeIndexes, heatClass, rankBestWindows } from './heatmap';

describe('formatTimeLabel', () => {
	it.each([
		['00:00', '12:00 am'],
		['06:30', '6:30 am'],
		['12:00', '12:00 pm'],
		['13:30', '1:30 pm']
	])('formats 12-hour boundaries', (time, expected) => {
		expect(formatTimeLabel(time, '12h')).toBe(expected);
	});

	it('keeps validated labels unchanged in 24-hour mode', () => {
		expect(formatTimeLabel('13:30', '24h')).toBe('13:30');
	});
});

describe('getVisibleTimeIndexes', () => {
	const times = ['06:30', '07:00', '07:30', '19:00', '19:30', '20:00'];
	const totals = [
		[2, 0, 0, 0, 0, 0],
		[0, 0, 0, 0, 0, 0],
		[0, 0, 0, 0, 0, 0],
		[0, 0, 0, 0, 0, 0],
		[0, 0, 0, 0, 0, 0],
		[0, 0, 0, 0, 0, 4],
		[0, 0, 0, 0, 0, 0]
	];

	it('always includes the base range and active rows outside it', () => {
		expect(getVisibleTimeIndexes(times, totals, 5)).toEqual([0, 1, 2, 3]);
		expect(getVisibleTimeIndexes(times, totals, 7)).toEqual([0, 1, 2, 3, 5]);
	});

	it('hides empty rows outside the base range', () => {
		expect(
			getVisibleTimeIndexes(
				times,
				totals.map(() => [0, 0, 0, 0, 0, 0]),
				7
			)
		).toEqual([1, 2, 3]);
	});
});

describe('heatClass', () => {
	it('maps ratios onto muted and chart intensity classes', () => {
		expect(heatClass(0, 100)).toContain('bg-muted');
		expect(heatClass(10, 0)).toContain('bg-muted');
		expect(heatClass(20, 100)).toContain('bg-chart-1/15');
		expect(heatClass(40, 100)).toContain('bg-chart-1/30');
		expect(heatClass(80, 100)).toContain('bg-chart-1/50');
		expect(heatClass(81, 100)).toBe('bg-chart-1 text-primary-foreground');
	});
});

describe('rankBestWindows', () => {
	const times = [
		'08:00',
		'08:30',
		'09:00',
		'09:30',
		'10:00',
		'10:30',
		'11:00',
		'11:30',
		'16:00',
		'16:30',
		'17:00',
		'17:30'
	];

	it('ranks 1-hour windows within 09:00-17:00 by peak enrollment and merges adjacent ties', () => {
		const totals = [
			[0, 0, 50, 50, 10, 10, 10, 50, 40, 40, 0, 0],
			[0, 0, 20, 5, 25, 25, 25, 25, 25, 25, 0, 0],
			[0, 0, 30, 30, 30, 30, 30, 30, 5, 12, 0, 0],
			[0, 0, 40, 40, 40, 40, 40, 40, 40, 40, 0, 0],
			[0, 0, 15, 15, 15, 15, 15, 15, 15, 15, 0, 0],
			[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
			[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
		];

		const windows = rankBestWindows({ days: [...DAYS], times }, totals, 5, 3);
		expect(windows).toHaveLength(3);
		expect(windows[0]).toEqual({
			dayIndex: 0,
			day: 'Monday',
			startIndex: 4,
			endIndex: 6,
			startTime: '10:00',
			endTime: '11:30',
			peakEnrollment: 10
		});
		expect(windows[1]).toEqual({
			dayIndex: 2,
			day: 'Wednesday',
			startIndex: 8,
			endIndex: 9,
			startTime: '16:00',
			endTime: '17:00',
			peakEnrollment: 12
		});
		expect(windows[2].day).toBe('Friday');
		expect(windows[2].peakEnrollment).toBe(15);
	});

	it('respects visibleDayCount when weekends are enabled', () => {
		const totals = DAYS.map((_, dayIndex) => times.map(() => (dayIndex < 5 ? 50 : 0)));

		const weekdaysOnly = rankBestWindows({ days: [...DAYS], times }, totals, 5, 5);
		expect(weekdaysOnly.every((window) => window.dayIndex < 5)).toBe(true);

		const withWeekends = rankBestWindows({ days: [...DAYS], times }, totals, 7, 3);
		expect(withWeekends.slice(0, 2).map((window) => window.day)).toEqual(['Saturday', 'Sunday']);
		expect(withWeekends[0].peakEnrollment).toBe(0);
	});
});
