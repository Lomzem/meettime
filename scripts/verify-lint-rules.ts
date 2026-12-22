import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Data, Effect, Exit } from 'effect';

class LintVerifyError extends Data.TaggedError('LintVerifyError')<{
	readonly message: string;
}> {}

interface RuleCase {
	readonly name: string;
	readonly relativePath: string;
	readonly content: string;
	readonly expectFailure: boolean;
	readonly expectedText?: string;
}

const REPO_ROOT = resolve(import.meta.dirname, '..');
const OXLINT_BIN = join(REPO_ROOT, 'node_modules', '.bin', 'oxlint');
const CONFIG_PATH = join(REPO_ROOT, '.oxlintrc.json');
const requireFromRepo = createRequire(join(REPO_ROOT, 'package.json'));

const CASES: readonly RuleCase[] = [
	{
		name: 'bans TryStatement in src',
		relativePath: 'src/bad-try.ts',
		content: 'export function f() { try { return 1; } catch { return 2; } }\n',
		expectFailure: true,
		expectedText: 'no-restricted-syntax'
	},
	{
		name: 'bans ThrowStatement in src',
		relativePath: 'src/bad-throw.ts',
		content: 'export function f() { throw new Error("nope"); }\n',
		expectFailure: true,
		expectedText: 'no-restricted-syntax'
	},
	{
		name: 'bans ThrowStatement in scripts',
		relativePath: 'scripts/bad-throw.ts',
		content: 'export function f() { throw new Error("nope"); }\n',
		expectFailure: true,
		expectedText: 'no-restricted-syntax'
	},
	{
		name: 'bans TryStatement in tests',
		relativePath: 'tests/bad-try.ts',
		content: 'export function f() { try { return 1; } catch { return 2; } }\n',
		expectFailure: true,
		expectedText: 'no-restricted-syntax'
	},
	{
		name: 'allows ThrowStatement in tests',
		relativePath: 'tests/ok-throw.ts',
		content: 'export function blockedStorage() { throw new Error("SecurityError"); }\n',
		expectFailure: false
	},
	{
		name: 'bans max-depth > 2',
		relativePath: 'src/bad-depth.ts',
		content:
			'export function f(a: boolean, b: boolean, c: boolean) { if (a) { if (b) { if (c) { return 1; } } } return 0; }\n',
		expectFailure: true,
		expectedText: 'max-depth'
	},
	{
		name: 'bans explicit any',
		relativePath: 'src/bad-any.ts',
		content: 'export function f(value: any) { return value; }\n',
		expectFailure: true,
		expectedText: 'no-explicit-any'
	}
];

function spawnOxlint(
	cwd: string,
	configPath: string,
	targetPath: string
): Promise<{ readonly exitCode: number; readonly output: string }> {
	return new Promise((resolvePromise, rejectPromise) => {
		const child = spawn(OXLINT_BIN, ['-c', configPath, targetPath], {
			cwd,
			stdio: ['ignore', 'pipe', 'pipe']
		});
		const chunks: string[] = [];
		child.stdout.setEncoding('utf8');
		child.stderr.setEncoding('utf8');
		child.stdout.on('data', (chunk: string) => chunks.push(chunk));
		child.stderr.on('data', (chunk: string) => chunks.push(chunk));
		child.on('error', rejectPromise);
		child.on('close', (code) => {
			resolvePromise({ exitCode: code ?? 1, output: chunks.join('') });
		});
	});
}

function runOxlint(
	cwd: string,
	configPath: string,
	targetPath: string
): Effect.Effect<{ readonly exitCode: number; readonly output: string }, LintVerifyError> {
	return Effect.tryPromise({
		try: () => spawnOxlint(cwd, configPath, targetPath),
		catch: (cause) =>
			new LintVerifyError({
				message: `failed to spawn oxlint: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});
}

function prepareConfig(tempDir: string): Effect.Effect<string, LintVerifyError> {
	return Effect.tryPromise({
		try: async () => {
			const raw = await readFile(CONFIG_PATH, 'utf8');
			const parsed = JSON.parse(raw) as Record<string, unknown>;
			const pluginResolved = requireFromRepo.resolve('oxlint-plugin-eslint');
			parsed.jsPlugins = [{ name: 'eslint-js', specifier: pluginResolved }];
			const tempConfig = join(tempDir, '.oxlintrc.json');
			await writeFile(tempConfig, JSON.stringify(parsed, null, 2), 'utf8');
			return tempConfig;
		},
		catch: (cause) =>
			new LintVerifyError({
				message: `failed to prepare config: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});
}

function checkCase(
	tempDir: string,
	tempConfig: string,
	ruleCase: RuleCase
): Effect.Effect<void, LintVerifyError> {
	return Effect.gen(function* () {
		const fullPath = join(tempDir, ruleCase.relativePath);
		yield* Effect.tryPromise({
			try: async () => {
				await mkdir(dirname(fullPath), { recursive: true });
				await writeFile(fullPath, ruleCase.content, 'utf8');
			},
			catch: (cause) =>
				new LintVerifyError({
					message: `failed writing ${ruleCase.relativePath}: ${String(cause)}`
				})
		});

		const result = yield* runOxlint(tempDir, tempConfig, ruleCase.relativePath);
		if (ruleCase.expectFailure && result.exitCode === 0) {
			return yield* Effect.fail(
				new LintVerifyError({
					message: `Case "${ruleCase.name}" unexpectedly passed oxlint:\n${result.output}`
				})
			);
		}
		if (!ruleCase.expectFailure && result.exitCode !== 0) {
			return yield* Effect.fail(
				new LintVerifyError({
					message: `Case "${ruleCase.name}" unexpectedly failed oxlint:\n${result.output}`
				})
			);
		}
		if (ruleCase.expectedText && !result.output.includes(ruleCase.expectedText)) {
			return yield* Effect.fail(
				new LintVerifyError({
					message: `Case "${ruleCase.name}" missing "${ruleCase.expectedText}" in output:\n${result.output}`
				})
			);
		}
		console.log(`PASS: ${ruleCase.name}`);
	});
}

const program = Effect.gen(function* () {
	const tempDir = yield* Effect.tryPromise({
		try: () => mkdtemp(join(tmpdir(), 'meettime-oxlint-')),
		catch: (cause) => new LintVerifyError({ message: `mkdtemp failed: ${String(cause)}` })
	});

	const run = Effect.gen(function* () {
		const tempConfig = yield* prepareConfig(tempDir);
		for (const ruleCase of CASES) {
			yield* checkCase(tempDir, tempConfig, ruleCase);
		}
	});

	const cleanup = Effect.tryPromise({
		try: () => rm(tempDir, { recursive: true, force: true }),
		catch: () => new LintVerifyError({ message: 'cleanup failed' })
	}).pipe(Effect.ignore);

	yield* run.pipe(Effect.ensuring(cleanup));
	console.log(`Verified ${CASES.length} oxlint policy rules.`);
});

const exit = await Effect.runPromiseExit(program);
if (Exit.isFailure(exit)) {
	console.error(`Lint rule verification failed: ${String(exit.cause)}`);
	process.exitCode = 1;
}
