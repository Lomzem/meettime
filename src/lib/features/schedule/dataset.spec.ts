import { Cause, Effect, Exit } from 'effect';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchSchedule } from './dataset';

vi.mock('$app/paths', () => ({
	asset: (path: string) => path
}));

describe('fetchSchedule', () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('times out after 15 seconds, aborts the fetch signal, and fails with DatasetFetchError', async () => {
		vi.useFakeTimers();
		let observedSignal: AbortSignal | undefined;

		vi.stubGlobal(
			'fetch',
			vi.fn((_input: string, init?: RequestInit) => {
				observedSignal = init?.signal ?? undefined;
				return new Promise<Response>((_resolve, reject) => {
					observedSignal?.addEventListener('abort', () => {
						reject(new DOMException('Aborted', 'AbortError'));
					});
				});
			})
		);

		const exitPromise = Effect.runPromiseExit(fetchSchedule());
		await vi.advanceTimersByTimeAsync(15_000);
		const exit = await exitPromise;

		expect(observedSignal?.aborted).toBe(true);
		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isFailure(exit)) {
			const failure = Cause.findErrorOption(exit.cause);
			expect(failure._tag).toBe('Some');
			if (failure._tag === 'Some') {
				expect(failure.value._tag).toBe('DatasetFetchError');
			}
		}
	});

	it('forwards external AbortSignal cancellation to fetch', async () => {
		let observedSignal: AbortSignal | undefined;
		const controller = new AbortController();

		vi.stubGlobal(
			'fetch',
			vi.fn((_input: string, init?: RequestInit) => {
				observedSignal = init?.signal ?? undefined;
				return new Promise<Response>((_resolve, reject) => {
					observedSignal?.addEventListener('abort', () => {
						reject(new DOMException('Aborted', 'AbortError'));
					});
				});
			})
		);

		const exitPromise = Effect.runPromiseExit(fetchSchedule({ signal: controller.signal }));
		controller.abort();
		const exit = await exitPromise;

		expect(observedSignal?.aborted).toBe(true);
		expect(Exit.isFailure(exit)).toBe(true);
	});

	it('aborts the shared fetch signal when response.json() stalls past the timeout', async () => {
		vi.useFakeTimers();
		let observedSignal: AbortSignal | undefined;

		vi.stubGlobal(
			'fetch',
			vi.fn((_input: string, init?: RequestInit) => {
				observedSignal = init?.signal ?? undefined;
				return Promise.resolve({
					ok: true,
					status: 200,
					json: () =>
						new Promise<unknown>((_resolve, reject) => {
							observedSignal?.addEventListener('abort', () => {
								reject(new DOMException('Aborted', 'AbortError'));
							});
						})
				} as Response);
			})
		);

		const exitPromise = Effect.runPromiseExit(fetchSchedule());
		await vi.advanceTimersByTimeAsync(15_000);
		const exit = await exitPromise;

		expect(observedSignal?.aborted).toBe(true);
		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isFailure(exit)) {
			const failure = Cause.findErrorOption(exit.cause);
			expect(failure._tag).toBe('Some');
			if (failure._tag === 'Some') {
				expect(failure.value._tag).toBe('DatasetFetchError');
				expect(failure.value.message).toBe('Request timed out');
			}
		}
	});
});
