import { spawn } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Cause, Data, Effect, Exit } from 'effect';
import { compile } from 'svelte/compiler';
import svelteConfig from '../svelte.config.js';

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
const ESLINT_BIN = join(REPO_ROOT, 'node_modules', '.bin', 'eslint');
const OXLINT_CONFIG_PATH = join(REPO_ROOT, '.oxlintrc.json');
const ESLINT_CONFIG_PATH = join(REPO_ROOT, 'eslint.config.mjs');
const APP_CSS_PATH = join(REPO_ROOT, 'src', 'routes', 'app.css');
const requireFromRepo = createRequire(join(REPO_ROOT, 'package.json'));

const OXLINT_CASES: readonly RuleCase[] = [
	{
		name: 'oxlint bans TryStatement in src',
		relativePath: 'src/bad-try.ts',
		content: 'export function f() { try { return 1; } catch { return 2; } }\n',
		expectFailure: true,
		expectedText: 'no-restricted-syntax'
	},
	{
		name: 'oxlint bans ThrowStatement in src',
		relativePath: 'src/bad-throw.ts',
		content: 'export function f() { throw new Error("nope"); }\n',
		expectFailure: true,
		expectedText: 'no-restricted-syntax'
	},
	{
		name: 'oxlint bans ThrowStatement in scripts',
		relativePath: 'scripts/bad-throw.ts',
		content: 'export function f() { throw new Error("nope"); }\n',
		expectFailure: true,
		expectedText: 'no-restricted-syntax'
	},
	{
		name: 'oxlint bans TryStatement in tests',
		relativePath: 'tests/bad-try.ts',
		content: 'export function f() { try { return 1; } catch { return 2; } }\n',
		expectFailure: true,
		expectedText: 'no-restricted-syntax'
	},
	{
		name: 'oxlint allows ThrowStatement in tests',
		relativePath: 'tests/ok-throw.ts',
		content: 'export function blockedStorage() { throw new Error("SecurityError"); }\n',
		expectFailure: false
	},
	{
		name: 'oxlint bans max-depth > 2',
		relativePath: 'src/bad-depth.ts',
		content:
			'export function f(a: boolean, b: boolean, c: boolean) { if (a) { if (b) { if (c) { return 1; } } } return 0; }\n',
		expectFailure: true,
		expectedText: 'max-depth'
	},
	{
		name: 'oxlint bans explicit any',
		relativePath: 'src/bad-any.ts',
		content: 'export function f(value: any) { return value; }\n',
		expectFailure: true,
		expectedText: 'no-explicit-any'
	},
	{
		name: 'oxlint bans $effect in .svelte',
		relativePath: 'src/bad-effect.svelte',
		content: '<script lang="ts">$effect(() => { console.log(1); });</script><p>x</p>\n',
		expectFailure: true,
		expectedText: 'no-restricted-syntax'
	},
	{
		name: 'oxlint bans $effect.pre in .svelte',
		relativePath: 'src/bad-effect-pre.svelte',
		content: '<script lang="ts">$effect.pre(() => { console.log(1); });</script><p>x</p>\n',
		expectFailure: true,
		expectedText: 'no-restricted-syntax'
	},
	{
		name: 'oxlint bans $effect.root in .svelte.ts',
		relativePath: 'src/bad-effect-root.svelte.ts',
		content: 'export const stop = $effect.root(() => {});\n',
		expectFailure: true,
		expectedText: 'no-restricted-syntax'
	},
	{
		name: 'oxlint bans $effect.tracking in .svelte.ts',
		relativePath: 'src/bad-effect-tracking.svelte.ts',
		content: 'export const tracking = () => $effect.tracking();\n',
		expectFailure: true,
		expectedText: 'no-restricted-syntax'
	},
	{
		name: 'oxlint bans $effect in tests',
		relativePath: 'tests/bad-effect.ts',
		content: 'export function bad() { return $effect(() => {}); }\n',
		expectFailure: true,
		expectedText: 'no-restricted-syntax'
	}
];

const ESLINT_CASES: readonly RuleCase[] = [
	{
		name: 'eslint allows semantic classes and layout on UI components',
		relativePath: 'src/routes/OkComponent.svelte',
		content:
			'<script lang="ts">import { Button } from "$lib/components/ui/button";</script><div class="flex gap-2 bg-card text-foreground"><Button class="mt-2">OK</Button></div>\n',
		expectFailure: false
	},
	{
		name: 'eslint shadcn/no-restyle rejects visual override on UI component',
		relativePath: 'src/routes/BadRestyle.svelte',
		content:
			'<script lang="ts">import { Button } from "$lib/components/ui/button";</script><Button class="rounded-full">Bad</Button>\n',
		expectFailure: true,
		expectedText: 'shadcn/no-restyle'
	},
	{
		name: 'eslint shadcn/no-raw-colors rejects raw palette class in .svelte',
		relativePath: 'src/routes/BadRawColor.svelte',
		content: '<div class="text-red-500">Bad</div>\n',
		expectFailure: true,
		expectedText: 'shadcn/no-raw-colors'
	},
	{
		name: 'eslint shadcn/no-arbitrary-values rejects arbitrary class in .svelte',
		relativePath: 'src/routes/BadArbitrary.svelte',
		content: '<div class="text-[11px]">Bad</div>\n',
		expectFailure: true,
		expectedText: 'shadcn/no-arbitrary-values'
	},
	{
		name: 'eslint shadcn/no-inline-styles rejects style attribute in .svelte',
		relativePath: 'src/routes/BadInlineStyle.svelte',
		content: '<div style="color: red">Bad</div>\n',
		expectFailure: true,
		expectedText: 'shadcn/no-inline-styles'
	},
	{
		name: 'eslint shadcn/require-static-classes rejects dynamic class on UI component',
		relativePath: 'src/routes/BadDynamicClass.svelte',
		content:
			'<script lang="ts">import { Button } from "$lib/components/ui/button"; let { tone }: { tone: string } = $props();</script><Button class={`bg-${tone}`}>Bad</Button>\n',
		expectFailure: true,
		expectedText: 'shadcn/require-static-classes'
	},
	{
		name: 'eslint shadcn/no-unknown-classes rejects unknown utility class',
		relativePath: 'src/routes/BadUnknownClass.svelte',
		content: '<div class="not-a-real-tailwind-class">Bad</div>\n',
		expectFailure: true,
		expectedText: 'shadcn/no-unknown-classes'
	},
	{
		name: 'eslint shadcn/no-raw-colors catches raw color string in heatmap.ts',
		relativePath: 'src/lib/features/heatmap/heatmap.ts',
		content: 'export const badClass = "bg-red-500";\n',
		expectFailure: true,
		expectedText: 'shadcn/no-raw-colors'
	},
	{
		name: 'eslint shadcn/no-arbitrary-values catches arbitrary value string in heatmap.ts',
		relativePath: 'src/lib/features/heatmap/heatmap.ts',
		content: 'export const badClass = "h-[345px]";\n',
		expectFailure: true,
		expectedText: 'shadcn/no-arbitrary-values'
	},
	{
		name: 'eslint bans try/catch inside Svelte template handler',
		relativePath: 'src/routes/BadTemplateTry.svelte',
		content:
			'<button type="button" onclick={() => { try { console.log(1); } catch { console.log(2); } }}>x</button>\n',
		expectFailure: true,
		expectedText: 'no-restricted-syntax'
	},
	{
		name: 'eslint bans throw inside Svelte template handler',
		relativePath: 'src/routes/BadTemplateThrow.svelte',
		content: '<button type="button" onclick={() => { throw new Error("bad"); }}>x</button>\n',
		expectFailure: true,
		expectedText: 'no-restricted-syntax'
	},
	{
		name: 'eslint bans $effect inside Svelte template handler',
		relativePath: 'src/routes/BadTemplateEffect.svelte',
		content: '<button type="button" onclick={() => { $effect(() => {}); }}>x</button>\n',
		expectFailure: true,
		expectedText: 'no-restricted-syntax'
	},
	{
		name: 'eslint bans explicit any inside Svelte template handler',
		relativePath: 'src/routes/BadTemplateAny.svelte',
		content:
			'<script lang="ts">let count = $state(0);</script><button type="button" onclick={(event: any) => { console.log(event, count); }}>x</button>\n',
		expectFailure: true,
		expectedText: 'Avoid any types'
	},
	{
		name: 'eslint bans max-depth > 2 inside Svelte template handler',
		relativePath: 'src/routes/BadTemplateDepth.svelte',
		content:
			'<script lang="ts">let a = true; let b = true; let c = true;</script><button type="button" onclick={() => { if (a) { if (b) { if (c) { console.log(1); } } } }}>x</button>\n',
		expectFailure: true,
		expectedText: 'max-depth'
	}
];

function spawnProcess(
	command: string,
	args: readonly string[],
	cwd: string
): Promise<{ readonly exitCode: number; readonly output: string }> {
	return new Promise((resolvePromise, rejectPromise) => {
		const child = spawn(command, [...args], {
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

function runCommand(
	label: string,
	command: string,
	args: readonly string[],
	cwd: string
): Effect.Effect<{ readonly exitCode: number; readonly output: string }, LintVerifyError> {
	return Effect.tryPromise({
		try: () => spawnProcess(command, args, cwd),
		catch: (cause) =>
			new LintVerifyError({
				message: `failed to spawn ${label}: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});
}

function prepareOxlintConfig(tempDir: string): Effect.Effect<string, LintVerifyError> {
	return Effect.tryPromise({
		try: async () => {
			const raw = await readFile(OXLINT_CONFIG_PATH, 'utf8');
			const parsed = JSON.parse(raw) as Record<string, unknown>;
			const pluginResolved = requireFromRepo.resolve('oxlint-plugin-eslint');
			parsed.jsPlugins = [{ name: 'eslint-js', specifier: pluginResolved }];
			const tempConfig = join(tempDir, '.oxlintrc.json');
			await writeFile(tempConfig, JSON.stringify(parsed, null, 2), 'utf8');
			return tempConfig;
		},
		catch: (cause) =>
			new LintVerifyError({
				message: `failed to prepare oxlint config: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});
}

function stageThemeCss(tempDir: string): Effect.Effect<void, LintVerifyError> {
	return Effect.tryPromise({
		try: async () => {
			const targetCss = join(tempDir, 'src', 'routes', 'app.css');
			await mkdir(dirname(targetCss), { recursive: true });
			await copyFile(APP_CSS_PATH, targetCss);
		},
		catch: (cause) =>
			new LintVerifyError({
				message: `failed staging app.css: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});
}

function writeTempFixture(
	tempDir: string,
	relativePath: string,
	content: string
): Effect.Effect<void, LintVerifyError> {
	return Effect.tryPromise({
		try: async () => {
			const fullPath = join(tempDir, relativePath);
			await mkdir(dirname(fullPath), { recursive: true });
			await writeFile(fullPath, content, 'utf8');
		},
		catch: (cause) =>
			new LintVerifyError({
				message: `failed writing ${relativePath}: ${String(cause)}`
			})
	});
}

function assertCaseResult(
	toolLabel: string,
	ruleCase: RuleCase,
	result: { readonly exitCode: number; readonly output: string }
): Effect.Effect<void, LintVerifyError> {
	if (ruleCase.expectFailure && result.exitCode === 0) {
		return Effect.fail(
			new LintVerifyError({
				message: `Case "${ruleCase.name}" unexpectedly passed ${toolLabel}:\n${result.output}`
			})
		);
	}
	if (!ruleCase.expectFailure && result.exitCode !== 0) {
		return Effect.fail(
			new LintVerifyError({
				message: `Case "${ruleCase.name}" unexpectedly failed ${toolLabel}:\n${result.output}`
			})
		);
	}
	if (ruleCase.expectedText && !result.output.includes(ruleCase.expectedText)) {
		return Effect.fail(
			new LintVerifyError({
				message: `Case "${ruleCase.name}" missing "${ruleCase.expectedText}" in output:\n${result.output}`
			})
		);
	}
	console.log(`PASS: ${ruleCase.name}`);
	return Effect.void;
}

function verifyOxlintCases(tempDir: string): Effect.Effect<void, LintVerifyError> {
	return Effect.gen(function* () {
		const tempConfig = yield* prepareOxlintConfig(tempDir);
		for (const ruleCase of OXLINT_CASES) {
			yield* writeTempFixture(tempDir, ruleCase.relativePath, ruleCase.content);
			const result = yield* runCommand(
				'oxlint',
				OXLINT_BIN,
				['-c', tempConfig, ruleCase.relativePath],
				tempDir
			);
			yield* assertCaseResult('oxlint', ruleCase, result);
		}
	});
}

function verifyEslintCases(tempDir: string): Effect.Effect<void, LintVerifyError> {
	return Effect.gen(function* () {
		yield* stageThemeCss(tempDir);
		for (const ruleCase of ESLINT_CASES) {
			yield* writeTempFixture(tempDir, ruleCase.relativePath, ruleCase.content);
			const result = yield* runCommand(
				'eslint',
				ESLINT_BIN,
				['--no-config-lookup', '-c', ESLINT_CONFIG_PATH, ruleCase.relativePath],
				tempDir
			);
			yield* assertCaseResult('eslint', ruleCase, result);
		}
	});
}

type DynamicCompileOptionsFn = NonNullable<
	NonNullable<typeof svelteConfig.vitePlugin>['dynamicCompileOptions']
>;
type DynamicCompileOptionsArg = Parameters<DynamicCompileOptionsFn>[0];

function resolveSvelteCompileOptions(
	dynamicCompileOptions: DynamicCompileOptionsFn,
	filename: string,
	code: string
) {
	return Effect.tryPromise({
		try: async () =>
			await dynamicCompileOptions({
				filename,
				code,
				compileOptions: {},
				environment: {} as DynamicCompileOptionsArg['environment']
			}),
		catch: (cause) =>
			new LintVerifyError({
				message: `dynamicCompileOptions failed for ${filename}: ${String(cause)}`
			})
	});
}

function verifySvelteRunesCompiler(): Effect.Effect<void, LintVerifyError> {
	return Effect.gen(function* () {
		const dynamicCompileOptions = svelteConfig.vitePlugin?.dynamicCompileOptions;
		if (typeof dynamicCompileOptions !== 'function') {
			return yield* Effect.fail(
				new LintVerifyError({
					message: 'svelte.config.js is missing vitePlugin.dynamicCompileOptions'
				})
			);
		}

		const legacySource = '<script>let count = 0; $: doubled = count * 2;</script><p>{doubled}</p>';
		const srcFilename = 'src/Legacy.svelte';
		const srcOptions = yield* resolveSvelteCompileOptions(
			dynamicCompileOptions,
			srcFilename,
			legacySource
		);
		if (srcOptions?.runes !== true) {
			return yield* Effect.fail(
				new LintVerifyError({
					message: `svelte.config.js did not return { runes: true } for ${srcFilename}`
				})
			);
		}

		const legacyExit = yield* Effect.exit(
			Effect.try({
				try: () => compile(legacySource, { filename: srcFilename, ...srcOptions }),
				catch: (cause) => cause
			})
		);
		if (Exit.isSuccess(legacyExit)) {
			return yield* Effect.fail(
				new LintVerifyError({
					message: 'Svelte compiler unexpectedly accepted legacy `$:` statement in runes mode'
				})
			);
		}
		const errorOpt = Cause.findErrorOption(legacyExit.cause);
		const rawError = errorOpt._tag === 'Some' ? errorOpt.value : legacyExit.cause;
		const legacyMessage = rawError instanceof Error ? rawError.message : String(rawError);
		if (!legacyMessage.includes('$:') && !legacyMessage.includes('legacy_reactive_statement')) {
			return yield* Effect.fail(
				new LintVerifyError({
					message: `Svelte compiler failed with unexpected error for legacy $: ${legacyMessage}`
				})
			);
		}
		console.log('PASS: svelte.config.js enables runes: true for src/Legacy.svelte and rejects $:');

		const depFilename = 'node_modules/pkg/Legacy.svelte';
		const depOptions = yield* resolveSvelteCompileOptions(
			dynamicCompileOptions,
			depFilename,
			legacySource
		);
		if (depOptions !== undefined) {
			return yield* Effect.fail(
				new LintVerifyError({
					message: `svelte.config.js expected undefined for ${depFilename}, got ${JSON.stringify(depOptions)}`
				})
			);
		}
		yield* Effect.try({
			try: () => compile(legacySource, { filename: depFilename }),
			catch: (cause) =>
				new LintVerifyError({
					message: `Svelte compiler unexpectedly rejected legacy node_modules component: ${cause instanceof Error ? cause.message : String(cause)}`
				})
		});
		console.log('PASS: svelte.config.js returns undefined for node_modules/pkg/Legacy.svelte');

		const validSource =
			'<script lang="ts">let count = $state(0); const doubled = $derived(count * 2);</script><p>{doubled}</p>';
		const validFilename = 'src/ValidRunes.svelte';
		const validOptions = yield* resolveSvelteCompileOptions(
			dynamicCompileOptions,
			validFilename,
			validSource
		);
		yield* Effect.try({
			try: () => compile(validSource, { filename: validFilename, ...validOptions }),
			catch: (cause) =>
				new LintVerifyError({
					message: `Svelte compiler unexpectedly rejected valid runes component: ${cause instanceof Error ? cause.message : String(cause)}`
				})
		});
		console.log('PASS: svelte compiler accepts valid runes component under svelte.config.js');
	});
}

function verifyStructureSelfTest(): Effect.Effect<void, LintVerifyError> {
	return Effect.gen(function* () {
		const result = yield* runCommand(
			'verify-structure',
			'bun',
			['scripts/verify-structure.ts', '--self-test'],
			REPO_ROOT
		);
		if (result.exitCode !== 0) {
			return yield* Effect.fail(
				new LintVerifyError({
					message: `verify-structure --self-test failed:\n${result.output}`
				})
			);
		}
		process.stdout.write(result.output);
	});
}

function verifyTlaSyncSelfTest(): Effect.Effect<void, LintVerifyError> {
	return Effect.gen(function* () {
		const result = yield* runCommand(
			'verify-tla-sync',
			'bun',
			['scripts/verify-tla-sync.ts', '--self-test'],
			REPO_ROOT
		);
		if (result.exitCode !== 0) {
			return yield* Effect.fail(
				new LintVerifyError({
					message: `verify-tla-sync --self-test failed:\n${result.output}`
				})
			);
		}
		process.stdout.write(result.output);
	});
}

const program = Effect.gen(function* () {
	const tempDir = yield* Effect.tryPromise({
		try: () => mkdtemp(join(tmpdir(), 'meettime-lint-rules-')),
		catch: (cause) => new LintVerifyError({ message: `mkdtemp failed: ${String(cause)}` })
	});

	const run = Effect.gen(function* () {
		yield* verifyOxlintCases(tempDir);
		yield* verifyEslintCases(tempDir);
		yield* verifySvelteRunesCompiler();
		yield* verifyStructureSelfTest();
		yield* verifyTlaSyncSelfTest();
	});

	const cleanup = Effect.tryPromise({
		try: () => rm(tempDir, { recursive: true, force: true }),
		catch: () => new LintVerifyError({ message: 'cleanup failed' })
	}).pipe(Effect.ignore);

	yield* run.pipe(Effect.ensuring(cleanup));
	console.log(
		`Verified ${OXLINT_CASES.length} oxlint, ${ESLINT_CASES.length} eslint, 3 Svelte runes config/compiler, structure self-test, and TLA+ sync self-test rules.`
	);
});

const exit = await Effect.runPromiseExit(program);
if (Exit.isFailure(exit)) {
	console.error(`Lint rule verification failed: ${String(exit.cause)}`);
	process.exitCode = 1;
}
