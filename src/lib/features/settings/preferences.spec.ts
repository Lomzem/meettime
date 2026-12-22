import { Effect } from 'effect';
import { describe, expect, it } from 'vitest';
import {
	ANIMATIONS_KEY,
	readPreferences,
	TIME_FORMAT_KEY,
	WEEKENDS_KEY,
	writeAnimationsEnabled,
	writeShowWeekends,
	writeTimeFormat
} from './preferences';

function makeRecordingStorage(initial: Readonly<Record<string, string>> = {}) {
	const store = new Map(Object.entries(initial));
	const writes: Array<readonly [string, string]> = [];
	const storage: Storage = {
		get length() {
			return store.size;
		},
		clear() {
			store.clear();
		},
		getItem(key: string) {
			return store.get(key) ?? null;
		},
		key(index: number) {
			return [...store.keys()][index] ?? null;
		},
		removeItem(key: string) {
			store.delete(key);
		},
		setItem(key: string, value: string) {
			writes.push([key, value]);
			store.set(key, value);
		}
	};
	return { storage, writes };
}

describe('preferences per-key persistence', () => {
	it('writes only the changed preference key without touching sibling keys', () => {
		const { storage, writes } = makeRecordingStorage({
			[TIME_FORMAT_KEY]: '24h',
			[ANIMATIONS_KEY]: 'off',
			[WEEKENDS_KEY]: 'off'
		});

		Effect.runSync(writeShowWeekends(true, storage));
		expect(writes).toEqual([[WEEKENDS_KEY, 'on']]);

		writes.length = 0;
		Effect.runSync(writeTimeFormat('12h', storage));
		expect(writes).toEqual([[TIME_FORMAT_KEY, '12h']]);

		writes.length = 0;
		Effect.runSync(writeAnimationsEnabled(true, storage));
		expect(writes).toEqual([[ANIMATIONS_KEY, 'on']]);

		expect(Effect.runSync(readPreferences(storage))).toEqual({
			timeFormat: '12h',
			animationsEnabled: true,
			showWeekends: true
		});
	});
});
