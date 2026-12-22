import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { Data, Effect, Exit } from 'effect';

const ROOT_DIR = resolve(import.meta.dirname, '..');
const TRACE_DIR = resolve(ROOT_DIR, 'test-results', 'bombadil');
const TRACE_FILE = resolve(TRACE_DIR, 'trace.bin');
const PORT = process.env.BOMBADIL_PORT ?? '4174';
const TIME_LIMIT = process.env.BOMBADIL_TIME_LIMIT ?? '10s';

class BombadilRunError extends Data.TaggedError('BombadilRunError')<{
	readonly message: string;
}> {}

function normalizeBasePath(raw: string | undefined): string {
	const trimmed = raw?.trim() ?? '';
	if (!trimmed || trimmed === '/') return '/';
	const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
	return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

function resolveChromeExecutable(): string | undefined {
	if (process.env.CHROME) return process.env.CHROME;
	if (process.env.PLAYWRIGHT_CHANNEL === 'chrome' && existsSync('/usr/bin/google-chrome')) {
		return '/usr/bin/google-chrome';
	}
	const playwrightPath = chromium.executablePath();
	return existsSync(playwrightPath) ? playwrightPath : undefined;
}

function runCommand(
	command: string,
	args: readonly string[],
	extraEnv?: Readonly<Record<string, string | undefined>>
): Effect.Effect<number, BombadilRunError> {
	return Effect.callback<number, BombadilRunError>((resume) => {
		const child = spawn(command, [...args], {
			cwd: ROOT_DIR,
			stdio: 'inherit',
			env: { ...process.env, ...extraEnv }
		});
		child.on('error', (error) =>
			resume(Effect.fail(new BombadilRunError({ message: error.message })))
		);
		child.on('exit', (code) => resume(Effect.succeed(code ?? 1)));
	});
}

function waitForServer(url: string, attempts: number): Effect.Effect<void, BombadilRunError> {
	return Effect.gen(function* () {
		for (let attempt = 0; attempt < attempts; attempt += 1) {
			const ok = yield* Effect.tryPromise({
				try: async () => {
					const response = await fetch(url);
					return response.ok;
				},
				catch: () => new BombadilRunError({ message: 'unreachable' })
			}).pipe(Effect.catch(() => Effect.succeed(false)));

			if (ok) return;
			yield* Effect.sleep('200 millis');
		}
		return yield* Effect.fail(
			new BombadilRunError({ message: `Server did not become ready at ${url}` })
		);
	});
}

function acquireBuildServer(): Effect.Effect<ChildProcess> {
	return Effect.sync(() =>
		spawn('bun', ['scripts/serve-test-build.ts'], {
			cwd: ROOT_DIR,
			stdio: 'ignore',
			env: { ...process.env, PORT }
		})
	);
}

function releaseBuildServer(child: ChildProcess): Effect.Effect<void> {
	return Effect.sync(() => {
		child.kill('SIGTERM');
	});
}

const basePath = normalizeBasePath(process.env.BASE_PATH);
const targetUrl = `http://127.0.0.1:${PORT}${basePath}`;

const program = Effect.gen(function* () {
	yield* Effect.tryPromise({
		try: () => mkdir(TRACE_DIR, { recursive: true }),
		catch: (cause) => new BombadilRunError({ message: `Setup failed: ${String(cause)}` })
	});

	const chromeExecutable = resolveChromeExecutable();

	const exitCode = yield* Effect.acquireUseRelease(
		acquireBuildServer(),
		() =>
			Effect.gen(function* () {
				yield* waitForServer(targetUrl, 150);
				return yield* runCommand(
					'bunx',
					[
						'bombadil',
						'browser',
						'test',
						'--headless',
						'--no-sandbox',
						'--time-limit',
						TIME_LIMIT,
						'--exit-on-violation',
						'--output-path',
						TRACE_FILE,
						'--output-path-overwrite',
						targetUrl,
						'tests/bombadil.spec.ts'
					],
					chromeExecutable ? { CHROME: chromeExecutable } : undefined
				);
			}),
		releaseBuildServer
	);

	if (exitCode !== 0) {
		return yield* Effect.fail(
			new BombadilRunError({
				message: `Bombadil exited with code ${exitCode}; trace saved to ${TRACE_DIR}`
			})
		);
	}

	yield* Effect.tryPromise({
		try: () => rm(TRACE_DIR, { recursive: true, force: true }),
		catch: () => new BombadilRunError({ message: 'Failed to clean trace directory' })
	}).pipe(Effect.ignore);
});

const exit = await Effect.runPromiseExit(program);
if (Exit.isFailure(exit)) {
	console.error(String(exit.cause));
	process.exitCode = 1;
}
