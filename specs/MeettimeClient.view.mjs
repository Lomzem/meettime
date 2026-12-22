export const title = 'Meettime Client State Machine';

export const colors = {
	loading: 'blue',
	failed: 'orange',
	ready: 'teal'
};

export const group = (v) => {
	if (v.load === 'Loading') return 'loading';
	if (v.load === 'Failed') return 'failed';
	return 'ready';
};

export const state = (v) => {
	const mode = v.storageBlocked ? 'Storage blocked' : 'Saved storage';
	if (v.load === 'Loading') return [mode, 'Loading'];
	if (v.load === 'Failed') return [mode, 'Load failed'];
	if (v.selectionCodes.length === 0) return [mode, 'Ready (empty)'];
	return [mode, v.selectionLevels.length > 0 ? 'Ready (filtered)' : 'Ready (selected)'];
};

export const step = (action, from, to) => {
	if (action === 'LoadSucceeded') {
		return from.load === 'Loading' && to.load === 'Ready'
			? 'schedule loads'
			: 'late response ignored';
	}
	if (action === 'LoadFailed') {
		return from.load === 'Loading' && to.load === 'Failed'
			? 'schedule load fails'
			: 'late failure ignored';
	}
	if (action === 'RetryLoad') return 'user retries load';
	if (action === 'ToggleSubject') {
		return to.selectionCodes.length > from.selectionCodes.length
			? 'user adds subject'
			: 'user removes subject';
	}
	if (action === 'ToggleLevel') {
		return to.selectionLevels.length > from.selectionLevels.length
			? 'user adds level'
			: 'user removes level';
	}
	if (action === 'ClearLevels') return 'user clears levels';
	if (action === 'ClearSubjects') return 'user clears selection';
	if (action === 'OtherTabStorageUpdate') return 'other tab updates storage';
	if (action === 'ReceiveStorageEvent') return 'syncs selection from other tab';
	if (action === 'RetriesExhaustedStutter') return 'retries exhausted';
	return action;
};
