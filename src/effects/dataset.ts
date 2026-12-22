import { Data, Effect } from 'effect';
import {
	validateDataset,
	type ScheduleDataset,
	type ScheduleValidationError
} from '../domain/schedule';

export class DatasetFetchError extends Data.TaggedError('DatasetFetchError')<{
	readonly message: string;
	readonly cause?: unknown;
}> {}

export type DatasetLoadError = DatasetFetchError | ScheduleValidationError;

function scheduleUrl(baseUrl: string): string {
	const trimmed = baseUrl.trim();
	if (!trimmed || trimmed === '/') return '/schedule.json?v=2';
	return trimmed.endsWith('/') ? `${trimmed}schedule.json?v=2` : `${trimmed}/schedule.json?v=2`;
}

export function fetchSchedule(
	baseUrl: string,
	options?: { readonly signal?: AbortSignal }
): Effect.Effect<ScheduleDataset, DatasetLoadError> {
	return Effect.gen(function* () {
		const url = scheduleUrl(baseUrl);
		const response = yield* Effect.tryPromise({
			try: () =>
				fetch(url, {
					credentials: 'same-origin',
					signal: options?.signal
				}),
			catch: (cause) =>
				new DatasetFetchError({
					message: cause instanceof Error ? cause.message : 'Network error',
					cause
				})
		});

		if (!response.ok) {
			return yield* Effect.fail(new DatasetFetchError({ message: `HTTP ${response.status}` }));
		}

		const json = yield* Effect.tryPromise({
			try: () => response.json() as Promise<unknown>,
			catch: (cause) =>
				new DatasetFetchError({
					message: cause instanceof Error ? cause.message : 'Invalid JSON',
					cause
				})
		});

		return yield* validateDataset(json);
	});
}
