import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, normalize, relative, resolve } from 'node:path';
import { Data, Effect, Exit } from 'effect';

const REPO_ROOT = resolve(import.meta.dirname, '..');

const BANNED_PACKAGES = new Set([
	'react',
	'react-dom',
	'@types/react',
	'@types/react-dom',
	'@ui-sdk/react',
	'@vitejs/plugin-react',
	'lucide-react',
	'shadcn'
]);

const LEGACY_SRC_DIRS = ['domain', 'effects', 'components'] as const;

class StructureError extends Data.TaggedError('StructureError')<{
	readonly message: string;
}> {}

interface FileEntry {
	readonly absPath: string;
	readonly relPath: string;
}

function toPosix(pathValue: string): string {
	return pathValue.replaceAll('\\', '/');
}

function pathExists(target: string): Effect.Effect<boolean> {
	return Effect.tryPromise({
		try: async () => {
			await stat(target);
			return true;
		},
		catch: () => false
	}).pipe(Effect.catch(() => Effect.succeed(false)));
}

async function walkDirectory(dir: string, rootDir: string, results: FileEntry[]): Promise<void> {
	const entries = await readdir(dir, { withFileTypes: true });
	for (const entry of entries) {
		const absPath = join(dir, entry.name);
		if (entry.isDirectory()) {
			await walkDirectory(absPath, rootDir, results);
		} else {
			results.push({ absPath, relPath: toPosix(relative(rootDir, absPath)) });
		}
	}
}

function listFilesRecursive(
	dir: string,
	rootDir: string
): Effect.Effect<readonly FileEntry[], StructureError> {
	return Effect.tryPromise({
		try: async () => {
			const results: FileEntry[] = [];
			await walkDirectory(dir, rootDir, results);
			return results.sort((a, b) => a.relPath.localeCompare(b.relPath));
		},
		catch: (cause) =>
			new StructureError({
				message: `Failed reading ${dir}: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});
}

function listDirectEntries(dir: string) {
	return Effect.tryPromise({
		try: () => readdir(dir, { withFileTypes: true }),
		catch: (cause) =>
			new StructureError({
				message: `Failed listing ${dir}: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});
}

function findBannedPackagesInSection(
	record: unknown,
	section: 'dependencies' | 'devDependencies'
): readonly string[] {
	if (typeof record !== 'object' || record === null) return [];
	return Object.keys(record)
		.filter((pkg) => BANNED_PACKAGES.has(pkg))
		.map((pkg) => `Banned React package "${pkg}" found in package.json (${section})`);
}

function checkReactPackages(rootDir: string): Effect.Effect<readonly string[], StructureError> {
	return Effect.gen(function* () {
		const pkgPath = join(rootDir, 'package.json');
		if (!(yield* pathExists(pkgPath))) return [];
		const raw = yield* Effect.tryPromise({
			try: () => readFile(pkgPath, 'utf8'),
			catch: (cause) =>
				new StructureError({
					message: `Failed reading package.json: ${cause instanceof Error ? cause.message : String(cause)}`
				})
		});
		const parsed = yield* Effect.try({
			try: () => JSON.parse(raw) as Record<string, unknown>,
			catch: (cause) =>
				new StructureError({
					message: `Invalid package.json: ${cause instanceof Error ? cause.message : String(cause)}`
				})
		});

		return [
			...findBannedPackagesInSection(parsed.dependencies, 'dependencies'),
			...findBannedPackagesInSection(parsed.devDependencies, 'devDependencies')
		];
	});
}

function checkLegacyAndReactFiles(
	rootDir: string
): Effect.Effect<readonly string[], StructureError> {
	return Effect.gen(function* () {
		const srcDir = join(rootDir, 'src');
		if (!(yield* pathExists(srcDir))) return [];

		const violations: string[] = [];
		for (const legacyDir of LEGACY_SRC_DIRS) {
			if (yield* pathExists(join(srcDir, legacyDir))) {
				violations.push(`Legacy layer directory "src/${legacyDir}" is forbidden`);
			}
		}

		const srcFiles = yield* listFilesRecursive(srcDir, rootDir);
		for (const file of srcFiles) {
			if (file.relPath.endsWith('.tsx') || file.relPath.endsWith('.jsx')) {
				violations.push(`React file "${file.relPath}" is forbidden under src/`);
			}
		}
		return violations;
	});
}

function checkComponentsSubdir(libDir: string): Effect.Effect<readonly string[], StructureError> {
	return Effect.gen(function* () {
		const componentsDir = join(libDir, 'components');
		if (!(yield* pathExists(componentsDir))) return [];
		const entries = yield* listDirectEntries(componentsDir);
		return entries
			.filter((entry) => !entry.isDirectory() || entry.name !== 'ui')
			.map(
				(entry) =>
					`Unexpected entry "src/lib/components/${entry.name}": only "src/lib/components/ui/" is allowed`
			);
	});
}

function checkFeaturesSubdir(libDir: string): Effect.Effect<readonly string[], StructureError> {
	return Effect.gen(function* () {
		const featuresDir = join(libDir, 'features');
		if (!(yield* pathExists(featuresDir))) return [];
		const entries = yield* listDirectEntries(featuresDir);
		const violations: string[] = [];
		for (const entry of entries) {
			if (!entry.isDirectory()) {
				violations.push(
					`Unexpected file "src/lib/features/${entry.name}": group code into feature directories`
				);
				continue;
			}
			const facadeExists = yield* pathExists(join(featuresDir, entry.name, 'index.ts'));
			if (!facadeExists) {
				violations.push(
					`Feature directory "src/lib/features/${entry.name}" is missing public facade "index.ts"`
				);
			}
		}
		return violations;
	});
}

function checkLibLayout(rootDir: string): Effect.Effect<readonly string[], StructureError> {
	return Effect.gen(function* () {
		const libDir = join(rootDir, 'src', 'lib');
		if (!(yield* pathExists(libDir))) return [];

		const topEntries = yield* listDirectEntries(libDir);
		const topViolations = topEntries
			.filter(
				(entry) =>
					!(entry.isDirectory() && (entry.name === 'components' || entry.name === 'features'))
			)
			.map(
				(entry) =>
					`Unexpected entry "src/lib/${entry.name}": only "src/lib/components/ui/" and "src/lib/features/<feature>/" are allowed`
			);

		const compViolations = yield* checkComponentsSubdir(libDir);
		const featureViolations = yield* checkFeaturesSubdir(libDir);
		return [...topViolations, ...compViolations, ...featureViolations];
	});
}

function extractImportSpecifiers(source: string): readonly string[] {
	const specifiers: string[] = [];
	const staticPattern = /\b(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
	for (const match of source.matchAll(staticPattern)) {
		specifiers.push(match[1]);
	}
	const dynamicPattern = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
	for (const match of source.matchAll(dynamicPattern)) {
		specifiers.push(match[1]);
	}
	return specifiers;
}

type SrcZone =
	| { readonly kind: 'ui' }
	| { readonly kind: 'feature'; readonly name: string; readonly subpath: string | null }
	| { readonly kind: 'other' };

function classifySrcPath(relFromSrc: string): SrcZone {
	if (relFromSrc === 'lib/components/ui' || relFromSrc.startsWith('lib/components/ui/')) {
		return { kind: 'ui' };
	}
	const featureMatch = /^lib\/features\/([^/]+)(?:\/(.*))?$/.exec(relFromSrc);
	if (featureMatch) {
		const rawSubpath = featureMatch[2]?.replace(/\/+$/, '') ?? '';
		return {
			kind: 'feature',
			name: featureMatch[1],
			subpath: rawSubpath.length > 0 ? rawSubpath : null
		};
	}
	return { kind: 'other' };
}

function resolveSrcImport(fileRelFromSrc: string, specifier: string): string | null {
	if (specifier.startsWith('$lib/')) {
		return toPosix(normalize(`lib/${specifier.slice('$lib/'.length)}`));
	}
	if (specifier.startsWith('./') || specifier.startsWith('../')) {
		const joined = toPosix(normalize(join(dirname(fileRelFromSrc), specifier)));
		if (joined.startsWith('..')) return null;
		return joined;
	}
	return null;
}

function checkDagRule(
	sourceFile: string,
	sourceZone: SrcZone,
	targetZone: SrcZone,
	specifier: string
): string | null {
	if (sourceZone.kind === 'ui' && targetZone.kind === 'feature') {
		return `DAG violation in ${sourceFile}: components/ui/** cannot import features/** ("${specifier}")`;
	}
	if (sourceZone.kind !== 'feature') return null;

	if (sourceZone.name === 'schedule') {
		const isSelf = targetZone.kind === 'feature' && targetZone.name === 'schedule';
		if (!isSelf && targetZone.kind !== 'other') {
			return `DAG violation in ${sourceFile}: features/schedule/** cannot import other features or components/ui/** ("${specifier}")`;
		}
		return null;
	}

	if (sourceZone.name === 'session') {
		const isAllowed =
			targetZone.kind === 'other' ||
			(targetZone.kind === 'feature' &&
				(targetZone.name === 'session' || targetZone.name === 'schedule'));
		if (!isAllowed) {
			return `DAG violation in ${sourceFile}: features/session/** may import only features/schedule/** ("${specifier}")`;
		}
		return null;
	}

	if (
		targetZone.kind === 'feature' &&
		targetZone.name !== sourceZone.name &&
		targetZone.name !== 'schedule' &&
		targetZone.name !== 'session'
	) {
		return `DAG violation in ${sourceFile}: UI feature "${sourceZone.name}" cannot import sibling UI feature "${targetZone.name}" ("${specifier}")`;
	}
	return null;
}

function checkFacadeRule(
	sourceFile: string,
	sourceZone: SrcZone,
	targetZone: SrcZone,
	specifier: string
): string | null {
	if (targetZone.kind !== 'feature') return null;
	const isSameFeature = sourceZone.kind === 'feature' && sourceZone.name === targetZone.name;
	if (isSameFeature || targetZone.subpath === null) return null;
	return `Facade violation in ${sourceFile}: external imports of feature "${targetZone.name}" must use "$lib/features/${targetZone.name}" instead of "${specifier}"`;
}

function checkBrowserSafeScheduleFacade(relFromSrc: string, specifier: string): string | null {
	if (relFromSrc !== 'lib/features/schedule/index.ts') return null;
	if (specifier.startsWith('node:') || specifier.includes('schedule-file')) {
		return `Browser boundary violation in src/${relFromSrc}: schedule facade must not import "${specifier}"`;
	}
	return null;
}

function collectFileImportViolations(file: FileEntry, content: string): readonly string[] {
	const sourceZone = classifySrcPath(file.relPath);
	const sourceFile = `src/${file.relPath}`;
	const violations: string[] = [];

	for (const specifier of extractImportSpecifiers(content)) {
		const boundaryError = checkBrowserSafeScheduleFacade(file.relPath, specifier);
		if (boundaryError) violations.push(boundaryError);

		const resolved = resolveSrcImport(file.relPath, specifier);
		if (!resolved) continue;
		const targetZone = classifySrcPath(resolved);

		const dagError = checkDagRule(sourceFile, sourceZone, targetZone, specifier);
		if (dagError) {
			violations.push(dagError);
			continue;
		}
		const facadeError = checkFacadeRule(sourceFile, sourceZone, targetZone, specifier);
		if (facadeError) violations.push(facadeError);
	}
	return violations;
}

function isCodeFile(relPath: string): boolean {
	return relPath.endsWith('.ts') || relPath.endsWith('.js') || relPath.endsWith('.svelte');
}

function checkSrcImports(rootDir: string): Effect.Effect<readonly string[], StructureError> {
	return Effect.gen(function* () {
		const srcDir = join(rootDir, 'src');
		if (!(yield* pathExists(srcDir))) return [];

		const files = yield* listFilesRecursive(srcDir, srcDir);
		const violations: string[] = [];

		for (const file of files) {
			if (!isCodeFile(file.relPath)) continue;
			const content = yield* Effect.tryPromise({
				try: () => readFile(file.absPath, 'utf8'),
				catch: (cause) =>
					new StructureError({
						message: `Failed reading ${file.absPath}: ${cause instanceof Error ? cause.message : String(cause)}`
					})
			});
			violations.push(...collectFileImportViolations(file, content));
		}

		return violations;
	});
}

function verifyRoot(rootDir: string): Effect.Effect<readonly string[], StructureError> {
	return Effect.gen(function* () {
		const pkgViolations = yield* checkReactPackages(rootDir);
		const fileViolations = yield* checkLegacyAndReactFiles(rootDir);
		const layoutViolations = yield* checkLibLayout(rootDir);
		const importViolations = yield* checkSrcImports(rootDir);
		return [...pkgViolations, ...fileViolations, ...layoutViolations, ...importViolations];
	});
}

interface SelfTestCase {
	readonly name: string;
	readonly files: Readonly<Record<string, string>>;
	readonly expectedSubstring: string | null;
}

const SELF_TEST_CASES: readonly SelfTestCase[] = [
	{
		name: 'valid feature DAG with public facades passes',
		files: {
			'package.json': '{"dependencies":{"svelte":"5.63.0"}}',
			'src/lib/components/ui/button/Button.svelte':
				'<script lang="ts">import { cn } from "../cn";</script>',
			'src/lib/features/schedule/schedule.ts': 'export const ok = true;',
			'src/lib/features/schedule/index.ts': 'export { ok } from "./schedule";',
			'src/lib/features/session/app-state.ts':
				'import { ok } from "$lib/features/schedule"; export { ok };',
			'src/lib/features/session/index.ts': 'export { ok } from "./app-state";',
			'src/lib/features/subject-picker/Picker.svelte':
				'<script lang="ts">import { Button } from "$lib/components/ui/button"; import { ok } from "$lib/features/session";</script>',
			'src/lib/features/subject-picker/index.ts':
				'export { default as SubjectPicker } from "./Picker.svelte";',
			'src/routes/+page.svelte':
				'<script lang="ts">import { SubjectPicker } from "$lib/features/subject-picker";</script>'
		},
		expectedSubstring: null
	},
	{
		name: 'rejects .tsx file under src/',
		files: {
			'package.json': '{}',
			'src/App.tsx': 'export const App = () => null;'
		},
		expectedSubstring: 'React file "src/App.tsx" is forbidden'
	},
	{
		name: 'rejects React dependency in package.json',
		files: {
			'package.json': '{"dependencies":{"react":"19.0.0"}}'
		},
		expectedSubstring: 'Banned React package "react"'
	},
	{
		name: 'rejects legacy src/domain directory',
		files: {
			'package.json': '{}',
			'src/domain/schedule.ts': 'export const x = 1;'
		},
		expectedSubstring: 'Legacy layer directory "src/domain"'
	},
	{
		name: 'rejects stray directory under src/lib/',
		files: {
			'package.json': '{}',
			'src/lib/utils/helper.ts': 'export const x = 1;'
		},
		expectedSubstring: 'Unexpected entry "src/lib/utils"'
	},
	{
		name: 'rejects feature directory missing index.ts facade',
		files: {
			'package.json': '{}',
			'src/lib/features/schedule/schedule.ts': 'export const x = 1;'
		},
		expectedSubstring:
			'Feature directory "src/lib/features/schedule" is missing public facade "index.ts"'
	},
	{
		name: 'rejects components/ui importing features',
		files: {
			'package.json': '{}',
			'src/lib/features/schedule/index.ts': 'export const x = 1;',
			'src/lib/components/ui/button/Button.svelte':
				'<script lang="ts">import { x } from "$lib/features/schedule";</script>'
		},
		expectedSubstring: 'components/ui/** cannot import features/**'
	},
	{
		name: 'rejects features/schedule importing features/session',
		files: {
			'package.json': '{}',
			'src/lib/features/schedule/index.ts': 'export const x = 1;',
			'src/lib/features/session/index.ts': 'export const y = 2;',
			'src/lib/features/schedule/bad.ts': 'import { y } from "$lib/features/session";'
		},
		expectedSubstring: 'features/schedule/** cannot import other features or components/ui/**'
	},
	{
		name: 'rejects features/session importing components/ui',
		files: {
			'package.json': '{}',
			'src/lib/features/session/index.ts': 'export const y = 2;',
			'src/lib/features/session/bad.ts': 'import { Button } from "$lib/components/ui/button";'
		},
		expectedSubstring: 'features/session/** may import only features/schedule/**'
	},
	{
		name: 'rejects sibling UI feature cross-import',
		files: {
			'package.json': '{}',
			'src/lib/features/level-filter/index.ts': 'export const x = 1;',
			'src/lib/features/subject-picker/index.ts': 'export const y = 2;',
			'src/lib/features/subject-picker/Bad.svelte':
				'<script lang="ts">import { x } from "../level-filter";</script>'
		},
		expectedSubstring: 'UI feature "subject-picker" cannot import sibling UI feature "level-filter"'
	},
	{
		name: 'rejects cross-feature deep import bypassing index.ts facade',
		files: {
			'package.json': '{}',
			'src/lib/features/schedule/index.ts': 'export const x = 1;',
			'src/lib/features/schedule/snapshot-date.ts': 'export const d = "2026-09-01";',
			'src/lib/features/session/index.ts': 'export const y = 2;',
			'src/lib/features/session/bad.ts': 'import { d } from "$lib/features/schedule/snapshot-date";'
		},
		expectedSubstring:
			'Facade violation in src/lib/features/session/bad.ts: external imports of feature "schedule" must use "$lib/features/schedule"'
	},
	{
		name: 'rejects route deep import bypassing index.ts facade',
		files: {
			'package.json': '{}',
			'src/lib/features/settings/index.ts': 'export const s = 1;',
			'src/lib/features/settings/theme.ts': 'export const t = "dark";',
			'src/routes/+page.svelte':
				'<script lang="ts">import { t } from "$lib/features/settings/theme";</script>'
		},
		expectedSubstring:
			'Facade violation in src/routes/+page.svelte: external imports of feature "settings" must use "$lib/features/settings"'
	},
	{
		name: 'rejects side-effect deep import followed by valid import',
		files: {
			'package.json': '{}',
			'src/lib/features/heatmap/index.ts': 'export const h = 1;',
			'src/lib/features/heatmap/heatmap.ts': 'export const internal = 1;',
			'src/lib/features/schedule/index.ts': 'export const ok = 1;',
			'src/routes/+page.svelte':
				"<script lang=\"ts\">\nimport '$lib/features/heatmap/heatmap';\nimport { ok } from '$lib/features/schedule';\n</script>"
		},
		expectedSubstring:
			'Facade violation in src/routes/+page.svelte: external imports of feature "heatmap" must use "$lib/features/heatmap"'
	},
	{
		name: 'rejects schedule facade importing node schedule-file',
		files: {
			'package.json': '{}',
			'src/lib/features/schedule/schedule-file.ts': 'export const f = 1;',
			'src/lib/features/schedule/index.ts': 'export { f } from "./schedule-file";'
		},
		expectedSubstring:
			'Browser boundary violation in src/lib/features/schedule/index.ts: schedule facade must not import "./schedule-file"'
	}
];

function writeFixtureTree(
	baseDir: string,
	files: Readonly<Record<string, string>>
): Effect.Effect<void, StructureError> {
	return Effect.tryPromise({
		try: async () => {
			for (const [relPath, content] of Object.entries(files)) {
				const absPath = join(baseDir, relPath);
				await mkdir(dirname(absPath), { recursive: true });
				await writeFile(absPath, content, 'utf8');
			}
		},
		catch: (cause) =>
			new StructureError({
				message: `Failed writing self-test fixture: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});
}

function assertSelfTestResult(
	testCase: SelfTestCase,
	violations: readonly string[]
): Effect.Effect<void, StructureError> {
	if (testCase.expectedSubstring === null) {
		if (violations.length > 0) {
			return Effect.fail(
				new StructureError({
					message: `Self-test "${testCase.name}" unexpectedly failed: ${violations.join('; ')}`
				})
			);
		}
		console.log(`PASS self-test: ${testCase.name}`);
		return Effect.void;
	}

	const matched = violations.some((entry) => entry.includes(testCase.expectedSubstring!));
	if (!matched) {
		return Effect.fail(
			new StructureError({
				message: `Self-test "${testCase.name}" did not match "${testCase.expectedSubstring}". Got: ${violations.join('; ') || '(none)'}`
			})
		);
	}
	console.log(`PASS self-test: ${testCase.name}`);
	return Effect.void;
}

function runSelfTest(): Effect.Effect<void, StructureError> {
	return Effect.gen(function* () {
		const tempRoot = yield* Effect.tryPromise({
			try: () => mkdtemp(join(tmpdir(), 'meettime-structure-test-')),
			catch: (cause) =>
				new StructureError({
					message: `Failed creating temp dir: ${cause instanceof Error ? cause.message : String(cause)}`
				})
		});

		const runCases = Effect.gen(function* () {
			for (let index = 0; index < SELF_TEST_CASES.length; index += 1) {
				const testCase = SELF_TEST_CASES[index];
				const caseDir = join(tempRoot, `case-${index}`);
				yield* writeFixtureTree(caseDir, testCase.files);
				const violations = yield* verifyRoot(caseDir);
				yield* assertSelfTestResult(testCase, violations);
			}
		});

		const cleanup = Effect.tryPromise({
			try: () => rm(tempRoot, { recursive: true, force: true }),
			catch: () => new StructureError({ message: 'Failed cleaning up temp dir' })
		}).pipe(Effect.ignore);

		yield* runCases.pipe(Effect.ensuring(cleanup));
		console.log(`Structure self-test passed (${SELF_TEST_CASES.length} cases).`);
	});
}

const isSelfTest = process.argv.includes('--self-test');

const program = isSelfTest
	? runSelfTest()
	: Effect.gen(function* () {
			const violations = yield* verifyRoot(REPO_ROOT);
			if (violations.length > 0) {
				for (const violation of violations) {
					console.error(`- ${violation}`);
				}
				return yield* Effect.fail(
					new StructureError({ message: `Found ${violations.length} structure violation(s).` })
				);
			}
			console.log('Structure verification passed (0 violations).');
		});

const exit = await Effect.runPromiseExit(program);
if (Exit.isFailure(exit)) {
	console.error(String(exit.cause));
	process.exitCode = 1;
}
