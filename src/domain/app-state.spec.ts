import { Effect } from 'effect';
import { describe, expect, it } from 'vitest';
import {
	clearSubjects,
	closeOverlay,
	createInitialState,
	loadFailed,
	loadSucceeded,
	openOverlay,
	otherTabStorageUpdated,
	retryLoad,
	toggleSubject,
	triggerPickerShortcut,
	visibleSelectedCodes
} from './app-state';
import { aggregateSchedule, type ScheduleDataset } from './schedule';

const dataset: ScheduleDataset = Effect.runSync(
	aggregateSchedule(
		[
			{
				class_nbr: 1,
				subject: 'CSCI',
				subject_descr: 'Computer Science',
				instruction_mode: 'P',
				enrollment_total: 30,
				meetings: [
					{
						days: 'Mo',
						start_time: '10.00.00.000000',
						end_time: '10.50.00.000000',
						start_dt: '08/24/2026',
						end_dt: '12/18/2026'
					}
				]
			},
			{
				class_nbr: 2,
				subject: 'MATH',
				subject_descr: 'Mathematics',
				instruction_mode: 'P',
				enrollment_total: 20,
				meetings: [
					{
						days: 'Tu',
						start_time: '11.00.00.000000',
						end_time: '11.50.00.000000',
						start_dt: '08/24/2026',
						end_dt: '12/18/2026'
					}
				]
			}
		],
		{
			generatedAt: '2026-09-02T12:00:00.000Z',
			asOfDate: '2026-09-02',
			term: { code: '2268', label: 'Fall 2026' }
		}
	)
);

describe('app-state machine', () => {
	it('hydrates stored codes without writing storage or pruning unknown codes', () => {
		const initial = createInitialState({
			urlCodes: null,
			storedCodes: ['CSCI', 'UNKNOWN', 'CSCI']
		});
		expect(initial.state.selection).toEqual({ home: 'storage', codes: ['CSCI', 'UNKNOWN'] });
		expect(initial.effects).toEqual([]);

		const loaded = loadSucceeded(initial.state, 1, dataset);
		expect(loaded.effects).toEqual([]);
		expect(loaded.state.selection.codes).toEqual(['CSCI', 'UNKNOWN']);
		expect(visibleSelectedCodes(loaded.state)).toEqual(['CSCI']);
	});

	it('keeps share link sessions isolated from localStorage', () => {
		const initial = createInitialState({
			urlCodes: ['MATH'],
			storedCodes: ['CSCI']
		});
		expect(initial.state.selection).toEqual({ home: 'link', codes: ['MATH'] });

		const loaded = loadSucceeded(initial.state, 1, dataset);
		const toggled = toggleSubject(loaded.state, 'CSCI');
		expect(toggled.state.selection).toEqual({ home: 'link', codes: ['MATH', 'CSCI'] });
		expect(toggled.effects).toEqual([{ _tag: 'SyncSelectionUrl', codes: ['MATH', 'CSCI'] }]);

		const ignoredStorageEvent = otherTabStorageUpdated(toggled.state, ['CSCI']);
		expect(ignoredStorageEvent.state.selection).toEqual({ home: 'link', codes: ['MATH', 'CSCI'] });
		expect(ignoredStorageEvent.effects).toEqual([]);

		const cleared = clearSubjects(toggled.state);
		expect(cleared.state.selection).toEqual({ home: 'link', codes: [] });
		expect(cleared.effects).toEqual([{ _tag: 'SyncSelectionUrl', codes: [] }]);
	});

	it('persists only on user edits in storage sessions and accepts second-tab updates', () => {
		const initial = createInitialState({ urlCodes: null, storedCodes: [] });
		const loaded = loadSucceeded(initial.state, 1, dataset);

		const added = toggleSubject(loaded.state, 'CSCI');
		expect(added.effects).toEqual([{ _tag: 'PersistSelection', codes: ['CSCI'] }]);

		const fromOtherTab = otherTabStorageUpdated(added.state, ['MATH', 'CSCI']);
		expect(fromOtherTab.state.selection).toEqual({ home: 'storage', codes: ['MATH', 'CSCI'] });
		expect(fromOtherTab.effects).toEqual([]);

		const opened = openOverlay(fromOtherTab.state, 'picker');
		const cleared = clearSubjects(opened.state);
		expect(cleared.state.overlay).toBe('none');
		expect(cleared.effects).toEqual([{ _tag: 'PersistSelection', codes: [] }]);
	});

	it('ignores stale and failed responses once a newer request or Ready exists', () => {
		const initial = createInitialState({ urlCodes: null, storedCodes: [] });
		const failed = loadFailed(initial.state, 1, 'HTTP 503');
		expect(failed.state.load).toEqual({ _tag: 'Failed', requestId: 1, error: 'HTTP 503' });

		const retried = retryLoad(failed.state);
		expect(retried.state.load).toEqual({ _tag: 'Loading', requestId: 2 });
		expect(retried.effects).toEqual([]);

		const staleError = loadFailed(retried.state, 1, 'old timeout');
		expect(staleError.state.load).toEqual({ _tag: 'Loading', requestId: 2 });

		const ready = loadSucceeded(retried.state, 2, dataset);
		expect(ready.state.load._tag).toBe('Ready');

		const lateFailure = loadFailed(ready.state, 2, 'late error');
		expect(lateFailure.state.load._tag).toBe('Ready');

		const lateRetry = retryLoad(ready.state);
		expect(lateRetry.state.load._tag).toBe('Ready');
		expect(lateRetry.effects).toEqual([]);
	});

	it('enforces overlay exclusivity and blocks picker shortcut while a dialog is open', () => {
		const initial = createInitialState({ urlCodes: null, storedCodes: [] });
		expect(triggerPickerShortcut(initial.state).state.overlay).toBe('none');

		const ready = loadSucceeded(initial.state, 1, dataset).state;
		const settings = openOverlay(ready, 'settings').state;
		expect(settings.overlay).toBe('settings');
		expect(triggerPickerShortcut(settings).state.overlay).toBe('settings');

		const closed = closeOverlay(settings).state;
		expect(triggerPickerShortcut(closed).state.overlay).toBe('picker');
	});
});
