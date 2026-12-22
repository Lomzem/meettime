import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMeettimeClient } from './client.svelte';
import { SELECTED_LEVELS_KEY, SELECTED_SUBJECTS_KEY } from './storage';

vi.mock('$lib/features/schedule', async (importOriginal) => {
	const actual = await importOriginal<typeof import('$lib/features/schedule')>();
	return {
		...actual,
		fetchSchedule: () =>
			actual.validateDataset({
				version: 2,
				term: { code: '2268', label: 'Fall 2026' },
				days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
				times: ['08:00'],
				subjects: [
					{
						code: 'CSCI',
						label: 'Computer Science',
						levels: { '100': [[1], [0], [0], [0], [0], [0], [0]] }
					}
				]
			})
	};
});

function installWindowStub(storage: Storage) {
	const listeners = new Set<(event: StorageEvent) => void>();
	const win = {
		addEventListener(type: string, listener: (event: StorageEvent) => void) {
			if (type === 'storage') listeners.add(listener);
		},
		removeEventListener(type: string, listener: (event: StorageEvent) => void) {
			if (type === 'storage') listeners.delete(listener);
		},
		dispatchStorage(key: string | null) {
			for (const listener of listeners) {
				listener({ key } as StorageEvent);
			}
		}
	};
	vi.stubGlobal('window', win);
	vi.stubGlobal('localStorage', storage);
	return win;
}

function makeControllableStorage(initial: Readonly<Record<string, string>>) {
	const data = new Map(Object.entries(initial));
	const failingKeys = new Set<string>();
	const storage: Storage = {
		get length() {
			return data.size;
		},
		clear() {
			data.clear();
		},
		getItem(key: string) {
			if (failingKeys.has(key)) {
				return structuredClone(Symbol()) as never;
			}
			return data.get(key) ?? null;
		},
		key(index: number) {
			return [...data.keys()][index] ?? null;
		},
		removeItem(key: string) {
			data.delete(key);
		},
		setItem(key: string, value: string) {
			data.set(key, value);
		}
	};
	return { storage, data, failingKeys };
}

describe('createMeettimeClient storage sync resilience', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('preserves in-memory selection when storage reads fail during a storage event', () => {
		const { storage, data, failingKeys } = makeControllableStorage({
			[SELECTED_SUBJECTS_KEY]: '["CSCI"]',
			[SELECTED_LEVELS_KEY]: '["100"]'
		});
		const win = installWindowStub(storage);
		const client = createMeettimeClient();
		const stop = client.boot();

		expect(client.state.selectedCodes).toEqual(['CSCI']);
		expect(client.state.selectedLevels).toEqual(['100']);

		failingKeys.add(SELECTED_SUBJECTS_KEY);
		failingKeys.add(SELECTED_LEVELS_KEY);
		win.dispatchStorage(SELECTED_SUBJECTS_KEY);

		expect(client.state.selectedCodes).toEqual(['CSCI']);
		expect(client.state.selectedLevels).toEqual(['100']);

		failingKeys.delete(SELECTED_LEVELS_KEY);
		data.set(SELECTED_LEVELS_KEY, '["200"]');
		win.dispatchStorage(SELECTED_LEVELS_KEY);

		expect(client.state.selectedCodes).toEqual(['CSCI']);
		expect(client.state.selectedLevels).toEqual(['200']);

		failingKeys.delete(SELECTED_SUBJECTS_KEY);
		data.set(SELECTED_SUBJECTS_KEY, '[]');
		data.set(SELECTED_LEVELS_KEY, '[]');
		win.dispatchStorage(SELECTED_SUBJECTS_KEY);

		expect(client.state.selectedCodes).toEqual([]);
		expect(client.state.selectedLevels).toEqual([]);

		stop();
	});
});
