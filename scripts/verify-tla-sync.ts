import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Cause, Data, Effect, Exit } from 'effect';

const REPO_ROOT = resolve(import.meta.dirname, '..');
const SKILL_REL_PATH = '.agents/skills/verify-meettime/SKILL.md';
const SPEC_FILES = ['specs/MeettimeClient.tla', 'specs/MeettimeClient.cfg'] as const;

class TlaSyncError extends Data.TaggedError('TlaSyncError')<{
	readonly message: string;
}> {}

interface ParsedSkillManifest {
	readonly expectedDigest: string;
	readonly coveredFiles: readonly string[];
}

function sha256Hex(buffer: Uint8Array): string {
	return createHash('sha256').update(buffer).digest('hex');
}

function parseCoveredFiles(markdown: string): readonly string[] {
	const lines = markdown.split(/\r?\n/);
	const files: string[] = [];
	let inSection = false;

	for (const line of lines) {
		if (!inSection) {
			inSection = line.includes('Files and functions modeled 1-to-1:');
			continue;
		}
		if (line.startsWith('## ') || line.startsWith('- ')) {
			break;
		}
		const match = /^\s+-\s+`([^`]+)`:/.exec(line);
		if (match) {
			files.push(match[1]);
		}
	}
	return files;
}

function collectHashedFiles(coveredFiles: readonly string[]): readonly string[] {
	return [...new Set([...coveredFiles, ...SPEC_FILES])].sort((a, b) => a.localeCompare(b));
}

function parseSkillManifest(markdown: string): Effect.Effect<ParsedSkillManifest, TlaSyncError> {
	const digestMatch = /\*\*Covered files SHA-256:\*\*\s+`([0-9a-f]{64})`/.exec(markdown);
	if (!digestMatch) {
		return Effect.fail(
			new TlaSyncError({
				message: `Missing "Covered files SHA-256" 64-char hex digest in ${SKILL_REL_PATH}`
			})
		);
	}

	const coveredFiles = parseCoveredFiles(markdown);
	if (coveredFiles.length === 0) {
		return Effect.fail(
			new TlaSyncError({
				message: `No covered files parsed under "Files and functions modeled 1-to-1:" in ${SKILL_REL_PATH}`
			})
		);
	}

	if (new Set(coveredFiles).size !== coveredFiles.length) {
		return Effect.fail(
			new TlaSyncError({
				message: `Duplicate covered file entries found in ${SKILL_REL_PATH}`
			})
		);
	}

	return Effect.succeed({
		expectedDigest: digestMatch[1],
		coveredFiles: collectHashedFiles(coveredFiles)
	});
}

function computeCombinedDigest(
	rootDir: string,
	coveredFiles: readonly string[]
): Effect.Effect<string, TlaSyncError> {
	return Effect.gen(function* () {
		const hasher = createHash('sha256');
		for (const relPath of coveredFiles) {
			const absPath = join(rootDir, relPath);
			const content = yield* Effect.tryPromise({
				try: () => readFile(absPath),
				catch: () =>
					new TlaSyncError({
						message: `Covered file missing or unreadable: ${relPath}`
					})
			});
			hasher.update(`${relPath}:${sha256Hex(content)}\n`);
		}
		return hasher.digest('hex');
	});
}

function verifySyncForRoot(
	rootDir: string
): Effect.Effect<
	{ readonly digest: string; readonly coveredFiles: readonly string[] },
	TlaSyncError
> {
	return Effect.gen(function* () {
		const skillPath = join(rootDir, SKILL_REL_PATH);
		const markdown = yield* Effect.tryPromise({
			try: () => readFile(skillPath, 'utf8'),
			catch: (cause) =>
				new TlaSyncError({
					message: `Failed reading ${SKILL_REL_PATH}: ${cause instanceof Error ? cause.message : String(cause)}`
				})
		});

		const manifest = yield* parseSkillManifest(markdown);
		const actualDigest = yield* computeCombinedDigest(rootDir, manifest.coveredFiles);

		if (actualDigest !== manifest.expectedDigest) {
			return yield* Effect.fail(
				new TlaSyncError({
					message: [
						`TLA+ covered files digest mismatch in ${SKILL_REL_PATH}.`,
						`  Expected: ${manifest.expectedDigest}`,
						`  Actual:   ${actualDigest}`,
						'Re-verify specs/MeettimeClient.tla with `bun run verify:tla` and update Covered files SHA-256.'
					].join('\n')
				})
			);
		}

		return { digest: actualDigest, coveredFiles: manifest.coveredFiles };
	});
}

function writeFixtureFiles(
	baseDir: string,
	files: Readonly<Record<string, string>>
): Effect.Effect<void, TlaSyncError> {
	return Effect.tryPromise({
		try: async () => {
			for (const [relPath, content] of Object.entries(files)) {
				const absPath = join(baseDir, relPath);
				await mkdir(dirname(absPath), { recursive: true });
				await writeFile(absPath, content, 'utf8');
			}
		},
		catch: (cause) =>
			new TlaSyncError({
				message: `Failed writing self-test fixture: ${cause instanceof Error ? cause.message : String(cause)}`
			})
	});
}

function buildMiniSkill(digest: string): string {
	return [
		'## Coverage Map & Sync Baseline',
		'',
		`- **Covered files SHA-256:** \`${digest}\``,
		'- **Files and functions modeled 1-to-1:**',
		'  - `src/a.ts`: transition A.',
		'  - `src/b.ts`: transition B.',
		''
	].join('\n');
}

function runSelfTest(): Effect.Effect<void, TlaSyncError> {
	return Effect.gen(function* () {
		const tempRoot = yield* Effect.tryPromise({
			try: () => mkdtemp(join(tmpdir(), 'meettime-tla-sync-test-')),
			catch: (cause) =>
				new TlaSyncError({
					message: `Failed creating temp dir: ${cause instanceof Error ? cause.message : String(cause)}`
				})
		});

		const runCases = Effect.gen(function* () {
			const matchDir = join(tempRoot, 'match');
			yield* writeFixtureFiles(matchDir, {
				'src/a.ts': 'export const a = 1;\n',
				'src/b.ts': 'export const b = 2;\n',
				'specs/MeettimeClient.tla': '---- MODULE MeettimeClient ----\n====\n',
				'specs/MeettimeClient.cfg': 'SPECIFICATION Spec\n'
			});
			const validDigest = yield* computeCombinedDigest(
				matchDir,
				collectHashedFiles(['src/a.ts', 'src/b.ts'])
			);
			yield* writeFixtureFiles(matchDir, {
				[SKILL_REL_PATH]: buildMiniSkill(validDigest)
			});

			yield* verifySyncForRoot(matchDir);
			console.log('PASS self-test: matching covered and spec files pass');

			yield* writeFixtureFiles(matchDir, {
				'src/a.ts': 'export const a = 999;\n'
			});
			const modifiedExit = yield* Effect.exit(verifySyncForRoot(matchDir));
			const modifiedError = Exit.isFailure(modifiedExit)
				? Cause.findErrorOption(modifiedExit.cause)
				: { _tag: 'None' as const };
			if (
				modifiedError._tag !== 'Some' ||
				!modifiedError.value.message.includes('digest mismatch')
			) {
				return yield* Effect.fail(
					new TlaSyncError({
						message: 'Self-test failed: modified covered file did not trigger digest mismatch'
					})
				);
			}
			console.log('PASS self-test: modified covered file fails with digest mismatch');

			yield* writeFixtureFiles(matchDir, {
				'src/a.ts': 'export const a = 1;\n',
				'specs/MeettimeClient.tla': '---- MODULE MeettimeClient ----\n\\* changed\n====\n'
			});
			const modifiedSpecExit = yield* Effect.exit(verifySyncForRoot(matchDir));
			const modifiedSpecError = Exit.isFailure(modifiedSpecExit)
				? Cause.findErrorOption(modifiedSpecExit.cause)
				: { _tag: 'None' as const };
			if (
				modifiedSpecError._tag !== 'Some' ||
				!modifiedSpecError.value.message.includes('digest mismatch')
			) {
				return yield* Effect.fail(
					new TlaSyncError({
						message: 'Self-test failed: modified TLA+ spec did not trigger digest mismatch'
					})
				);
			}
			console.log('PASS self-test: modified TLA+ spec fails with digest mismatch');

			const missingDir = join(tempRoot, 'missing');
			yield* writeFixtureFiles(missingDir, {
				'src/a.ts': 'export const a = 1;\n',
				'specs/MeettimeClient.tla': '---- MODULE MeettimeClient ----\n====\n',
				'specs/MeettimeClient.cfg': 'SPECIFICATION Spec\n',
				[SKILL_REL_PATH]: buildMiniSkill(validDigest)
			});
			const missingExit = yield* Effect.exit(verifySyncForRoot(missingDir));
			const missingError = Exit.isFailure(missingExit)
				? Cause.findErrorOption(missingExit.cause)
				: { _tag: 'None' as const };
			if (
				missingError._tag !== 'Some' ||
				!missingError.value.message.includes('Covered file missing')
			) {
				return yield* Effect.fail(
					new TlaSyncError({
						message: 'Self-test failed: missing covered file did not fail cleanly'
					})
				);
			}
			console.log('PASS self-test: missing covered file fails cleanly');
		});

		const cleanup = Effect.tryPromise({
			try: () => rm(tempRoot, { recursive: true, force: true }),
			catch: () => new TlaSyncError({ message: 'Failed cleaning temp dir' })
		}).pipe(Effect.ignore);

		yield* runCases.pipe(Effect.ensuring(cleanup));
		console.log('TLA+ sync self-test passed (4 cases).');
	});
}

function runPrintHash(): Effect.Effect<void, TlaSyncError> {
	return Effect.gen(function* () {
		const skillPath = join(REPO_ROOT, SKILL_REL_PATH);
		const markdown = yield* Effect.tryPromise({
			try: () => readFile(skillPath, 'utf8'),
			catch: (cause) =>
				new TlaSyncError({
					message: `Failed reading ${SKILL_REL_PATH}: ${cause instanceof Error ? cause.message : String(cause)}`
				})
		});
		const coveredFiles = parseCoveredFiles(markdown);
		if (coveredFiles.length === 0) {
			return yield* Effect.fail(
				new TlaSyncError({ message: `No covered files found in ${SKILL_REL_PATH}` })
			);
		}
		const digest = yield* computeCombinedDigest(REPO_ROOT, collectHashedFiles(coveredFiles));
		console.log(digest);
	});
}

const isSelfTest = process.argv.includes('--self-test');
const isPrintHash = process.argv.includes('--print-hash');

const program = isSelfTest
	? runSelfTest()
	: isPrintHash
		? runPrintHash()
		: Effect.gen(function* () {
				const result = yield* verifySyncForRoot(REPO_ROOT);
				console.log(
					`TLA+ sync verified (${result.coveredFiles.length} covered files, sha256:${result.digest.slice(0, 12)}).`
				);
			});

const exit = await Effect.runPromiseExit(program);
if (Exit.isFailure(exit)) {
	console.error(String(exit.cause));
	process.exitCode = 1;
}
