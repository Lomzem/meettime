import { readdir, readFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { Data, Effect, Exit } from 'effect';

const BUDGET_KB = 160;
const BUDGET_BYTES = BUDGET_KB * 1024;
const REPO_ROOT = resolve(import.meta.dirname, '..');
const BUILD_DIR = join(REPO_ROOT, 'build');
const IMMUTABLE_DIR = join(BUILD_DIR, '_app', 'immutable');
const MANIFEST_PATH = join(REPO_ROOT, '.svelte-kit', 'output', 'client', '.vite', 'manifest.json');

class BudgetError extends Data.TaggedError('BudgetError')<{
	readonly message: string;
}> {}

interface ManifestEntry {
	readonly file: string;
	readonly imports?: readonly string[];
}

interface AssetMeasurement {
	readonly file: string;
	readonly rawBytes: number;
	readonly gzipBytes: number;
	readonly initial: boolean;
}

function extractHtmlImmutableJs(html: string): readonly string[] {
	const files = new Set<string>();
	const pattern = /_app\/immutable\/([^"'?#\s)]+\.js)/g;
	for (const match of html.matchAll(pattern)) {
		files.add(`_app/immutable/${match[1]}`);
	}
	return [...files].sort();
}

function enqueueStaticImports(
	imports: readonly string[],
	manifest: Readonly<Record<string, ManifestEntry>>,
	initial: Set<string>,
	queue: string[]
): void {
	for (const importKey of imports) {
		const imported = manifest[importKey];
		if (!imported || !imported.file.endsWith('.js') || initial.has(imported.file)) continue;
		initial.add(imported.file);
		queue.push(imported.file);
	}
}

function expandInitialGraph(
	seedFiles: readonly string[],
	manifest: Readonly<Record<string, ManifestEntry>>
): ReadonlySet<string> {
	const byFile = new Map<string, ManifestEntry>();
	for (const entry of Object.values(manifest)) {
		byFile.set(entry.file, entry);
	}

	const initial = new Set<string>(seedFiles);
	const queue: string[] = [...seedFiles];
	while (queue.length > 0) {
		const current = queue.pop()!;
		const entry = byFile.get(current);
		if (entry?.imports) {
			enqueueStaticImports(entry.imports, manifest, initial, queue);
		}
	}
	return initial;
}

async function collectJsFiles(dir: string, files: string[]): Promise<void> {
	const entries = await readdir(dir, { withFileTypes: true });
	for (const entry of entries) {
		const fullPath = join(dir, entry.name);
		if (entry.isDirectory()) {
			await collectJsFiles(fullPath, files);
		} else if (entry.name.endsWith('.js')) {
			files.push(relative(BUILD_DIR, fullPath).replaceAll('\\', '/'));
		}
	}
}

function listImmutableJsFiles(): Effect.Effect<readonly string[], BudgetError> {
	return Effect.tryPromise({
		try: async () => {
			const files: string[] = [];
			await collectJsFiles(IMMUTABLE_DIR, files);
			return files.sort();
		},
		catch: (cause) =>
			new BudgetError({
				message: `Failed listing build/_app/immutable: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});
}

function formatKb(bytes: number): string {
	return `${(bytes / 1024).toFixed(2)} kB`;
}

function measureJsAssets(
	allFiles: readonly string[],
	initialFiles: ReadonlySet<string>
): Effect.Effect<readonly AssetMeasurement[], BudgetError> {
	return Effect.tryPromise({
		try: async () => {
			const measurements: AssetMeasurement[] = [];
			for (const file of allFiles) {
				const buffer = await readFile(join(BUILD_DIR, file));
				const gzipBytes = gzipSync(buffer, { level: 9 }).byteLength;
				measurements.push({
					file,
					rawBytes: buffer.byteLength,
					gzipBytes,
					initial: initialFiles.has(file)
				});
			}
			return measurements;
		},
		catch: (cause) =>
			new BudgetError({
				message: `Failed measuring JS assets: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});
}

const program = Effect.gen(function* () {
	const html = yield* Effect.tryPromise({
		try: () => readFile(join(BUILD_DIR, 'index.html'), 'utf8'),
		catch: (cause) =>
			new BudgetError({
				message: `Failed reading build/index.html: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});

	const manifestRaw = yield* Effect.tryPromise({
		try: () => readFile(MANIFEST_PATH, 'utf8'),
		catch: (cause) =>
			new BudgetError({
				message: `Failed reading Vite client manifest: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});

	const manifest = yield* Effect.try({
		try: () => JSON.parse(manifestRaw) as Record<string, ManifestEntry>,
		catch: (cause) =>
			new BudgetError({
				message: `Failed parsing Vite client manifest: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});

	const htmlSeeds = extractHtmlImmutableJs(html);
	if (htmlSeeds.length === 0) {
		return yield* Effect.fail(
			new BudgetError({
				message: 'No _app/immutable/*.js preloads or entries found in build/index.html'
			})
		);
	}

	const initialFiles = expandInitialGraph(htmlSeeds, manifest);
	const allJsFiles = yield* listImmutableJsFiles();
	const measurements = yield* measureJsAssets(allJsFiles, initialFiles);

	for (const asset of measurements) {
		const tag = asset.initial ? 'initial' : 'lazy';
		console.log(
			`[${tag}] ${asset.file}: ${formatKb(asset.rawBytes)} raw / ${formatKb(asset.gzipBytes)} gzip`
		);
	}

	const initialGzipBytes = measurements
		.filter((asset) => asset.initial)
		.reduce((sum, asset) => sum + asset.gzipBytes, 0);

	console.log(`Initial JS gzip total: ${formatKb(initialGzipBytes)} (budget: ${BUDGET_KB}.00 kB)`);

	if (initialGzipBytes > BUDGET_BYTES) {
		return yield* Effect.fail(
			new BudgetError({
				message: `Initial JS gzip ${formatKb(initialGzipBytes)} exceeds ${BUDGET_KB} kB budget`
			})
		);
	}
});

const exit = await Effect.runPromiseExit(program);
if (Exit.isFailure(exit)) {
	console.error(`Bundle budget check failed: ${String(exit.cause)}`);
	process.exitCode = 1;
}
