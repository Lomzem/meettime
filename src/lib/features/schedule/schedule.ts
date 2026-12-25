import { Data, Effect, Schema } from 'effect';
import { snapshotDate, type IsoDate, type NonEmptyReadonlyArray } from './snapshot-date';

export const DAYS = [
	'Monday',
	'Tuesday',
	'Wednesday',
	'Thursday',
	'Friday',
	'Saturday',
	'Sunday'
] as const;

export type Day = (typeof DAYS)[number];

export const COURSE_LEVELS = ['<100', '100', '200', '300', '400', '500', '600', 'other'] as const;

export type CourseLevel = (typeof COURSE_LEVELS)[number];

export const COURSE_LEVEL_LABELS: Record<CourseLevel, string> = {
	'<100': '<100',
	'100': '100s',
	'200': '200s',
	'300': '300s',
	'400': '400s',
	'500': '500s',
	'600': '600s',
	other: 'Other'
};

export const CourseLevelSchema = Schema.Literals(COURSE_LEVELS);

const COURSE_LEVEL_SET: ReadonlySet<string> = new Set(COURSE_LEVELS);

export const INSTRUCTION_MODES = {
	P: 'include',
	H: 'include',
	S: 'include',
	X: 'include',
	T: 'include',
	I: 'exclude',
	J: 'exclude',
	K: 'exclude',
	U: 'exclude',
	V: 'exclude'
} as const satisfies Record<string, 'include' | 'exclude'>;

export type InstructionMode = keyof typeof INSTRUCTION_MODES;
export type InstructionModeDisposition = (typeof INSTRUCTION_MODES)[InstructionMode];

const MatrixSchema = Schema.Array(Schema.Array(Schema.Int));

export const TermSchema = Schema.Struct({
	code: Schema.String,
	label: Schema.String
});

export const SubjectScheduleSchema = Schema.Struct({
	code: Schema.String,
	label: Schema.String,
	levels: Schema.Record(CourseLevelSchema, Schema.optionalKey(MatrixSchema))
});

export const ScheduleDatasetSchema = Schema.Struct({
	schemaVersion: Schema.Literal(2),
	generatedAt: Schema.String,
	asOfDate: Schema.String,
	term: TermSchema,
	bucketMinutes: Schema.Literal(30),
	days: Schema.Array(Schema.String),
	times: Schema.Array(Schema.String),
	subjects: Schema.Array(SubjectScheduleSchema)
});

export type ScheduleDataset = typeof ScheduleDatasetSchema.Type;
export type SubjectSchedule = typeof SubjectScheduleSchema.Type;

export interface SourceMeeting {
	readonly days: string;
	readonly start_time: string;
	readonly end_time: string;
	readonly start_dt: string;
	readonly end_dt: string;
}

export interface SourceClass {
	readonly class_nbr: number;
	readonly subject: string;
	readonly subject_descr: string;
	readonly catalog_nbr: string;
	readonly instruction_mode: string;
	readonly enrollment_total: number;
	readonly meetings: ReadonlyArray<SourceMeeting>;
}

export interface AggregateOptions {
	readonly generatedAt: string;
	readonly asOfDate: IsoDate;
	readonly term: { readonly code: string; readonly label: string };
}

export class UnknownInstructionModeError extends Data.TaggedError('UnknownInstructionModeError')<{
	readonly instructionMode: string;
	readonly classNumber: number;
	readonly message: string;
}> {}

export class ScheduleAggregationError extends Data.TaggedError('ScheduleAggregationError')<{
	readonly message: string;
}> {}

export class ScheduleValidationError extends Data.TaggedError('ScheduleValidationError')<{
	readonly message: string;
	readonly cause?: unknown;
}> {}

export type ScheduleError =
	| UnknownInstructionModeError
	| ScheduleAggregationError
	| ScheduleValidationError;

interface DatedMeeting {
	readonly classNbr: number;
	readonly subject: string;
	readonly label: string;
	readonly level: CourseLevel;
	readonly day: Day;
	readonly start: number;
	readonly end: number;
	readonly startDate: IsoDate;
	readonly endDate: IsoDate;
	readonly enrollment: number;
}

const DAY_TOKENS: ReadonlyArray<readonly [string, Day]> = [
	['Mo', 'Monday'],
	['Tu', 'Tuesday'],
	['We', 'Wednesday'],
	['Th', 'Thursday'],
	['Fr', 'Friday'],
	['Sa', 'Saturday'],
	['Su', 'Sunday']
];
const BUCKET_MINUTES = 30;
const DISPLAY_START_MINUTES = 7 * 60;
const DISPLAY_END_MINUTES = 19 * 60;

export function parseCourseLevel(
	catalogNbr: string,
	classNbr: number
): Effect.Effect<CourseLevel, ScheduleAggregationError> {
	const trimmed = catalogNbr.trim();
	if (trimmed.length === 0) {
		return Effect.fail(
			new ScheduleAggregationError({ message: `Invalid catalog number for class ${classNbr}` })
		);
	}
	const match = /^(\d+)/.exec(trimmed);
	if (!match) return Effect.succeed('other');
	const num = Number(match[1]);
	if (num < 100) return Effect.succeed('<100');
	if (num >= 700) return Effect.succeed('other');
	return Effect.succeed(COURSE_LEVELS[Math.floor(num / 100)]);
}

function isValidIsoDate(value: string): boolean {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!match) return false;
	const [, year, month, day] = match;
	const date = new Date(`${value}T00:00:00Z`);
	return (
		date.getUTCFullYear() === Number(year) &&
		date.getUTCMonth() + 1 === Number(month) &&
		date.getUTCDate() === Number(day)
	);
}

function parseDate(value: string, field: string): Effect.Effect<IsoDate, ScheduleAggregationError> {
	const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
	if (!match)
		return Effect.fail(new ScheduleAggregationError({ message: `Invalid ${field}: ${value}` }));
	const [, month, day, year] = match;
	const iso = `${year}-${month}-${day}`;
	if (!isValidIsoDate(iso)) {
		return Effect.fail(new ScheduleAggregationError({ message: `Invalid ${field}: ${value}` }));
	}
	return Effect.succeed(iso);
}

function parseTime(value: string): Effect.Effect<number, ScheduleAggregationError> {
	const match = /^(\d{2})\.(\d{2})\.(\d{2})\.\d{6}$/.exec(value);
	if (!match) {
		return Effect.fail(new ScheduleAggregationError({ message: `Invalid meeting time: ${value}` }));
	}
	const [, hours, minutes, seconds] = match.map(Number);
	if (hours > 23 || minutes > 59 || seconds > 59) {
		return Effect.fail(new ScheduleAggregationError({ message: `Invalid meeting time: ${value}` }));
	}
	return Effect.succeed(hours * 60 + minutes + seconds / 60);
}

function parseDays(value: string): Effect.Effect<readonly Day[], ScheduleAggregationError> {
	const days: Day[] = [];
	let remaining = value;
	while (remaining.length > 0) {
		const token = DAY_TOKENS.find(([candidate]) => remaining.startsWith(candidate));
		if (!token) {
			return Effect.fail(
				new ScheduleAggregationError({ message: `Invalid meeting days: ${value}` })
			);
		}
		days.push(token[1]);
		remaining = remaining.slice(token[0].length);
	}
	if (days.length === 0 || new Set(days).size !== days.length) {
		return Effect.fail(new ScheduleAggregationError({ message: `Invalid meeting days: ${value}` }));
	}
	return Effect.succeed(days);
}

function formatTime(minutes: number): string {
	return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

function lookupInstructionMode(mode: string): InstructionModeDisposition | undefined {
	return Object.hasOwn(INSTRUCTION_MODES, mode)
		? INSTRUCTION_MODES[mode as InstructionMode]
		: undefined;
}

function hasAnyTimeField(meeting: SourceMeeting): boolean {
	return meeting.start_time !== '' || meeting.end_time !== '';
}

function deduplicateClasses(
	input: ReadonlyArray<SourceClass>
): Effect.Effect<ReadonlyMap<number, SourceClass>, ScheduleAggregationError> {
	const classes = new Map<number, SourceClass>();
	for (const item of input) {
		if (!Number.isInteger(item.class_nbr)) {
			return Effect.fail(new ScheduleAggregationError({ message: 'Invalid class number' }));
		}
		if (!Number.isInteger(item.enrollment_total) || item.enrollment_total < 0) {
			return Effect.fail(
				new ScheduleAggregationError({
					message: `Invalid enrollment for class ${item.class_nbr}`
				})
			);
		}
		const existing = classes.get(item.class_nbr);
		if (existing && JSON.stringify(existing) !== JSON.stringify(item)) {
			return Effect.fail(
				new ScheduleAggregationError({
					message: `Conflicting duplicate class ${item.class_nbr}`
				})
			);
		}
		classes.set(item.class_nbr, item);
	}
	return Effect.succeed(classes);
}

function parseClassMeeting(
	item: SourceClass,
	meeting: SourceMeeting,
	level: CourseLevel
): Effect.Effect<readonly DatedMeeting[], ScheduleAggregationError> {
	return Effect.gen(function* () {
		const noStart = meeting.start_time === '';
		const noEnd = meeting.end_time === '';
		if (noStart && noEnd) return [];
		if (noStart !== noEnd) {
			return yield* Effect.fail(
				new ScheduleAggregationError({
					message: `Incomplete meeting time for class ${item.class_nbr}`
				})
			);
		}
		if (meeting.days === 'TBA' || meeting.days === '') {
			return yield* Effect.fail(
				new ScheduleAggregationError({
					message: `Timed meeting without days for class ${item.class_nbr}`
				})
			);
		}

		const startDate = yield* parseDate(meeting.start_dt, 'meeting start date');
		const endDate = yield* parseDate(meeting.end_dt, 'meeting end date');
		if (startDate > endDate) {
			return yield* Effect.fail(
				new ScheduleAggregationError({
					message: `Invalid meeting date range for class ${item.class_nbr}`
				})
			);
		}

		const start = yield* parseTime(meeting.start_time);
		const end = yield* parseTime(meeting.end_time);
		if (end <= start) {
			return yield* Effect.fail(
				new ScheduleAggregationError({
					message: `Invalid meeting time range for class ${item.class_nbr}`
				})
			);
		}

		const days = yield* parseDays(meeting.days);
		const subject = item.subject.trim();
		const label = item.subject_descr.trim();
		return days.map((day) => ({
			classNbr: item.class_nbr,
			subject,
			label,
			level,
			day,
			start,
			end,
			startDate,
			endDate,
			enrollment: item.enrollment_total
		}));
	});
}

function collectClassMeetings(
	item: SourceClass
): Effect.Effect<readonly DatedMeeting[], UnknownInstructionModeError | ScheduleAggregationError> {
	return Effect.gen(function* () {
		const hasTimedMeetings = item.meetings.some(hasAnyTimeField);
		if (!hasTimedMeetings) return [];

		const disposition = lookupInstructionMode(item.instruction_mode);
		if (disposition === undefined) {
			return yield* Effect.fail(
				new UnknownInstructionModeError({
					instructionMode: item.instruction_mode,
					classNumber: item.class_nbr,
					message: `Unknown instruction mode ${item.instruction_mode} for class ${item.class_nbr}`
				})
			);
		}
		if (disposition === 'exclude') return [];

		if (!item.subject.trim() || !item.subject_descr.trim()) {
			return yield* Effect.fail(
				new ScheduleAggregationError({ message: `Invalid subject for class ${item.class_nbr}` })
			);
		}

		const level = yield* parseCourseLevel(item.catalog_nbr, item.class_nbr);

		const collected: DatedMeeting[] = [];
		for (const meeting of item.meetings) {
			const parsed = yield* parseClassMeeting(item, meeting, level);
			collected.push(...parsed);
		}
		return collected;
	});
}

function deduplicateDatedMeetings(meetings: ReadonlyArray<DatedMeeting>): readonly DatedMeeting[] {
	const seen = new Set<string>();
	const unique: DatedMeeting[] = [];
	for (const meeting of meetings) {
		const key = `${meeting.classNbr}|${meeting.day}|${meeting.start}|${meeting.end}|${meeting.startDate}|${meeting.endDate}`;
		if (seen.has(key)) continue;
		seen.add(key);
		unique.push(meeting);
	}
	return unique;
}

function filterActiveMeetings(
	meetings: ReadonlyArray<DatedMeeting>,
	asOfDate: IsoDate
): readonly DatedMeeting[] {
	const seen = new Set<string>();
	const active: DatedMeeting[] = [];
	for (const meeting of meetings) {
		if (asOfDate < meeting.startDate || asOfDate > meeting.endDate) continue;
		const key = `${meeting.classNbr}|${meeting.day}|${meeting.start}|${meeting.end}`;
		if (seen.has(key)) continue;
		seen.add(key);
		active.push(meeting);
	}
	return active;
}

function addMeetingToBuckets(
	row: number[],
	bucketStarts: readonly number[],
	meeting: DatedMeeting
): void {
	for (let timeIndex = 0; timeIndex < bucketStarts.length; timeIndex += 1) {
		const bucketStart = bucketStarts[timeIndex];
		if (bucketStart < meeting.end && bucketStart + BUCKET_MINUTES > meeting.start) {
			row[timeIndex] += meeting.enrollment;
		}
	}
}

function addMeetingToLevelMap(
	levelMap: Map<CourseLevel, number[][]>,
	meeting: DatedMeeting,
	bucketStarts: readonly number[]
): void {
	if (meeting.enrollment === 0) return;
	let matrix = levelMap.get(meeting.level);
	if (!matrix) {
		matrix = DAYS.map(() => bucketStarts.map(() => 0));
		levelMap.set(meeting.level, matrix);
	}
	const dayIndex = DAYS.indexOf(meeting.day);
	addMeetingToBuckets(matrix[dayIndex], bucketStarts, meeting);
}

function serializeLevelMap(
	levelMap: ReadonlyMap<CourseLevel, number[][]>
): SubjectSchedule['levels'] {
	const levels: Partial<Record<CourseLevel, readonly (readonly number[])[]>> = {};
	for (const level of COURSE_LEVELS) {
		const matrix = levelMap.get(level);
		if (matrix) levels[level] = matrix;
	}
	return levels;
}

function buildSubjects(
	activeMeetings: ReadonlyArray<DatedMeeting>,
	bucketStarts: readonly number[]
): Effect.Effect<readonly SubjectSchedule[], ScheduleAggregationError> {
	const subjectLabels = new Map<string, string>();
	const subjectLevels = new Map<string, Map<CourseLevel, number[][]>>();

	for (const meeting of activeMeetings) {
		const existingLabel = subjectLabels.get(meeting.subject);
		if (existingLabel && existingLabel !== meeting.label) {
			return Effect.fail(
				new ScheduleAggregationError({ message: `Conflicting label for ${meeting.subject}` })
			);
		}
		subjectLabels.set(meeting.subject, meeting.label);
		let levelMap = subjectLevels.get(meeting.subject);
		if (!levelMap) {
			levelMap = new Map();
			subjectLevels.set(meeting.subject, levelMap);
		}
		addMeetingToLevelMap(levelMap, meeting, bucketStarts);
	}

	const subjects = [...subjectLevels.entries()]
		.map(([code, levelMap]) => ({
			code,
			label: subjectLabels.get(code)!,
			levels: serializeLevelMap(levelMap)
		}))
		.sort((left, right) => left.label.localeCompare(right.label));
	return Effect.succeed(subjects);
}

function computeBucketRange(activeMeetings: ReadonlyArray<DatedMeeting>): {
	readonly firstBucket: number;
	readonly lastBucket: number;
} {
	let firstBucket = DISPLAY_START_MINUTES;
	let lastBucket = DISPLAY_END_MINUTES;
	for (const meeting of activeMeetings) {
		const meetingStart = Math.floor(meeting.start / BUCKET_MINUTES) * BUCKET_MINUTES;
		const meetingEnd = Math.ceil(meeting.end / BUCKET_MINUTES) * BUCKET_MINUTES - BUCKET_MINUTES;
		if (meetingStart < firstBucket) firstBucket = meetingStart;
		if (meetingEnd > lastBucket) lastBucket = meetingEnd;
	}
	return { firstBucket, lastBucket };
}

export function aggregateSchedule(
	input: ReadonlyArray<SourceClass>,
	options: AggregateOptions
): Effect.Effect<ScheduleDataset, ScheduleError> {
	return Effect.gen(function* () {
		if (!isValidIsoDate(options.asOfDate)) {
			return yield* Effect.fail(new ScheduleAggregationError({ message: 'Invalid asOfDate' }));
		}

		const classes = yield* deduplicateClasses(input);
		const rawMeetings: DatedMeeting[] = [];
		for (const item of classes.values()) {
			const parsed = yield* collectClassMeetings(item);
			rawMeetings.push(...parsed);
		}

		const datedMeetings = deduplicateDatedMeetings(rawMeetings);
		if (datedMeetings.length === 0) {
			return yield* Effect.fail(
				new ScheduleAggregationError({ message: 'No active in-person meetings found' })
			);
		}

		const chosenAsOfDate = snapshotDate(
			datedMeetings as NonEmptyReadonlyArray<DatedMeeting>,
			options.asOfDate
		);
		const activeMeetings = filterActiveMeetings(datedMeetings, chosenAsOfDate);
		if (activeMeetings.length === 0) {
			return yield* Effect.fail(
				new ScheduleAggregationError({ message: 'No active in-person meetings found' })
			);
		}

		const { firstBucket, lastBucket } = computeBucketRange(activeMeetings);
		const bucketStarts = Array.from(
			{ length: (lastBucket - firstBucket) / BUCKET_MINUTES + 1 },
			(_, index) => firstBucket + index * BUCKET_MINUTES
		);
		const times = bucketStarts.map(formatTime);
		const subjects = yield* buildSubjects(activeMeetings, bucketStarts);

		const dataset: ScheduleDataset = {
			schemaVersion: 2,
			generatedAt: options.generatedAt,
			asOfDate: chosenAsOfDate,
			term: options.term,
			bucketMinutes: BUCKET_MINUTES,
			days: [...DAYS],
			times,
			subjects
		};
		return yield* validateDataset(dataset);
	});
}

function validateTimes(times: readonly string[]): Effect.Effect<void, ScheduleValidationError> {
	let previousTime: number | undefined;
	for (const time of times) {
		if (!/^(?:[01]\d|2[0-3]):(?:00|30)$/.test(time)) {
			return Effect.fail(new ScheduleValidationError({ message: `Invalid dataset time: ${time}` }));
		}
		const [hours, minutes] = time.split(':').map(Number);
		const currentTime = hours * 60 + minutes;
		if (previousTime !== undefined && currentTime === previousTime) {
			return Effect.fail(
				new ScheduleValidationError({ message: `Duplicate dataset time: ${time}` })
			);
		}
		if (previousTime !== undefined && currentTime < previousTime) {
			return Effect.fail(
				new ScheduleValidationError({ message: `Unordered dataset time: ${time}` })
			);
		}
		if (previousTime !== undefined && currentTime !== previousTime + BUCKET_MINUTES) {
			return Effect.fail(
				new ScheduleValidationError({
					message: `Dataset times must use ${BUCKET_MINUTES}-minute increments`
				})
			);
		}
		previousTime = currentTime;
	}
	return Effect.void;
}

function checkRawSubjectLevelKeys(
	rawSubject: unknown
): Effect.Effect<void, ScheduleValidationError> {
	if (typeof rawSubject !== 'object' || rawSubject === null || !('levels' in rawSubject)) {
		return Effect.void;
	}
	const rawLevels = rawSubject.levels;
	if (typeof rawLevels !== 'object' || rawLevels === null || Array.isArray(rawLevels)) {
		return Effect.void;
	}
	for (const key of Object.keys(rawLevels)) {
		if (!COURSE_LEVEL_SET.has(key)) {
			return Effect.fail(
				new ScheduleValidationError({ message: `Unknown course level key: ${key}` })
			);
		}
	}
	return Effect.void;
}

function rejectUnknownLevelKeys(input: unknown): Effect.Effect<void, ScheduleValidationError> {
	if (
		typeof input !== 'object' ||
		input === null ||
		!('subjects' in input) ||
		!Array.isArray(input.subjects)
	) {
		return Effect.void;
	}
	const rawSubjects: readonly unknown[] = input.subjects;
	return Effect.gen(function* () {
		for (const rawSubject of rawSubjects) {
			yield* checkRawSubjectLevelKeys(rawSubject);
		}
	});
}

function validateMatrix(
	code: string,
	level: CourseLevel,
	matrix: ReadonlyArray<ReadonlyArray<number>>,
	dayCount: number,
	timeCount: number
): Effect.Effect<void, ScheduleValidationError> {
	if (matrix.length !== dayCount) {
		return Effect.fail(
			new ScheduleValidationError({ message: `Invalid day matrix for ${code} (${level})` })
		);
	}
	for (const row of matrix) {
		const invalidRow =
			row.length !== timeCount || row.some((value) => !Number.isInteger(value) || value < 0);
		if (invalidRow) {
			return Effect.fail(
				new ScheduleValidationError({ message: `Invalid values for ${code} (${level})` })
			);
		}
	}
	return Effect.void;
}

function validateSubjectLevels(
	subject: SubjectSchedule,
	dayCount: number,
	timeCount: number
): Effect.Effect<void, ScheduleValidationError> {
	return Effect.gen(function* () {
		for (const level of COURSE_LEVELS) {
			const matrix = subject.levels[level];
			if (matrix === undefined) continue;
			yield* validateMatrix(subject.code, level, matrix, dayCount, timeCount);
		}
	});
}

function isCanonicalInstant(value: string): boolean {
	const ms = Date.parse(value);
	return !Number.isNaN(ms) && new Date(ms).toISOString() === value;
}

export function validateDataset(
	input: unknown
): Effect.Effect<ScheduleDataset, ScheduleValidationError> {
	return Effect.gen(function* () {
		yield* rejectUnknownLevelKeys(input);

		const dataset = yield* Schema.decodeUnknownEffect(ScheduleDatasetSchema)(input).pipe(
			Effect.mapError(
				(cause) =>
					new ScheduleValidationError({ message: 'Dataset schema validation failed', cause })
			)
		);

		if (dataset.subjects.length === 0 || dataset.times.length === 0) {
			return yield* Effect.fail(new ScheduleValidationError({ message: 'Dataset is empty' }));
		}

		if (!isValidIsoDate(dataset.asOfDate)) {
			return yield* Effect.fail(
				new ScheduleValidationError({ message: `Invalid dataset asOfDate: ${dataset.asOfDate}` })
			);
		}

		if (!isCanonicalInstant(dataset.generatedAt)) {
			return yield* Effect.fail(
				new ScheduleValidationError({
					message: `Invalid dataset generatedAt: ${dataset.generatedAt}`
				})
			);
		}

		if (dataset.term.code.trim().length === 0 || dataset.term.label.trim().length === 0) {
			return yield* Effect.fail(
				new ScheduleValidationError({ message: 'Dataset term is invalid' })
			);
		}

		yield* validateTimes(dataset.times);

		if (
			dataset.days.length !== DAYS.length ||
			dataset.days.some((day, index) => day !== DAYS[index])
		) {
			return yield* Effect.fail(
				new ScheduleValidationError({ message: 'Dataset days are invalid' })
			);
		}

		const subjectCodes = new Set<string>();
		for (const subject of dataset.subjects) {
			if (
				subject.code.trim().length === 0 ||
				subject.label.trim().length === 0 ||
				subjectCodes.has(subject.code)
			) {
				return yield* Effect.fail(
					new ScheduleValidationError({ message: 'Dataset subjects are invalid' })
				);
			}
			subjectCodes.add(subject.code);
			yield* validateSubjectLevels(subject, dataset.days.length, dataset.times.length);
		}

		return dataset;
	});
}

const UPDATED_DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
	timeZone: 'America/Los_Angeles',
	dateStyle: 'medium'
});

export function formatUpdatedDate(dataset: Pick<ScheduleDataset, 'generatedAt'>): string {
	return UPDATED_DATE_FORMAT.format(new Date(dataset.generatedAt));
}

function collectSubjectMatrices(
	subject: SubjectSchedule,
	levels: readonly CourseLevel[]
): ReadonlyArray<ReadonlyArray<ReadonlyArray<number>>> {
	const matrices: Array<ReadonlyArray<ReadonlyArray<number>>> = [];
	for (const level of levels) {
		const matrix = subject.levels[level];
		if (matrix) matrices.push(matrix);
	}
	return matrices;
}

export function sumSelectedSubjects(
	dataset: ScheduleDataset,
	selectedCodes: ReadonlySet<string>,
	selectedLevels?: ReadonlySet<CourseLevel>
): number[][] {
	const activeLevels =
		selectedLevels && selectedLevels.size > 0
			? COURSE_LEVELS.filter((level) => selectedLevels.has(level))
			: COURSE_LEVELS;
	const matrices = dataset.subjects
		.filter(({ code }) => selectedCodes.has(code))
		.flatMap((subject) => collectSubjectMatrices(subject, activeLevels));
	return dataset.days.map((_, dayIndex) =>
		dataset.times.map((_, timeIndex) =>
			matrices.reduce((sum, matrix) => sum + matrix[dayIndex][timeIndex], 0)
		)
	);
}

export function availableLevelsForSubjects(
	dataset: ScheduleDataset,
	selectedCodes: ReadonlySet<string>
): CourseLevel[] {
	const selectedSubjects = dataset.subjects.filter(({ code }) => selectedCodes.has(code));
	return COURSE_LEVELS.filter((level) =>
		selectedSubjects.some((subject) => subject.levels[level] !== undefined)
	);
}
