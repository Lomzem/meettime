import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Data, Effect } from 'effect';
import {
	aggregateSchedule,
	validateDataset,
	type ScheduleDataset,
	type ScheduleValidationError,
	type SourceClass
} from './schedule';

export { aggregateSchedule, validateDataset, type ScheduleDataset, type SourceClass };

export class ScheduleFileError extends Data.TaggedError('ScheduleFileError')<{
	readonly message: string;
	readonly cause?: unknown;
}> {}

export type ReplaceScheduleFileError = ScheduleValidationError | ScheduleFileError;

function fileError(operation: string, cause: unknown): ScheduleFileError {
	return new ScheduleFileError({
		message: `${operation}: ${cause instanceof Error ? cause.message : String(cause)}`,
		cause
	});
}

export function replaceScheduleFile(
	path: string,
	value: unknown
): Effect.Effect<ScheduleDataset, ReplaceScheduleFileError> {
	return Effect.gen(function* () {
		const validated = yield* validateDataset(value);
		const temporaryPath = join(
			dirname(path),
			`.schedule-${process.pid}-${Date.now()}-${randomUUID()}.tmp`
		);
		const encoded = `${JSON.stringify(validated)}\n`;

		const writeAndPromote = Effect.gen(function* () {
			yield* Effect.tryPromise({
				try: () => writeFile(temporaryPath, encoded, 'utf8'),
				catch: (cause) => fileError('write temporary schedule file', cause)
			});

			const written = yield* Effect.tryPromise({
				try: () => readFile(temporaryPath, 'utf8'),
				catch: (cause) => fileError('read back temporary schedule file', cause)
			});

			const parsed = yield* Effect.try({
				try: () => JSON.parse(written) as unknown,
				catch: (cause) => fileError('parse temporary schedule file', cause)
			});

			const roundtripped = yield* validateDataset(parsed);

			yield* Effect.tryPromise({
				try: () => rename(temporaryPath, path),
				catch: (cause) => fileError('rename temporary schedule file', cause)
			});

			return roundtripped;
		});

		const cleanup = Effect.tryPromise({
			try: () => rm(temporaryPath, { force: true }),
			catch: (cause) => fileError('remove temporary schedule file', cause)
		}).pipe(Effect.ignore);

		return yield* writeAndPromote.pipe(Effect.onError(() => cleanup));
	});
}
