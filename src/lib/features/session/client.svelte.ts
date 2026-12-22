import { Cause, Effect, Exit } from 'effect';
import { fetchSchedule, type CourseLevel } from '$lib/features/schedule';
import {
	createInitialState,
	loadFailed,
	loadSucceeded,
	otherTabStorageUpdated,
	type AppEffect,
	type AppState,
	type TransitionResult
} from './app-state';
import {
	readStoredSelectedCodes,
	readStoredSelectedLevels,
	SELECTED_LEVELS_KEY,
	SELECTED_SUBJECTS_KEY,
	writeStoredSelectedCodes,
	writeStoredSelectedLevels
} from './storage';

export interface MeettimeClientOptions {
	readonly onReady?: () => void;
}

export interface MeettimeClient {
	readonly state: AppState;
	readonly dispatch: (transition: (current: AppState) => TransitionResult) => TransitionResult;
	readonly boot: () => () => void;
}

export function createMeettimeClient(options: MeettimeClientOptions = {}): MeettimeClient {
	let state = $state.raw<AppState>(createInitialState({ storedCodes: [], storedLevels: [] }).state);
	let activeFetchController: AbortController | null = null;

	function runFetch(requestId: number): void {
		activeFetchController?.abort();
		const controller = new AbortController();
		activeFetchController = controller;

		void Effect.runPromiseExit(fetchSchedule({ signal: controller.signal })).then((exit) => {
			if (controller.signal.aborted) return;
			if (Exit.isSuccess(exit)) {
				const wasNotReady = state.load._tag !== 'Ready';
				const result = dispatch((current) => loadSucceeded(current, requestId, exit.value));
				if (wasNotReady && result.state.load._tag === 'Ready') {
					options.onReady?.();
				}
				return;
			}
			const failure = Cause.findErrorOption(exit.cause);
			const message = failure._tag === 'Some' ? failure.value.message : 'Unknown error';
			dispatch((current) => loadFailed(current, requestId, message));
		});
	}

	function runEffects(effects: readonly AppEffect[]): void {
		for (const effect of effects) {
			if (effect._tag === 'FetchSchedule') {
				runFetch(effect.requestId);
			} else if (effect._tag === 'PersistSelectedCodes') {
				Effect.runSync(writeStoredSelectedCodes(effect.codes).pipe(Effect.ignore));
			} else if (effect._tag === 'PersistSelectedLevels') {
				Effect.runSync(writeStoredSelectedLevels(effect.levels).pipe(Effect.ignore));
			}
		}
	}

	function dispatch(transition: (current: AppState) => TransitionResult): TransitionResult {
		const next = transition(state);
		state = next.state;
		runEffects(next.effects);
		return next;
	}

	function boot(): () => void {
		const storedCodes = Effect.runSync(
			readStoredSelectedCodes().pipe(Effect.catch(() => Effect.succeed([] as readonly string[])))
		);
		const storedLevels = Effect.runSync(
			readStoredSelectedLevels().pipe(
				Effect.catch(() => Effect.succeed([] as readonly CourseLevel[]))
			)
		);
		const initial = createInitialState({ storedCodes, storedLevels });
		state = initial.state;
		runEffects(initial.effects);

		function handleStorage(event: StorageEvent): void {
			if (
				event.key !== SELECTED_SUBJECTS_KEY &&
				event.key !== SELECTED_LEVELS_KEY &&
				event.key !== null
			) {
				return;
			}
			const codesExit = Effect.runSyncExit(readStoredSelectedCodes());
			const levelsExit = Effect.runSyncExit(readStoredSelectedLevels());
			if (Exit.isFailure(codesExit) && Exit.isFailure(levelsExit)) {
				return;
			}
			const codes = Exit.isSuccess(codesExit) ? codesExit.value : state.selectedCodes;
			const levels = Exit.isSuccess(levelsExit) ? levelsExit.value : state.selectedLevels;
			dispatch((current) => otherTabStorageUpdated(current, codes, levels));
		}

		window.addEventListener('storage', handleStorage);
		return () => {
			activeFetchController?.abort();
			activeFetchController = null;
			window.removeEventListener('storage', handleStorage);
		};
	}

	return {
		get state() {
			return state;
		},
		dispatch,
		boot
	};
}
