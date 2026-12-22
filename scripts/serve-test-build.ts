import { spawnSync } from 'node:child_process';
import { copyFile, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { Data, Effect, Exit } from 'effect';
import { validateDataset } from '../src/lib/features/schedule/schedule-file';

const ROOT_DIR = resolve(import.meta.dirname, '..');
const FIXTURE_PATH = resolve(ROOT_DIR, 'tests', 'fixtures', 'schedule.json');
const STATIC_SCHEDULE_PATH = resolve(ROOT_DIR, 'static', 'schedule.json');
const BUILD_DIR = resolve(ROOT_DIR, 'build');
const BUILD_SCHEDULE_PATH = resolve(BUILD_DIR, 'schedule.json');
const PORT = Number(process.env.PORT ?? '4173');
const PREVIEW_ONLY = process.argv.includes('--preview') || process.env.PREVIEW_ONLY === '1';

const CONTENT_TYPES: Readonly<Record<string, string>> = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.mjs': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.svg': 'image/svg+xml',
	'.woff2': 'font/woff2',
	'.txt': 'text/plain; charset=utf-8',
	'.png': 'image/png',
	'.ico': 'image/x-icon'
};

class ServeBuildError extends Data.TaggedError('ServeBuildError')<{
	readonly message: string;
}> {}

function normalizeBasePrefix(raw: string | undefined): string {
	const trimmed = raw?.trim() ?? '';
	if (!trimmed || trimmed === '/') return '';
	const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
	return withLeading.replace(/\/+$/, '');
}

function fileExists(targetPath: string): Effect.Effect<boolean> {
	return Effect.tryPromise({
		try: async () => {
			const info = await stat(targetPath);
			return info.isFile();
		},
		catch: () => false
	}).pipe(Effect.catch(() => Effect.succeed(false)));
}

function validateScheduleFile(targetPath: string): Effect.Effect<void, ServeBuildError> {
	return Effect.gen(function* () {
		const raw = yield* Effect.tryPromise({
			try: () => readFile(targetPath, 'utf8'),
			catch: (cause) =>
				new ServeBuildError({ message: `Read ${targetPath} failed: ${String(cause)}` })
		});
		const parsed = yield* Effect.try({
			try: () => JSON.parse(raw) as unknown,
			catch: (cause) =>
				new ServeBuildError({ message: `Parse ${targetPath} failed: ${String(cause)}` })
		});
		yield* validateDataset(parsed).pipe(
			Effect.mapError((error) => new ServeBuildError({ message: error.message }))
		);
	});
}

function restoreStaticSchedule(backup: Uint8Array | null): Effect.Effect<void> {
	const restore =
		backup !== null
			? Effect.tryPromise({
					try: () => writeFile(STATIC_SCHEDULE_PATH, backup),
					catch: (cause) =>
						new ServeBuildError({
							message: `Restore static/schedule.json failed: ${String(cause)}`
						})
				})
			: Effect.tryPromise({
					try: () => rm(STATIC_SCHEDULE_PATH, { force: true }),
					catch: (cause) =>
						new ServeBuildError({
							message: `Clean temporary static/schedule.json failed: ${String(cause)}`
						})
				});
	return restore.pipe(
		Effect.tapError((error) => Effect.sync(() => console.error(error.message))),
		Effect.ignore
	);
}

function buildWithFixture(): Effect.Effect<void, ServeBuildError> {
	if (PREVIEW_ONLY || process.env.SKIP_BUILD === '1') {
		return Effect.void;
	}
	return Effect.gen(function* () {
		yield* validateScheduleFile(FIXTURE_PATH);
		const hadStatic = yield* fileExists(STATIC_SCHEDULE_PATH);
		const backup = hadStatic
			? yield* Effect.tryPromise({
					try: () => readFile(STATIC_SCHEDULE_PATH),
					catch: (cause) =>
						new ServeBuildError({
							message: `Back up static/schedule.json failed: ${String(cause)}`
						})
				})
			: null;

		const stageAndBuild = Effect.gen(function* () {
			yield* Effect.tryPromise({
				try: () => copyFile(FIXTURE_PATH, STATIC_SCHEDULE_PATH),
				catch: (cause) =>
					new ServeBuildError({ message: `Stage static/schedule.json failed: ${String(cause)}` })
			});
			const result = spawnSync('bun', ['run', 'build'], {
				cwd: ROOT_DIR,
				stdio: 'inherit',
				env: process.env
			});
			if (result.status !== 0) {
				return yield* Effect.fail(
					new ServeBuildError({ message: `Build failed with code ${result.status}` })
				);
			}
		});

		yield* stageAndBuild.pipe(Effect.ensuring(restoreStaticSchedule(backup)));
	});
}

function ensureBuildReady(): Effect.Effect<void, ServeBuildError> {
	if (PREVIEW_ONLY) {
		return Effect.gen(function* () {
			const hasIndex = yield* fileExists(join(BUILD_DIR, 'index.html'));
			if (!hasIndex) {
				return yield* Effect.fail(
					new ServeBuildError({
						message: 'build/index.html not found; run `bun run build` first'
					})
				);
			}
		});
	}
	return Effect.gen(function* () {
		const exists = yield* fileExists(BUILD_SCHEDULE_PATH);
		if (!exists) {
			yield* validateScheduleFile(FIXTURE_PATH);
			yield* Effect.tryPromise({
				try: () => copyFile(FIXTURE_PATH, BUILD_SCHEDULE_PATH),
				catch: (cause) =>
					new ServeBuildError({
						message: `Copy fixture to build/schedule.json failed: ${String(cause)}`
					})
			});
		}
		yield* validateScheduleFile(BUILD_SCHEDULE_PATH);
	});
}

function resolveRequestRelativePath(pathname: string, basePrefix: string): string | null {
	if (basePrefix.length === 0) {
		return pathname.replace(/^\/+/, '');
	}
	if (pathname === `${basePrefix}/`) {
		return '';
	}
	if (!pathname.startsWith(`${basePrefix}/`)) {
		return null;
	}
	return pathname.slice(basePrefix.length + 1);
}

function decodePathname(rawPath: string): string | null {
	return Effect.runSync(
		Effect.try({
			try: () => decodeURIComponent(rawPath),
			catch: () => null
		}).pipe(Effect.catch(() => Effect.succeed(null)))
	);
}

async function resolveFileToServe(relPath: string): Promise<string | null> {
	const candidate = relPath === '' ? join(BUILD_DIR, 'index.html') : resolve(BUILD_DIR, relPath);
	if (candidate !== BUILD_DIR && !candidate.startsWith(`${BUILD_DIR}${sep}`)) {
		return null;
	}

	const isDirectFile = await Effect.runPromise(fileExists(candidate));
	if (isDirectFile) return candidate;

	const nestedIndex = join(candidate, 'index.html');
	const isNestedIndex = await Effect.runPromise(fileExists(nestedIndex));
	return isNestedIndex ? nestedIndex : null;
}

function contentTypeFor(filePath: string): string {
	return CONTENT_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

async function handleRequest(request: Request, basePrefix: string): Promise<Response> {
	if (request.method !== 'GET' && request.method !== 'HEAD') {
		return new Response('Method Not Allowed', { status: 405 });
	}

	const url = new URL(request.url);
	if (basePrefix.length > 0 && url.pathname === basePrefix) {
		return new Response(null, {
			status: 302,
			headers: { location: `${basePrefix}/${url.search}` }
		});
	}

	const rawRelPath = resolveRequestRelativePath(url.pathname, basePrefix);
	if (rawRelPath === null) {
		return new Response('Not Found', { status: 404 });
	}

	const decodedRelPath = decodePathname(rawRelPath);
	if (decodedRelPath === null) {
		return new Response('Bad Request', { status: 400 });
	}

	const filePath = await resolveFileToServe(decodedRelPath);
	if (!filePath) {
		return new Response('Not Found', { status: 404 });
	}

	const bodyResult = await Effect.runPromiseExit(
		Effect.tryPromise({
			try: () => readFile(filePath),
			catch: () => null
		})
	);
	if (Exit.isFailure(bodyResult)) {
		return new Response('Not Found', { status: 404 });
	}

	const headers = {
		'content-type': contentTypeFor(filePath),
		'content-length': String(bodyResult.value.byteLength)
	};
	return new Response(request.method === 'HEAD' ? null : bodyResult.value, {
		status: 200,
		headers
	});
}

interface BunServer {
	readonly port: number;
	readonly stop: (closeActiveConnections?: boolean) => Promise<void> | void;
}

interface BunRuntime {
	readonly serve: (options: {
		readonly hostname: string;
		readonly port: number;
		readonly fetch: (request: Request) => Promise<Response>;
	}) => BunServer;
}

function startStaticServer(basePrefix: string): Effect.Effect<void, ServeBuildError> {
	const bunRuntime = (globalThis as { readonly Bun?: BunRuntime }).Bun;
	if (!bunRuntime) {
		return Effect.fail(
			new ServeBuildError({ message: 'scripts/serve-test-build.ts must be run with Bun' })
		);
	}
	return Effect.callback<void, ServeBuildError>((resume) => {
		const server = bunRuntime.serve({
			hostname: '127.0.0.1',
			port: PORT,
			fetch: (request: Request) => handleRequest(request, basePrefix)
		});

		const baseLabel = basePrefix ? `${basePrefix}/` : '/';
		console.log(`Serving build/ at http://127.0.0.1:${server.port}${baseLabel}`);

		const stop = () => {
			void server.stop(true);
			resume(Effect.void);
		};
		process.once('SIGINT', stop);
		process.once('SIGTERM', stop);
	});
}

const basePrefix = normalizeBasePrefix(process.env.BASE_PATH);

const program = Effect.gen(function* () {
	yield* buildWithFixture();
	yield* ensureBuildReady();
	yield* startStaticServer(basePrefix);
});

const exit = await Effect.runPromiseExit(program);
if (Exit.isFailure(exit)) {
	console.error(String(exit.cause));
	process.exitCode = 1;
}
