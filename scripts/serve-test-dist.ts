import { spawn, spawnSync } from 'node:child_process';
import { copyFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Data, Effect, Exit } from 'effect';
import { validateDataset } from '../src/domain/schedule';

const ROOT_DIR = resolve(import.meta.dirname, '..');
const FIXTURE_PATH = resolve(ROOT_DIR, 'tests', 'fixtures', 'schedule.json');
const DIST_SCHEDULE_PATH = resolve(ROOT_DIR, 'dist', 'schedule.json');
const PORT = process.env.PORT ?? '4173';

class ServeError extends Data.TaggedError('ServeError')<{
	readonly message: string;
}> {}

function runBuild(): Effect.Effect<void, ServeError> {
	if (process.env.SKIP_BUILD === '1' || process.env.CI === 'true') {
		return Effect.void;
	}
	return Effect.sync(() =>
		spawnSync('bun', ['run', 'build'], { cwd: ROOT_DIR, stdio: 'inherit', env: process.env })
	).pipe(
		Effect.flatMap((result) =>
			result.status === 0
				? Effect.void
				: Effect.fail(new ServeError({ message: `Build failed with code ${result.status}` }))
		)
	);
}

function stageFixture(): Effect.Effect<void, ServeError> {
	return Effect.gen(function* () {
		const raw = yield* Effect.tryPromise({
			try: () => readFile(FIXTURE_PATH, 'utf8'),
			catch: (cause) => new ServeError({ message: `Read fixture failed: ${String(cause)}` })
		});
		const parsed = yield* Effect.try({
			try: () => JSON.parse(raw) as unknown,
			catch: (cause) => new ServeError({ message: `Parse fixture failed: ${String(cause)}` })
		});
		yield* validateDataset(parsed).pipe(
			Effect.mapError((error) => new ServeError({ message: error.message }))
		);
		yield* Effect.tryPromise({
			try: () => copyFile(FIXTURE_PATH, DIST_SCHEDULE_PATH),
			catch: (cause) => new ServeError({ message: `Copy fixture failed: ${String(cause)}` })
		});
	});
}

function startPreviewServer(): Effect.Effect<void, ServeError> {
	return Effect.callback<void, ServeError>((resume) => {
		const child = spawn(
			'bunx',
			['vite', 'preview', '--host', '127.0.0.1', '--port', PORT, '--strictPort'],
			{ cwd: ROOT_DIR, stdio: 'inherit', env: process.env }
		);
		const stop = () => child.kill('SIGTERM');
		process.on('SIGINT', stop);
		process.on('SIGTERM', stop);
		child.on('error', (error) => resume(Effect.fail(new ServeError({ message: error.message }))));
		child.on('exit', (code) => {
			if (code === 0 || code === null) {
				resume(Effect.void);
				return;
			}
			resume(Effect.fail(new ServeError({ message: `Preview exited with code ${code}` })));
		});
	});
}

const program = Effect.gen(function* () {
	yield* runBuild();
	yield* stageFixture();
	yield* startPreviewServer();
});

const exit = await Effect.runPromiseExit(program);
if (Exit.isFailure(exit)) {
	console.error(String(exit.cause));
	process.exitCode = 1;
}
