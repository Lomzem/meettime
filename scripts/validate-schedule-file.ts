import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Data, Effect, Exit } from 'effect';
import { validateDataset } from '../src/lib/features/schedule/schedule-file';

class ValidateScheduleFileError extends Data.TaggedError('ValidateScheduleFileError')<{
	readonly message: string;
}> {}

const targetArg = process.argv[2];

const program = Effect.gen(function* () {
	if (!targetArg) {
		return yield* Effect.fail(
			new ValidateScheduleFileError({
				message: 'Usage: bun scripts/validate-schedule-file.ts <path-to-schedule.json>'
			})
		);
	}
	const targetPath = resolve(targetArg);
	const raw = yield* Effect.tryPromise({
		try: () => readFile(targetPath, 'utf8'),
		catch: (cause) =>
			new ValidateScheduleFileError({
				message: `Failed reading ${targetPath}: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});
	const parsed = yield* Effect.try({
		try: () => JSON.parse(raw) as unknown,
		catch: (cause) =>
			new ValidateScheduleFileError({
				message: `Failed parsing JSON in ${targetPath}: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});
	const dataset = yield* validateDataset(parsed).pipe(
		Effect.mapError((error) => new ValidateScheduleFileError({ message: error.message }))
	);
	console.log(
		`Valid schedule dataset: ${dataset.term.label} (${dataset.term.code}), ${dataset.subjects.length} subjects, asOfDate ${dataset.asOfDate}`
	);
});

const exit = await Effect.runPromiseExit(program);
if (Exit.isFailure(exit)) {
	console.error(String(exit.cause));
	process.exitCode = 1;
}
