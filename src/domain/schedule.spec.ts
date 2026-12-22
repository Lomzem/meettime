import { Effect } from 'effect';
import { describe, expect, it } from 'vitest';
import {
	aggregateSchedule,
	sumSelectedSubjects,
	validateDataset,
	type ScheduleDataset,
	type SourceClass,
	type SourceMeeting
} from './schedule';

const options = {
	generatedAt: '2026-09-02T12:00:00.000Z',
	asOfDate: '2026-09-02',
	term: { code: '2268', label: 'Fall 2026' }
};

const meeting = (overrides: Partial<SourceMeeting> = {}): SourceMeeting => ({
	days: 'Mo',
	start_time: '10.00.00.000000',
	end_time: '10.50.00.000000',
	start_dt: '08/24/2026',
	end_dt: '12/18/2026',
	...overrides
});

const course = (overrides: Partial<SourceClass> = {}): SourceClass => ({
	class_nbr: 1,
	subject: 'CSCI',
	subject_descr: 'Computer Science',
	instruction_mode: 'P',
	enrollment_total: 30,
	meetings: [meeting()],
	...overrides
});

function aggregateSync(input: ReadonlyArray<SourceClass>, opts = options): ScheduleDataset {
	return Effect.runSync(aggregateSchedule(input, opts));
}

function aggregateErrorSync(input: ReadonlyArray<SourceClass>, opts = options) {
	return Effect.runSync(Effect.flip(aggregateSchedule(input, opts)));
}

function value(dataset: ScheduleDataset, subject: string, day: string, time: string) {
	const item = dataset.subjects.find(({ code }) => code === subject)!;
	return item.values[dataset.days.indexOf(day)][dataset.times.indexOf(time)];
}

describe('dataset time validation', () => {
	const validDataset = () =>
		aggregateSync([
			course({
				meetings: [meeting({ start_time: '09.00.00.000000', end_time: '10.00.00.000000' })]
			})
		]);

	it.each([
		[['9:00', '09:30'], 'Invalid dataset time'],
		[['09:00', '09:15'], 'Invalid dataset time'],
		[['09:00', '09:00'], 'Duplicate dataset time'],
		[['09:30', '09:00'], 'Unordered dataset time'],
		[['09:00', '10:00'], '30-minute increments']
	])('rejects invalid time labels', (times, message) => {
		const error = Effect.runSync(Effect.flip(validateDataset({ ...validDataset(), times })));
		expect(error._tag).toBe('ScheduleValidationError');
		expect(error.message).toContain(message);
	});

	it.each([
		[{ generatedAt: 'nope' }, 'Invalid dataset generatedAt'],
		[{ asOfDate: 'garbage' }, 'Invalid dataset asOfDate'],
		[{ term: { code: '   ', label: 'Fall 2026' } }, 'Dataset term is invalid'],
		[{ term: { code: '2268', label: '' } }, 'Dataset term is invalid']
	])('rejects invalid metadata fields', (overrides, message) => {
		const error = Effect.runSync(Effect.flip(validateDataset({ ...validDataset(), ...overrides })));
		expect(error._tag).toBe('ScheduleValidationError');
		expect(error.message).toContain(message);
	});

	it.each([
		{ code: '   ', label: 'Computer Science' },
		{ code: 'CSCI', label: '   ' }
	])('rejects blank subject code or label', (patch) => {
		const base = validDataset();
		const subjects = [{ ...base.subjects[0], ...patch }];
		const error = Effect.runSync(Effect.flip(validateDataset({ ...base, subjects })));
		expect(error._tag).toBe('ScheduleValidationError');
		expect(error.message).toContain('Dataset subjects are invalid');
	});
});

describe('schedule aggregation', () => {
	it('expands one class across half-hour buckets and keeps the base display range', () => {
		const dataset = aggregateSync([course()]);
		expect(value(dataset, 'CSCI', 'Monday', '10:00')).toBe(30);
		expect(value(dataset, 'CSCI', 'Monday', '10:30')).toBe(30);

		const boundary = aggregateSync([
			course({ meetings: [meeting({ end_time: '10.30.00.000000' })] })
		]);
		expect(boundary.times[0]).toBe('07:00');
		expect(boundary.times.at(-1)).toBe('19:00');
		expect(value(boundary, 'CSCI', 'Monday', '10:30')).toBe(0);
	});

	it('adds overlapping classes and selected subjects', () => {
		const dataset = aggregateSync([
			course(),
			course({ class_nbr: 2, enrollment_total: 20 }),
			course({
				class_nbr: 3,
				subject: 'MATH',
				subject_descr: 'Mathematics',
				enrollment_total: 12
			})
		]);
		expect(value(dataset, 'CSCI', 'Monday', '10:00')).toBe(50);
		const selected = sumSelectedSubjects(dataset, new Set(['CSCI', 'MATH']));
		expect(selected[0][dataset.times.indexOf('10:00')]).toBe(62);
	});

	it('expands meetings on several weekdays and several buckets', () => {
		const dataset = aggregateSync([
			course({
				meetings: [
					meeting({ days: 'MoWeFr', start_time: '09.30.00.000000', end_time: '11.00.00.000000' })
				]
			})
		]);
		for (const day of ['Monday', 'Wednesday', 'Friday']) {
			expect(value(dataset, 'CSCI', day, '09:30')).toBe(30);
			expect(value(dataset, 'CSCI', day, '10:30')).toBe(30);
		}
	});

	it('includes mode T and excludes online and inactive classes', () => {
		const dataset = aggregateSync([
			course(),
			course({
				class_nbr: 2,
				subject: 'MATH',
				subject_descr: 'Mathematics',
				instruction_mode: 'J'
			}),
			course({
				class_nbr: 3,
				subject: 'BIOL',
				subject_descr: 'Biological Sciences',
				meetings: [meeting({ start_dt: '10/01/2026' })]
			}),
			course({
				class_nbr: 4,
				subject: 'PHYS',
				subject_descr: 'Physics',
				instruction_mode: 'T',
				enrollment_total: 15
			})
		]);
		expect(dataset.subjects.map(({ code }) => code)).toEqual(['CSCI', 'PHYS']);
		expect(value(dataset, 'PHYS', 'Monday', '10:00')).toBe(15);
	});

	it('checks timed meetings before failing on an unknown instruction mode', () => {
		const untimedUnknown = course({
			class_nbr: 2,
			subject: 'ART',
			subject_descr: 'Art',
			instruction_mode: 'Z',
			meetings: [meeting({ days: 'TBA', start_time: '', end_time: '' })]
		});
		const dataset = aggregateSync([course(), untimedUnknown]);
		expect(dataset.subjects.map(({ code }) => code)).toEqual(['CSCI']);

		const timedUnknown = course({
			class_nbr: 3,
			instruction_mode: 'Z'
		});
		const error = aggregateErrorSync([timedUnknown]);
		expect(error._tag).toBe('UnknownInstructionModeError');
		expect(error.message).toContain('Unknown instruction mode Z');
	});

	it('applies Rule 2C snapshot date fallback and stores the chosen date in asOfDate', () => {
		const dataset = aggregateSync(
			[
				course({
					meetings: [meeting({ start_dt: '01/19/2027', end_dt: '05/14/2027' })]
				})
			],
			{
				generatedAt: '2026-12-21T12:00:00.000Z',
				asOfDate: '2026-12-21',
				term: { code: '2272', label: 'Spring 2027' }
			}
		);
		expect(dataset.asOfDate).toBe('2027-01-19');
		expect(value(dataset, 'CSCI', 'Monday', '10:00')).toBe(30);
	});

	it('deduplicates repeated records and meetings within a class', () => {
		const duplicate = course({ meetings: [meeting(), meeting()] });
		const dataset = aggregateSync([duplicate, duplicate]);
		expect(value(dataset, 'CSCI', 'Monday', '10:00')).toBe(30);
	});

	it('keeps distinct combined listings as separate enrollment allocations', () => {
		const dataset = aggregateSync([
			course({ enrollment_total: 12 }),
			course({ class_nbr: 2, enrollment_total: 6 })
		]);
		expect(value(dataset, 'CSCI', 'Monday', '10:00')).toBe(18);
	});

	it.each([
		[course({ enrollment_total: -1 }), 'Invalid enrollment'],
		[
			course({ meetings: [meeting({ start_time: '', end_time: '10.00.00.000000' })] }),
			'Incomplete meeting time'
		],
		[course({ meetings: [meeting({ days: 'MWF' })] }), 'Invalid meeting days'],
		[course({ instruction_mode: 'NEW' }), 'Unknown instruction mode'],
		[course({ meetings: [meeting({ start_time: '25.00.00.000000' })] }), 'Invalid meeting time']
	])('rejects malformed source records', (input, message) => {
		const error = aggregateErrorSync([input]);
		expect(error.message).toContain(message);
	});

	it('rejects conflicting duplicate class records', () => {
		const error = aggregateErrorSync([course(), course({ enrollment_total: 31 })]);
		expect(error._tag).toBe('ScheduleAggregationError');
		expect(error.message).toContain('Conflicting duplicate class');
	});
});
