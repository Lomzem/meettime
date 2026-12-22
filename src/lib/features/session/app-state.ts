import { COURSE_LEVELS, type CourseLevel, type ScheduleDataset } from '$lib/features/schedule';

export type TimeFormat = '12h' | '24h';

export type Overlay = 'none' | 'picker' | 'settings';

export type LoadState =
	| { readonly _tag: 'Loading'; readonly requestId: number }
	| { readonly _tag: 'Failed'; readonly requestId: number; readonly error: string }
	| { readonly _tag: 'Ready'; readonly dataset: ScheduleDataset };

export interface AppState {
	readonly load: LoadState;
	readonly selectedCodes: readonly string[];
	readonly selectedLevels: readonly CourseLevel[];
	readonly overlay: Overlay;
	readonly nextRequestId: number;
}

export type AppEffect =
	| { readonly _tag: 'FetchSchedule'; readonly requestId: number }
	| { readonly _tag: 'PersistSelectedCodes'; readonly codes: readonly string[] }
	| { readonly _tag: 'PersistSelectedLevels'; readonly levels: readonly CourseLevel[] };

export interface TransitionResult {
	readonly state: AppState;
	readonly effects: readonly AppEffect[];
}

export interface InitialAppInput {
	readonly storedCodes: readonly string[];
	readonly storedLevels: readonly CourseLevel[];
}

function dedupeCodes(codes: readonly string[]): readonly string[] {
	return [...new Set(codes.filter((code) => code.length > 0))];
}

function canonicalizeLevels(levels: readonly CourseLevel[]): readonly CourseLevel[] {
	const set = new Set(levels);
	return COURSE_LEVELS.filter((level) => set.has(level));
}

export function createInitialState(input: InitialAppInput): TransitionResult {
	const state: AppState = {
		load: { _tag: 'Loading', requestId: 1 },
		selectedCodes: dedupeCodes(input.storedCodes),
		selectedLevels: canonicalizeLevels(input.storedLevels),
		overlay: 'none',
		nextRequestId: 2
	};

	return {
		state,
		effects: [{ _tag: 'FetchSchedule', requestId: 1 }]
	};
}

export function visibleSelectedCodes(
	state: Pick<AppState, 'load' | 'selectedCodes'>
): readonly string[] {
	if (state.load._tag !== 'Ready') return [];
	const validCodes = new Set(state.load.dataset.subjects.map(({ code }) => code));
	return state.selectedCodes.filter((code) => validCodes.has(code));
}

export function loadSucceeded(
	state: AppState,
	requestId: number,
	dataset: ScheduleDataset
): TransitionResult {
	if (state.load._tag !== 'Loading' || state.load.requestId !== requestId) {
		return { state, effects: [] };
	}
	return {
		state: { ...state, load: { _tag: 'Ready', dataset } },
		effects: []
	};
}

export function loadFailed(state: AppState, requestId: number, error: string): TransitionResult {
	if (state.load._tag !== 'Loading' || state.load.requestId !== requestId) {
		return { state, effects: [] };
	}
	return {
		state: { ...state, load: { _tag: 'Failed', requestId, error } },
		effects: []
	};
}

export function retryLoad(state: AppState): TransitionResult {
	if (state.load._tag !== 'Failed') {
		return { state, effects: [] };
	}
	const requestId = state.nextRequestId;
	return {
		state: {
			...state,
			load: { _tag: 'Loading', requestId },
			nextRequestId: requestId + 1
		},
		effects: [{ _tag: 'FetchSchedule', requestId }]
	};
}

export function toggleSubject(state: AppState, code: string): TransitionResult {
	if (state.load._tag !== 'Ready') {
		return { state, effects: [] };
	}
	const exists = state.selectedCodes.includes(code);
	const selectedCodes = exists
		? state.selectedCodes.filter((selected) => selected !== code)
		: [...state.selectedCodes, code];
	return {
		state: { ...state, selectedCodes },
		effects: [{ _tag: 'PersistSelectedCodes', codes: selectedCodes }]
	};
}

export function toggleLevel(state: AppState, level: CourseLevel): TransitionResult {
	if (state.load._tag !== 'Ready') {
		return { state, effects: [] };
	}
	const exists = state.selectedLevels.includes(level);
	const nextLevels = exists
		? state.selectedLevels.filter((selected) => selected !== level)
		: [...state.selectedLevels, level];
	const selectedLevels = canonicalizeLevels(nextLevels);
	return {
		state: { ...state, selectedLevels },
		effects: [{ _tag: 'PersistSelectedLevels', levels: selectedLevels }]
	};
}

export function clearLevels(state: AppState): TransitionResult {
	if (state.load._tag !== 'Ready' || state.selectedLevels.length === 0) {
		return { state, effects: [] };
	}
	return {
		state: { ...state, selectedLevels: [] },
		effects: [{ _tag: 'PersistSelectedLevels', levels: [] }]
	};
}

export function clearSubjects(state: AppState): TransitionResult {
	if (state.load._tag !== 'Ready') {
		return { state, effects: [] };
	}
	const overlay: Overlay = state.overlay === 'picker' ? 'none' : state.overlay;
	return {
		state: { ...state, selectedCodes: [], selectedLevels: [], overlay },
		effects: [
			{ _tag: 'PersistSelectedCodes', codes: [] },
			{ _tag: 'PersistSelectedLevels', levels: [] }
		]
	};
}

export function otherTabStorageUpdated(
	state: AppState,
	codes: readonly string[],
	levels: readonly CourseLevel[]
): TransitionResult {
	return {
		state: {
			...state,
			selectedCodes: dedupeCodes(codes),
			selectedLevels: canonicalizeLevels(levels)
		},
		effects: []
	};
}

export function openOverlay(state: AppState, overlay: Exclude<Overlay, 'none'>): TransitionResult {
	if (overlay === 'picker' && state.load._tag !== 'Ready') {
		return { state, effects: [] };
	}
	return { state: { ...state, overlay }, effects: [] };
}

export function triggerPickerShortcut(state: AppState): TransitionResult {
	if (state.load._tag !== 'Ready' || state.overlay !== 'none') {
		return { state, effects: [] };
	}
	return { state: { ...state, overlay: 'picker' }, effects: [] };
}

export function closeOverlay(state: AppState): TransitionResult {
	if (state.overlay === 'none') {
		return { state, effects: [] };
	}
	return { state: { ...state, overlay: 'none' }, effects: [] };
}
