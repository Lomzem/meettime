import { Cause, Effect, Exit } from 'effect';
import { describe, expect, it } from 'vitest';
import {
	decodeSelectedCodesJson,
	decodeSelectedLevelsJson,
	readStoredSelectedCodes,
	readStoredSelectedLevels,
	SELECTED_LEVELS_KEY,
	SELECTED_SUBJECTS_KEY
} from './storage';

function makeMemoryStorage(initial: Readonly<Record<string, string>> = {}): Storage {
	const store = new Map(Object.entries(initial));
	return {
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
			store.set(key, value);
		}
	};
}

function makeFailingStorage(): Storage {
	const fail = (): never => structuredClone(Symbol()) as never;
	return {
		length: 0,
		clear: fail,
		getItem: fail,
		key: fail,
		removeItem: fail,
		setItem: fail
	};
}

describe('decodeSelectedCodesJson', () => {
	it('decodes and deduplicates non-empty codes', () => {
		expect(Effect.runSync(decodeSelectedCodesJson('["CSCI","MATH","CSCI",""]'))).toEqual([
			'CSCI',
			'MATH'
		]);
	});

	it.each([null, '', 'not-json', '{}', '[123]'])(
		'returns empty list for invalid stored payload %j',
		(raw) => {
			expect(Effect.runSync(decodeSelectedCodesJson(raw))).toEqual([]);
		}
	);
});

describe('decodeSelectedLevelsJson', () => {
	it('decodes valid levels in canonical COURSE_LEVELS order and deduplicates', () => {
		expect(Effect.runSync(decodeSelectedLevelsJson('["400","<100","100","400"]'))).toEqual([
			'<100',
			'100',
			'400'
		]);
	});

	it.each([null, '', 'not-json', '{}', '["700"]', '["100","bad"]', '[100]'])(
		'returns empty list for invalid stored payload %j',
		(raw) => {
			expect(Effect.runSync(decodeSelectedLevelsJson(raw))).toEqual([]);
		}
	);
});

describe('readStoredSelectedCodes and readStoredSelectedLevels', () => {
	it('succeeds with empty array when storage is readable and empty', () => {
		const storage = makeMemoryStorage({
			[SELECTED_SUBJECTS_KEY]: '[]',
			[SELECTED_LEVELS_KEY]: '[]'
		});

		expect(Effect.runSync(readStoredSelectedCodes(storage))).toEqual([]);
		expect(Effect.runSync(readStoredSelectedLevels(storage))).toEqual([]);
	});

	it('fails with StorageError instead of returning empty array when storage reads throw', () => {
		const failing = makeFailingStorage();
		const codesExit = Effect.runSyncExit(readStoredSelectedCodes(failing));
		const levelsExit = Effect.runSyncExit(readStoredSelectedLevels(failing));

		expect(Exit.isFailure(codesExit)).toBe(true);
		expect(Exit.isFailure(levelsExit)).toBe(true);
		if (Exit.isFailure(codesExit)) {
			const err = Cause.findErrorOption(codesExit.cause);
			expect(err._tag === 'Some' && err.value._tag).toBe('StorageError');
		}
		if (Exit.isFailure(levelsExit)) {
			const err = Cause.findErrorOption(levelsExit.cause);
			expect(err._tag === 'Some' && err.value._tag).toBe('StorageError');
		}
	});
});
