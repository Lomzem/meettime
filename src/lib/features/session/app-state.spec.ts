import { Effect } from 'effect';
import { describe, expect, it } from 'vitest';
import { aggregateSchedule, type ScheduleDataset } from '$lib/features/schedule';
import {
	clearLevels,
	clearSubjects,
	closeOverlay,
	createInitialState,
	loadFailed,
	loadSucceeded,
	openOverlay,
	otherTabStorageUpdated,
	retryLoad,
	toggleLevel,
	toggleSubject,
	triggerPickerShortcut,
	visibleSelectedCodes
} from './app-state';

const dataset: ScheduleDataset = Effect.runSync(
	aggregateSchedule(
		[
			{
				class_nbr: 1,
				subject: 'CSCI',
				subject_descr: 'Computer Science',
				catalog_nbr: '111',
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
				catalog_nbr: '217',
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
	it('hydrates stored codes and canonicalized levels, emits initial FetchSchedule, and never prunes unknown codes', () => {
		const initial = createInitialState({
			storedCodes: ['CSCI', 'UNKNOWN', 'CSCI'],
			storedLevels: ['400', '<100', '100', '400']
		});
		expect(initial.state.selectedCodes).toEqual(['CSCI', 'UNKNOWN']);
		expect(initial.state.selectedLevels).toEqual(['<100', '100', '400']);
		expect(initial.effects).toEqual([{ _tag: 'FetchSchedule', requestId: 1 }]);

		const loaded = loadSucceeded(initial.state, 1, dataset);
		expect(loaded.effects).toEqual([]);
		expect(loaded.state.selectedCodes).toEqual(['CSCI', 'UNKNOWN']);
		expect(visibleSelectedCodes(loaded.state)).toEqual(['CSCI']);
	});

	it('emits separate persistence effects for subject toggles and level edits', () => {
		const initial = createInitialState({ storedCodes: [], storedLevels: [] });
		const loaded = loadSucceeded(initial.state, 1, dataset);

		const addedSubject = toggleSubject(loaded.state, 'CSCI');
		expect(addedSubject.state.selectedCodes).toEqual(['CSCI']);
		expect(addedSubject.state.selectedLevels).toEqual([]);
		expect(addedSubject.effects).toEqual([{ _tag: 'PersistSelectedCodes', codes: ['CSCI'] }]);

		const firstLevel = toggleLevel(addedSubject.state, '200');
		expect(firstLevel.state.selectedLevels).toEqual(['200']);
		expect(firstLevel.effects).toEqual([{ _tag: 'PersistSelectedLevels', levels: ['200'] }]);

		const secondLevel = toggleLevel(firstLevel.state, '<100');
		expect(secondLevel.state.selectedLevels).toEqual(['<100', '200']);
		expect(secondLevel.effects).toEqual([
			{ _tag: 'PersistSelectedLevels', levels: ['<100', '200'] }
		]);

		const toggledSubjectAgain = toggleSubject(secondLevel.state, 'MATH');
		expect(toggledSubjectAgain.state.selectedLevels).toEqual(['<100', '200']);
		expect(toggledSubjectAgain.effects).toEqual([
			{ _tag: 'PersistSelectedCodes', codes: ['CSCI', 'MATH'] }
		]);

		const allAvailableSelected = toggleLevel(toggledSubjectAgain.state, '100');
		expect(allAvailableSelected.state.selectedLevels).toEqual(['<100', '100', '200']);
		expect(allAvailableSelected.effects).toEqual([
			{ _tag: 'PersistSelectedLevels', levels: ['<100', '100', '200'] }
		]);

		const clearedLevels = clearLevels(allAvailableSelected.state);
		expect(clearedLevels.state.selectedLevels).toEqual([]);
		expect(clearedLevels.effects).toEqual([{ _tag: 'PersistSelectedLevels', levels: [] }]);

		const redundantClear = clearLevels(clearedLevels.state);
		expect(redundantClear.effects).toEqual([]);
	});

	it('resets both subjects and levels on clearSubjects and accepts cross-tab updates', () => {
		const initial = createInitialState({ storedCodes: ['CSCI'], storedLevels: ['100'] });
		const loaded = loadSucceeded(initial.state, 1, dataset);

		const fromOtherTab = otherTabStorageUpdated(loaded.state, ['MATH', 'CSCI'], ['300', '<100']);
		expect(fromOtherTab.state.selectedCodes).toEqual(['MATH', 'CSCI']);
		expect(fromOtherTab.state.selectedLevels).toEqual(['<100', '300']);
		expect(fromOtherTab.effects).toEqual([]);

		const opened = openOverlay(fromOtherTab.state, 'picker');
		const cleared = clearSubjects(opened.state);
		expect(cleared.state.overlay).toBe('none');
		expect(cleared.state.selectedCodes).toEqual([]);
		expect(cleared.state.selectedLevels).toEqual([]);
		expect(cleared.effects).toEqual([
			{ _tag: 'PersistSelectedCodes', codes: [] },
			{ _tag: 'PersistSelectedLevels', levels: [] }
		]);
	});

	it('ignores stale and failed responses once a newer request or Ready exists and emits FetchSchedule on retry', () => {
		const initial = createInitialState({ storedCodes: [], storedLevels: [] });
		const failed = loadFailed(initial.state, 1, 'HTTP 503');
		expect(failed.state.load).toEqual({ _tag: 'Failed', requestId: 1, error: 'HTTP 503' });

		const retried = retryLoad(failed.state);
		expect(retried.state.load).toEqual({ _tag: 'Loading', requestId: 2 });
		expect(retried.effects).toEqual([{ _tag: 'FetchSchedule', requestId: 2 }]);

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
		const initial = createInitialState({ storedCodes: [], storedLevels: [] });
		expect(triggerPickerShortcut(initial.state).state.overlay).toBe('none');

		const ready = loadSucceeded(initial.state, 1, dataset).state;
		const settings = openOverlay(ready, 'settings').state;
		expect(settings.overlay).toBe('settings');
		expect(triggerPickerShortcut(settings).state.overlay).toBe('settings');

		const closed = closeOverlay(settings).state;
		expect(triggerPickerShortcut(closed).state.overlay).toBe('picker');
	});
});
