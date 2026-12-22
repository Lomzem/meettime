import { describe, expect, it } from 'vitest';
import { formatTimeLabel, getVisibleTimeIndexes, heatClass } from './heatmap';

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
