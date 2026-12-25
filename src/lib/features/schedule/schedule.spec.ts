import { Effect } from 'effect';
import { describe, expect, it } from 'vitest';
import {
	aggregateSchedule,
	availableLevelsForSubjects,
	formatUpdatedDate,
	parseCourseLevel,
	sumSelectedSubjects,
	validateDataset,
	type CourseLevel,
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
	catalog_nbr: '111',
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

function levelValue(
	dataset: ScheduleDataset,
	subject: string,
	level: CourseLevel,
	day: string,
	time: string
): number {
	const item = dataset.subjects.find(({ code }) => code === subject)!;
	const matrix = item.levels[level];
	if (!matrix) return 0;
	return matrix[dataset.days.indexOf(day)][dataset.times.indexOf(time)];
}

describe('parseCourseLevel', () => {
	it.each([
		['001L', '<100'],
		[' 51 ', '<100'],
		['130W', '100'],
		['211', '200'],
		['311', '300'],
		['440AW', '400'],
		['515', '500'],
		['699T', '600'],
		['700', 'other'],
		['800', 'other'],
		['ABC', 'other']
	] as const)('maps catalog number %s to %s', (catalogNbr, expected) => {
		expect(Effect.runSync(parseCourseLevel(catalogNbr, 1001))).toBe(expected);
	});

	it.each(['', '   '])('rejects empty catalog number %j', (catalogNbr) => {
		const error = Effect.runSync(Effect.flip(parseCourseLevel(catalogNbr, 1001)));
		expect(error._tag).toBe('ScheduleAggregationError');
		expect(error.message).toContain('Invalid catalog number');
	});
});

describe('dataset validation', () => {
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
		[{ generatedAt: '2026-09-15' }, 'Invalid dataset generatedAt'],
		[{ generatedAt: '2026-09-15T14:00:00' }, 'Invalid dataset generatedAt'],
		[{ generatedAt: '2026-02-30T00:00:00.000Z' }, 'Invalid dataset generatedAt'],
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

	it.each(['700', 'foo'])('rejects unknown course level key %s', (badKey) => {
		const base = validDataset();
		const validMatrix = base.subjects[0].levels['100']!;
		const subjects = [
			{
				...base.subjects[0],
				levels: { ...base.subjects[0].levels, [badKey]: validMatrix }
			}
		];
		const error = Effect.runSync(Effect.flip(validateDataset({ ...base, subjects })));
		expect(error._tag).toBe('ScheduleValidationError');
		expect(error.message).toContain(`Unknown course level key: ${badKey}`);
	});

	it('accepts a subject with empty levels', () => {
		const base = validDataset();
		const subjects = [{ ...base.subjects[0], levels: {} }];
		const validated = Effect.runSync(validateDataset({ ...base, subjects }));
		expect(validated.subjects[0].levels).toEqual({});
	});

	it('validates matrix dimensions and non-negative integer values per level', () => {
		const base = validDataset();
		const badDayCount = {
			...base,
			subjects: [{ ...base.subjects[0], levels: { '100': [[1, 2]] } }]
		};
		const dayError = Effect.runSync(Effect.flip(validateDataset(badDayCount)));
		expect(dayError._tag).toBe('ScheduleValidationError');
		expect(dayError.message).toContain('Invalid day matrix');

		const negativeMatrix = base.subjects[0].levels['100']!.map((row, rowIndex) =>
			row.map((cell, colIndex) => (rowIndex === 0 && colIndex === 0 ? -1 : cell))
		);
		const negError = Effect.runSync(
			Effect.flip(
				validateDataset({
					...base,
					subjects: [{ ...base.subjects[0], levels: { '100': negativeMatrix } }]
				})
			)
		);
		expect(negError._tag).toBe('ScheduleValidationError');
		expect(negError.message).toContain('Invalid values');
	});
});

describe('formatUpdatedDate', () => {
	it.each([
		['2026-12-22T07:59:59.999Z', 'Dec 21, 2026'],
		['2026-12-22T08:00:00.000Z', 'Dec 22, 2026'],
		['2026-07-02T06:59:59.999Z', 'Jul 1, 2026'],
		['2026-07-02T07:00:00.000Z', 'Jul 2, 2026']
	])('formats %s as the campus calendar date %s', (generatedAt, expected) => {
		expect(formatUpdatedDate({ generatedAt })).toBe(expected);
	});
});

describe('schedule aggregation', () => {
	it('expands one class across half-hour buckets and keeps the base display range', () => {
		const dataset = aggregateSync([course()]);
		expect(dataset.schemaVersion).toBe(2);
		expect(levelValue(dataset, 'CSCI', '100', 'Monday', '10:00')).toBe(30);
		expect(levelValue(dataset, 'CSCI', '100', 'Monday', '10:30')).toBe(30);

		const boundary = aggregateSync([
			course({ meetings: [meeting({ end_time: '10.30.00.000000' })] })
		]);
		expect(boundary.times[0]).toBe('07:00');
		expect(boundary.times.at(-1)).toBe('19:00');
		expect(levelValue(boundary, 'CSCI', '100', 'Monday', '10:30')).toBe(0);
	});

	it('aggregates by level, filters via sumSelectedSubjects, and lists available levels in canonical order', () => {
		const dataset = aggregateSync([
			course({ class_nbr: 1, catalog_nbr: '111', enrollment_total: 30 }),
			course({ class_nbr: 2, catalog_nbr: '440AW', enrollment_total: 20 }),
			course({
				class_nbr: 3,
				subject: 'MATH',
				subject_descr: 'Mathematics',
				catalog_nbr: '051',
				enrollment_total: 12
			}),
			course({
				class_nbr: 4,
				subject: 'MATH',
				subject_descr: 'Mathematics',
				catalog_nbr: '699T',
				enrollment_total: 8
			})
		]);
		const slotIndex = dataset.times.indexOf('10:00');

		expect(availableLevelsForSubjects(dataset, new Set(['CSCI', 'MATH']))).toEqual([
			'<100',
			'100',
			'400',
			'600'
		]);

		const allLevels = sumSelectedSubjects(dataset, new Set(['CSCI', 'MATH']));
		expect(allLevels[0][slotIndex]).toBe(70);

		const emptyLevelSet = sumSelectedSubjects(dataset, new Set(['CSCI', 'MATH']), new Set());
		expect(emptyLevelSet[0][slotIndex]).toBe(70);

		const filtered = sumSelectedSubjects(
			dataset,
			new Set(['CSCI', 'MATH']),
			new Set<CourseLevel>(['<100', '400'])
		);
		expect(filtered[0][slotIndex]).toBe(32);

		const absentLevel = sumSelectedSubjects(
			dataset,
			new Set(['CSCI']),
			new Set<CourseLevel>(['600'])
		);
		expect(absentLevel[0][slotIndex]).toBe(0);
	});

	it('omits all-zero level matrices and keeps zero-enrollment subjects with empty levels', () => {
		const dataset = aggregateSync([
			course({ class_nbr: 1, catalog_nbr: '111', enrollment_total: 30 }),
			course({ class_nbr: 2, catalog_nbr: '211', enrollment_total: 0 }),
			course({
				class_nbr: 3,
				subject: 'INST',
				subject_descr: 'Independent Study',
				catalog_nbr: '399',
				enrollment_total: 0
			})
		]);

		const csci = dataset.subjects.find(({ code }) => code === 'CSCI')!;
		expect(Object.keys(csci.levels)).toEqual(['100']);

		const inst = dataset.subjects.find(({ code }) => code === 'INST')!;
		expect(inst.levels).toEqual({});
		expect(availableLevelsForSubjects(dataset, new Set(['INST']))).toEqual([]);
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
			expect(levelValue(dataset, 'CSCI', '100', day, '09:30')).toBe(30);
			expect(levelValue(dataset, 'CSCI', '100', day, '10:30')).toBe(30);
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
				catalog_nbr: '204A',
				instruction_mode: 'T',
				enrollment_total: 15
			})
		]);
		expect(dataset.subjects.map(({ code }) => code)).toEqual(['CSCI', 'PHYS']);
		expect(levelValue(dataset, 'PHYS', '200', 'Monday', '10:00')).toBe(15);
	});

	it('checks timed meetings and excluded modes before validating catalog number or unknown mode', () => {
		const untimedBadCatalogAndMode = course({
			class_nbr: 2,
			subject: 'ART',
			subject_descr: 'Art',
			catalog_nbr: '',
			instruction_mode: 'Z',
			meetings: [meeting({ days: 'TBA', start_time: '', end_time: '' })]
		});
		const excludedBadCatalog = course({
			class_nbr: 3,
			subject: 'HIST',
			subject_descr: 'History',
			catalog_nbr: '   ',
			instruction_mode: 'J'
		});
		const dataset = aggregateSync([course(), untimedBadCatalogAndMode, excludedBadCatalog]);
		expect(dataset.subjects.map(({ code }) => code)).toEqual(['CSCI']);

		const timedUnknown = course({
			class_nbr: 4,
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
		expect(levelValue(dataset, 'CSCI', '100', 'Monday', '10:00')).toBe(30);
	});

	it('deduplicates repeated records and meetings within a class', () => {
		const duplicate = course({ meetings: [meeting(), meeting()] });
		const dataset = aggregateSync([duplicate, duplicate]);
		expect(levelValue(dataset, 'CSCI', '100', 'Monday', '10:00')).toBe(30);
	});

	it('keeps distinct combined listings as separate enrollment allocations', () => {
		const dataset = aggregateSync([
			course({ enrollment_total: 12 }),
			course({ class_nbr: 2, enrollment_total: 6 })
		]);
		expect(levelValue(dataset, 'CSCI', '100', 'Monday', '10:00')).toBe(18);
	});

	it.each([
		[course({ enrollment_total: -1 }), 'Invalid enrollment'],
		[course({ catalog_nbr: '   ' }), 'Invalid catalog number'],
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
