import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { Data, Effect, Exit } from 'effect';

const BUDGET_KB = 170;
const BUDGET_BYTES = BUDGET_KB * 1024;
const DIST_DIR = resolve(import.meta.dirname, '..', 'dist');
const ASSETS_DIR = join(DIST_DIR, 'assets');

class BudgetError extends Data.TaggedError('BudgetError')<{
	readonly message: string;
}> {}

interface AssetMeasurement {
	readonly file: string;
	readonly rawBytes: number;
	readonly gzipBytes: number;
	readonly initial: boolean;
}

function extractInitialAssetFiles(html: string): ReadonlySet<string> {
	const files = new Set<string>();
	const pattern = /(?:src|href)="[^"]*\/assets\/([^"?#]+\.js)"/g;
	for (const match of html.matchAll(pattern)) {
		files.add(match[1]);
	}
	return files;
}

function formatKb(bytes: number): string {
	return `${(bytes / 1024).toFixed(2)} kB`;
}

function measureJsAssets(
	initialFiles: ReadonlySet<string>
): Effect.Effect<readonly AssetMeasurement[], BudgetError> {
	return Effect.tryPromise({
		try: async () => {
			const entries = await readdir(ASSETS_DIR);
			const jsFiles = entries.filter((entry) => entry.endsWith('.js')).sort();
			const measurements: AssetMeasurement[] = [];
			for (const file of jsFiles) {
				const buffer = await readFile(join(ASSETS_DIR, file));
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
				message: `Failed to inspect dist/assets: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});
}

const program = Effect.gen(function* () {
	const html = yield* Effect.tryPromise({
		try: () => readFile(join(DIST_DIR, 'index.html'), 'utf8'),
		catch: (cause) =>
			new BudgetError({
				message: `Failed to read dist/index.html: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});

	const initialFiles = extractInitialAssetFiles(html);
	if (initialFiles.size === 0) {
		return yield* Effect.fail(
			new BudgetError({ message: 'No initial JS entry bundle found in dist/index.html' })
		);
	}

	const measurements = yield* measureJsAssets(initialFiles);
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
