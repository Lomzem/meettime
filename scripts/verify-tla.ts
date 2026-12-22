import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Data, Effect, Exit } from 'effect';

const TLA2TOOLS_VERSION = 'v1.8.0';
const TLA2TOOLS_URL = `https://github.com/tlaplus/tlaplus/releases/download/${TLA2TOOLS_VERSION}/tla2tools.jar`;
const TLA2TOOLS_SHA256 = 'b6cd3c359d6b9f5ee8af6699fb8e0e87606cbbff644954fbe79fd8f4b68da6f7';

const ROOT_DIR = resolve(import.meta.dirname, '..');
const DEFAULT_SPEC = resolve(ROOT_DIR, 'specs', 'MeettimeClient.tla');
const DEFAULT_CFG = resolve(ROOT_DIR, 'specs', 'MeettimeClient.cfg');
const CACHE_JAR = join(homedir(), '.cache', 'tla2tools', `tla2tools-${TLA2TOOLS_VERSION}.jar`);

class TlaVerifyError extends Data.TaggedError('TlaVerifyError')<{
	readonly message: string;
}> {}

function sha256Hex(buffer: Uint8Array): string {
	return createHash('sha256').update(buffer).digest('hex');
}

function resolveJavaViaMise(): string | null {
	const result = spawnSync('mise', ['where', 'java'], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore']
	});
	if (result.status !== 0) return null;
	const javaHome = result.stdout.trim();
	if (!javaHome) return null;
	const candidate = join(javaHome, 'bin', 'java');
	return existsSync(candidate) ? candidate : null;
}

function resolveJava(): Effect.Effect<string, TlaVerifyError> {
	return Effect.sync(() => {
		if (process.env.JAVA) return process.env.JAVA;
		const pathCheck = spawnSync('java', ['-version'], { stdio: 'ignore' });
		if (pathCheck.status === 0) return 'java';
		return resolveJavaViaMise();
	}).pipe(
		Effect.flatMap((javaBin) =>
			javaBin
				? Effect.succeed(javaBin)
				: Effect.fail(
						new TlaVerifyError({
							message: 'Java runtime not found. Install Java or set JAVA=/path/to/java.'
						})
					)
		)
	);
}

function verifyJarHash(jarPath: string): Effect.Effect<boolean, TlaVerifyError> {
	return Effect.tryPromise({
		try: async () => {
			const data = await readFile(jarPath);
			return sha256Hex(data) === TLA2TOOLS_SHA256;
		},
		catch: (cause) => new TlaVerifyError({ message: `Failed reading ${jarPath}: ${String(cause)}` })
	});
}

function downloadPinnedJar(targetPath: string): Effect.Effect<string, TlaVerifyError> {
	return Effect.gen(function* () {
		const response = yield* Effect.tryPromise({
			try: () => fetch(TLA2TOOLS_URL),
			catch: (cause) =>
				new TlaVerifyError({ message: `Failed downloading tla2tools.jar: ${String(cause)}` })
		});
		if (!response.ok) {
			return yield* Effect.fail(
				new TlaVerifyError({ message: `Failed downloading tla2tools.jar: HTTP ${response.status}` })
			);
		}
		const bytes = yield* Effect.tryPromise({
			try: async () => new Uint8Array(await response.arrayBuffer()),
			catch: (cause) =>
				new TlaVerifyError({ message: `Failed reading download body: ${String(cause)}` })
		});
		const actualHash = sha256Hex(bytes);
		if (actualHash !== TLA2TOOLS_SHA256) {
			return yield* Effect.fail(
				new TlaVerifyError({
					message: `SHA-256 mismatch for tla2tools.jar: expected ${TLA2TOOLS_SHA256}, got ${actualHash}`
				})
			);
		}
		const tempPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
		yield* Effect.tryPromise({
			try: async () => {
				await mkdir(dirname(targetPath), { recursive: true });
				await writeFile(tempPath, bytes);
				await rename(tempPath, targetPath);
			},
			catch: (cause) =>
				new TlaVerifyError({ message: `Failed saving ${targetPath}: ${String(cause)}` })
		}).pipe(
			Effect.onError(() =>
				Effect.tryPromise({
					try: () => rm(tempPath, { force: true }),
					catch: () => new TlaVerifyError({ message: 'cleanup failed' })
				}).pipe(Effect.ignore)
			)
		);
		return targetPath;
	});
}

function ensureTla2ToolsJar(): Effect.Effect<string, TlaVerifyError> {
	if (process.env.TLA2TOOLS) {
		return existsSync(process.env.TLA2TOOLS)
			? Effect.succeed(process.env.TLA2TOOLS)
			: Effect.fail(
					new TlaVerifyError({ message: `TLA2TOOLS path not found: ${process.env.TLA2TOOLS}` })
				);
	}
	return Effect.gen(function* () {
		if (existsSync(CACHE_JAR)) {
			const valid = yield* verifyJarHash(CACHE_JAR);
			if (valid) return CACHE_JAR;
		}
		console.log(`Downloading pinned tla2tools.jar (${TLA2TOOLS_VERSION})...`);
		return yield* downloadPinnedJar(CACHE_JAR);
	});
}

function runTlc(
	javaBin: string,
	jarPath: string,
	specPath: string,
	cfgPath: string,
	metaDir: string
): Effect.Effect<number, TlaVerifyError> {
	return Effect.callback<number, TlaVerifyError>((resume) => {
		const args = [
			'-XX:+UseParallelGC',
			'-Dtlc2.tool.impl.Tool.generateSpecTE=false',
			'-cp',
			jarPath,
			'tlc2.TLC',
			'-workers',
			'1',
			'-metadir',
			metaDir,
			'-config',
			cfgPath,
			specPath
		];
		const child = spawn(javaBin, args, { cwd: metaDir, stdio: 'inherit' });
		child.on('error', (error) =>
			resume(Effect.fail(new TlaVerifyError({ message: `Failed spawning TLC: ${error.message}` })))
		);
		child.on('exit', (code) => resume(Effect.succeed(code ?? 1)));
	});
}

const specPath = process.argv[2] ? resolve(process.argv[2]) : DEFAULT_SPEC;
const cfgPath = process.argv[3] ? resolve(process.argv[3]) : DEFAULT_CFG;

const program = Effect.gen(function* () {
	const startedAt = Date.now();
	const javaBin = yield* resolveJava();
	const jarPath = yield* ensureTla2ToolsJar();
	const metaDir = yield* Effect.tryPromise({
		try: () => mkdtemp(join(tmpdir(), 'meettime-tlc-')),
		catch: (cause) =>
			new TlaVerifyError({ message: `Failed creating TLC metadir: ${String(cause)}` })
	});

	const cleanup = Effect.tryPromise({
		try: () => rm(metaDir, { recursive: true, force: true }),
		catch: () => new TlaVerifyError({ message: 'cleanup failed' })
	}).pipe(Effect.ignore);

	const exitCode = yield* runTlc(javaBin, jarPath, specPath, cfgPath, metaDir).pipe(
		Effect.ensuring(cleanup)
	);
	const elapsedMs = Date.now() - startedAt;

	if (exitCode !== 0) {
		return yield* Effect.fail(
			new TlaVerifyError({ message: `TLC failed with exit code ${exitCode} (${elapsedMs}ms)` })
		);
	}
	console.log(`TLC verification passed in ${elapsedMs}ms.`);
});

const exit = await Effect.runPromiseExit(program);
if (Exit.isFailure(exit)) {
	console.error(String(exit.cause));
	process.exitCode = 1;
}
