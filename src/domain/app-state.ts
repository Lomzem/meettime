import type { ScheduleDataset } from './schedule';

export type Overlay = 'none' | 'picker' | 'settings' | 'help';

export type Selection =
	| { readonly home: 'storage'; readonly codes: readonly string[] }
	| { readonly home: 'link'; readonly codes: readonly string[] };

export type LoadState =
	| { readonly _tag: 'Loading'; readonly requestId: number }
	| { readonly _tag: 'Failed'; readonly requestId: number; readonly error: string }
	| { readonly _tag: 'Ready'; readonly dataset: ScheduleDataset };

export interface AppState {
	readonly load: LoadState;
	readonly selection: Selection;
	readonly overlay: Overlay;
	readonly nextRequestId: number;
}

export type AppEffect =
	| { readonly _tag: 'PersistSelection'; readonly codes: readonly string[] }
	| { readonly _tag: 'SyncSelectionUrl'; readonly codes: readonly string[] };

export interface TransitionResult {
	readonly state: AppState;
	readonly effects: readonly AppEffect[];
}

export interface InitialAppInput {
	readonly urlCodes: readonly string[] | null;
	readonly storedCodes: readonly string[];
}

function dedupeCodes(codes: readonly string[]): readonly string[] {
	return [...new Set(codes.filter((code) => code.length > 0))];
}

function selectionEffect(selection: Selection): AppEffect {
	return selection.home === 'storage'
		? { _tag: 'PersistSelection', codes: selection.codes }
		: { _tag: 'SyncSelectionUrl', codes: selection.codes };
}

export function createInitialState(input: InitialAppInput): TransitionResult {
	const selection: Selection =
		input.urlCodes !== null && input.urlCodes.length > 0
			? { home: 'link', codes: dedupeCodes(input.urlCodes) }
			: { home: 'storage', codes: dedupeCodes(input.storedCodes) };

	const state: AppState = {
		load: { _tag: 'Loading', requestId: 1 },
		selection,
		overlay: 'none',
		nextRequestId: 2
	};

	return {
		state,
		effects: []
	};
}

export function visibleSelectedCodes(
	state: Pick<AppState, 'load' | 'selection'>
): readonly string[] {
	if (state.load._tag !== 'Ready') return [];
	const validCodes = new Set(state.load.dataset.subjects.map(({ code }) => code));
	return state.selection.codes.filter((code) => validCodes.has(code));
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
		effects: []
	};
}

export function toggleSubject(state: AppState, code: string): TransitionResult {
	if (state.load._tag !== 'Ready') {
		return { state, effects: [] };
	}
	const exists = state.selection.codes.includes(code);
	const codes = exists
		? state.selection.codes.filter((selected) => selected !== code)
		: [...state.selection.codes, code];
	const selection: Selection =
		state.selection.home === 'storage' ? { home: 'storage', codes } : { home: 'link', codes };
	return {
		state: { ...state, selection },
		effects: [selectionEffect(selection)]
	};
}

export function clearSubjects(state: AppState): TransitionResult {
	if (state.load._tag !== 'Ready') {
		return { state, effects: [] };
	}
	const selection: Selection =
		state.selection.home === 'storage'
			? { home: 'storage', codes: [] }
			: { home: 'link', codes: [] };
	const overlay: Overlay = state.overlay === 'picker' ? 'none' : state.overlay;
	return {
		state: { ...state, selection, overlay },
		effects: [selectionEffect(selection)]
	};
}

export function otherTabStorageUpdated(
	state: AppState,
	codes: readonly string[]
): TransitionResult {
	if (state.selection.home !== 'storage') {
		return { state, effects: [] };
	}
	return {
		state: {
			...state,
			selection: { home: 'storage', codes: dedupeCodes(codes) }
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
