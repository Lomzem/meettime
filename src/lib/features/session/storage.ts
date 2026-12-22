import { Data, Effect, Schema } from 'effect';
import { COURSE_LEVELS, CourseLevelSchema, type CourseLevel } from '$lib/features/schedule';

export const SELECTED_SUBJECTS_KEY = 'meettime-selected-subjects';
export const SELECTED_LEVELS_KEY = 'meettime-selected-levels';

export class StorageError extends Data.TaggedError('StorageError')<{
	readonly message: string;
	readonly cause?: unknown;
}> {}

const SelectedCodesSchema = Schema.Array(Schema.String);
const SelectedLevelsSchema = Schema.Array(CourseLevelSchema);

function toStorageError(operation: string, cause: unknown): StorageError {
	return new StorageError({
		message: `${operation}: ${cause instanceof Error ? cause.message : String(cause)}`,
		cause
	});
}

export function getStorageItem(
	key: string,
	storage?: Storage
): Effect.Effect<string | null, StorageError> {
	return Effect.try({
		try: () => (storage ?? globalThis.localStorage).getItem(key),
		catch: (cause) => toStorageError(`read ${key}`, cause)
	});
}

export function setStorageItem(
	key: string,
	value: string,
	storage?: Storage
): Effect.Effect<void, StorageError> {
	return Effect.try({
		try: () => {
			(storage ?? globalThis.localStorage).setItem(key, value);
		},
		catch: (cause) => toStorageError(`write ${key}`, cause)
	});
}

export function decodeSelectedCodesJson(raw: string | null): Effect.Effect<readonly string[]> {
	if (raw === null) return Effect.succeed([]);
	return Effect.gen(function* () {
		const parsed = yield* Effect.try({
			try: () => JSON.parse(raw) as unknown,
			catch: (cause) => toStorageError('parse selected subjects', cause)
		});
		const codes = yield* Schema.decodeUnknownEffect(SelectedCodesSchema)(parsed);
		return [...new Set(codes.filter((code) => code.length > 0))];
	}).pipe(Effect.catch(() => Effect.succeed([] as readonly string[])));
}

export function readStoredSelectedCodes(storage?: Storage): Effect.Effect<readonly string[]> {
	return getStorageItem(SELECTED_SUBJECTS_KEY, storage).pipe(
		Effect.flatMap(decodeSelectedCodesJson),
		Effect.catch(() => Effect.succeed([] as readonly string[]))
	);
}

export function writeStoredSelectedCodes(
	codes: readonly string[],
	storage?: Storage
): Effect.Effect<void, StorageError> {
	return setStorageItem(SELECTED_SUBJECTS_KEY, JSON.stringify(codes), storage);
}

export function decodeSelectedLevelsJson(
	raw: string | null
): Effect.Effect<readonly CourseLevel[]> {
	if (raw === null) return Effect.succeed([]);
	return Effect.gen(function* () {
		const parsed = yield* Effect.try({
			try: () => JSON.parse(raw) as unknown,
			catch: (cause) => toStorageError('parse selected levels', cause)
		});
		const levels = yield* Schema.decodeUnknownEffect(SelectedLevelsSchema)(parsed);
		const levelSet = new Set(levels);
		return COURSE_LEVELS.filter((level) => levelSet.has(level));
	}).pipe(Effect.catch(() => Effect.succeed([] as readonly CourseLevel[])));
}

export function readStoredSelectedLevels(storage?: Storage): Effect.Effect<readonly CourseLevel[]> {
	return getStorageItem(SELECTED_LEVELS_KEY, storage).pipe(
		Effect.flatMap(decodeSelectedLevelsJson),
		Effect.catch(() => Effect.succeed([] as readonly CourseLevel[]))
	);
}

export function writeStoredSelectedLevels(
	levels: readonly CourseLevel[],
	storage?: Storage
): Effect.Effect<void, StorageError> {
	return setStorageItem(SELECTED_LEVELS_KEY, JSON.stringify(levels), storage);
}
