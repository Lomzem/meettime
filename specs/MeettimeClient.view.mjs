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
	const mode =
		v.home === 'link' ? 'Share link' : v.storageBlocked ? 'Storage blocked' : 'Saved storage';
	if (v.load === 'Loading') return [mode, 'Loading'];
	if (v.load === 'Failed') return [mode, 'Load failed'];
	return [mode, v.selectionCodes.length > 0 ? 'Ready (selected)' : 'Ready (empty)'];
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
	if (action === 'ClearSubjects') return 'user clears selection';
	if (action === 'OtherTabStorageUpdate') return 'other tab saves selection';
	if (action === 'ReceiveStorageEvent') {
		return from.home === 'storage' ? 'syncs selection from other tab' : 'ignores other tab update';
	}
	if (action === 'RetriesExhaustedStutter') return 'retries exhausted';
	return action;
};
