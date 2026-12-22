import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Effect } from 'effect';
import { afterEach, describe, expect, it } from 'vitest';
import { aggregateSchedule } from '../domain/schedule';
import { replaceScheduleFile } from './schedule-file';

let directory = '';

afterEach(async () => {
	if (directory) await rm(directory, { force: true, recursive: true });
	directory = '';
});

const validDataset = Effect.runSync(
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
			}
		],
		{
			generatedAt: '2026-09-02T12:00:00.000Z',
			asOfDate: '2026-09-02',
			term: { code: '2268', label: 'Fall 2026' }
		}
	)
);

describe('atomic schedule replacement', () => {
	it('validates before writing and keeps the previous file untouched on invalid data', async () => {
		directory = await mkdtemp(join(tmpdir(), 'meettime-'));
		const path = join(directory, 'schedule.json');
		await writeFile(path, 'previous\n');

		const error = await Effect.runPromise(
			Effect.flip(replaceScheduleFile(path, { schemaVersion: 1 }))
		);
		expect(error._tag).toBe('ScheduleValidationError');
		expect(await readFile(path, 'utf8')).toBe('previous\n');
		expect(await readdir(directory)).toEqual(['schedule.json']);
	});

	it('replaces the schedule atomically with roundtrip-validated JSON and leaves no temp files', async () => {
		directory = await mkdtemp(join(tmpdir(), 'meettime-'));
		const path = join(directory, 'schedule.json');
		await writeFile(path, 'previous\n');

		const written = await Effect.runPromise(replaceScheduleFile(path, validDataset));
		expect(written.term.code).toBe('2268');
		expect(JSON.parse(await readFile(path, 'utf8'))).toEqual(validDataset);
		expect(await readdir(directory)).toEqual(['schedule.json']);
	});

	it('cleans up the temporary file if atomic rename fails', async () => {
		directory = await mkdtemp(join(tmpdir(), 'meettime-'));
		const directoryTarget = join(directory, 'schedule.json');
		await mkdir(directoryTarget);

		const error = await Effect.runPromise(
			Effect.flip(replaceScheduleFile(directoryTarget, validDataset))
		);
		expect(error._tag).toBe('ScheduleFileError');
		expect(await readdir(directory)).toEqual(['schedule.json']);
	});
});
