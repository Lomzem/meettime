import { Effect } from 'effect';
import { describe, expect, it } from 'vitest';
import { decodeSelectedLevelsJson } from './storage';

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
