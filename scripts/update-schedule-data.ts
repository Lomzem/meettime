import { join } from 'node:path';
import { Data, Effect, Exit, Schema } from 'effect';
import { aggregateSchedule, type SourceClass } from '../src/domain/schedule';
import { replaceScheduleFile } from '../src/effects/schedule-file';

const MAIN_URL =
	'https://cmsweb.csuchico.edu/psp/CCHIPRD/EMPLOYEE/SA/s/WEBLIB_HCX_CM.H_CLASS_SEARCH.FieldFormula.IScript_Main';
const PAGE_URL =
	'https://cmsweb.csuchico.edu/psc/CCHIPRD/EMPLOYEE/SA/s/WEBLIB_HCX_CM.H_CLASS_SEARCH.FieldFormula.IScript_ClassSearch';
const OUTPUT_PATH = join(import.meta.dirname, '..', 'public', 'schedule.json');

const MeetingSchema = Schema.Struct({
	days: Schema.String,
	start_time: Schema.String,
	end_time: Schema.String,
	start_dt: Schema.String,
	end_dt: Schema.String
});
const ClassSchema = Schema.Struct({
	class_nbr: Schema.Int,
	subject: Schema.String,
	subject_descr: Schema.String,
	catalog_nbr: Schema.String,
	instruction_mode: Schema.String,
	enrollment_total: Schema.Int,
	meetings: Schema.Array(MeetingSchema)
});
const PageSchema = Schema.Struct({
	pageCount: Schema.Int,
	classes: Schema.Array(ClassSchema)
});
const TermConfigSchema = Schema.Struct({
	institution: Schema.Literal('CHICO'),
	term: Schema.String,
	term_descr: Schema.String
});

class UpdateError extends Data.TaggedError('UpdateError')<{
	readonly message: string;
	readonly cause?: unknown;
}> {}

function toUpdateError(stage: string, cause: unknown): UpdateError {
	return new UpdateError({
		message: `${stage}: ${cause instanceof Error ? cause.message : String(cause)}`,
		cause
	});
}

interface CookieSession {
	readonly fetch: (input: string | URL) => Effect.Effect<Response, UpdateError>;
}

function createCookieSession(): CookieSession {
	const cookies = new Map<string, string>();

	function storeCookies(headers: Headers): void {
		for (const cookie of headers.getSetCookie()) {
			const pair = cookie.split(';', 1)[0];
			const separator = pair.indexOf('=');
			if (separator > 0) {
				cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
			}
		}
	}

	function cookieHeader(): Record<string, string> | undefined {
		if (cookies.size === 0) return undefined;
		return {
			cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join('; ')
		};
	}

	return {
		fetch(input: string | URL): Effect.Effect<Response, UpdateError> {
			return Effect.gen(function* () {
				let url = new URL(input);
				for (let redirects = 0; redirects <= 10; redirects += 1) {
					const targetUrl = url;
					const response = yield* Effect.tryPromise({
						try: () =>
							fetch(targetUrl, {
								redirect: 'manual',
								headers: cookieHeader(),
								signal: AbortSignal.timeout(30_000)
							}),
						catch: (cause) => toUpdateError(`fetch ${targetUrl}`, cause)
					});
					storeCookies(response.headers);
					if (response.status < 300 || response.status >= 400) return response;

					const location = response.headers.get('location');
					if (!location) {
						return yield* Effect.fail(
							new UpdateError({ message: `Redirect from ${targetUrl} did not include a location` })
						);
					}
					url = new URL(location, targetUrl);
				}
				return yield* Effect.fail(
					new UpdateError({ message: `Too many redirects while requesting ${input}` })
				);
			});
		}
	};
}

function decodeHtmlAttribute(value: string): string {
	return value.replaceAll('&amp;', '&').replaceAll('&#38;', '&').replaceAll('&quot;', '"');
}

function expectText(response: Response, stage: string): Effect.Effect<string, UpdateError> {
	if (!response.ok) {
		return Effect.fail(new UpdateError({ message: `${stage}: HTTP ${response.status}` }));
	}
	const contentType = response.headers.get('content-type') ?? '';
	if (!contentType.toLowerCase().includes('text/html')) {
		return Effect.fail(
			new UpdateError({ message: `${stage}: expected HTML, received ${contentType}` })
		);
	}
	return Effect.tryPromise({
		try: () => response.text(),
		catch: (cause) => toUpdateError(`${stage} text`, cause)
	});
}

function expectJson(response: Response, stage: string): Effect.Effect<unknown, UpdateError> {
	if (!response.ok) {
		return Effect.fail(new UpdateError({ message: `${stage}: HTTP ${response.status}` }));
	}
	const contentType = response.headers.get('content-type') ?? '';
	if (!contentType.toLowerCase().includes('application/json')) {
		return Effect.fail(
			new UpdateError({ message: `${stage}: expected JSON, received ${contentType}` })
		);
	}
	return Effect.tryPromise({
		try: () => response.json() as Promise<unknown>,
		catch: (cause) => toUpdateError(`${stage}: invalid JSON`, cause)
	});
}

function decodeTermConfig(html: string): Effect.Effect<typeof TermConfigSchema.Type, UpdateError> {
	const match = /atob\(`([A-Za-z0-9+/=]+)`\)/.exec(html);
	if (!match) {
		return Effect.fail(
			new UpdateError({ message: 'term discovery: embedded configuration was not found' })
		);
	}
	return Effect.gen(function* () {
		const raw = yield* Effect.try({
			try: () => JSON.parse(Buffer.from(match[1], 'base64').toString('utf8')) as unknown,
			catch: (cause) => toUpdateError('term discovery: embedded configuration is invalid', cause)
		});
		return yield* Schema.decodeUnknownEffect(TermConfigSchema)(raw).pipe(
			Effect.mapError((cause) =>
				toUpdateError('term discovery: embedded configuration is invalid', cause)
			)
		);
	});
}

function discoverTerm(
	session: CookieSession,
	override?: string
): Effect.Effect<{ readonly code: string; readonly label: string }, UpdateError> {
	return Effect.gen(function* () {
		const shellResponse = yield* session.fetch(MAIN_URL);
		const shellHtml = yield* expectText(shellResponse, 'term discovery shell');
		const iframeMatch = /<iframe[^>]+src="([^"]+)"/i.exec(shellHtml);
		if (!iframeMatch) {
			return yield* Effect.fail(
				new UpdateError({ message: 'term discovery: class-search frame was not found' })
			);
		}

		const iframeUrl = new URL(decodeHtmlAttribute(iframeMatch[1]), MAIN_URL);
		if (override) iframeUrl.searchParams.set('term', override);

		const frameResponse = yield* session.fetch(iframeUrl);
		const frameHtml = yield* expectText(frameResponse, 'term discovery frame');
		const config = yield* decodeTermConfig(frameHtml);

		if (override && config.term !== override) {
			return yield* Effect.fail(
				new UpdateError({ message: `term discovery: override ${override} was not accepted` })
			);
		}
		if (!/^\d{4}$/.test(config.term) || !config.term_descr.trim()) {
			return yield* Effect.fail(
				new UpdateError({
					message: `term discovery: invalid term metadata (${config.term}/${config.term_descr})`
				})
			);
		}
		return { code: config.term, label: config.term_descr.trim() };
	});
}

function fetchPage(
	session: CookieSession,
	term: string,
	page: number
): Effect.Effect<typeof PageSchema.Type, UpdateError> {
	return Effect.gen(function* () {
		const url = new URL(PAGE_URL);
		url.search = new URLSearchParams({
			institution: 'CHICO',
			term,
			enrl_stat: '',
			crse_attr: '',
			crse_attr_value: '',
			page: String(page)
		}).toString();

		const response = yield* session.fetch(url);
		const input = yield* expectJson(response, `page ${page}`);
		return yield* Schema.decodeUnknownEffect(PageSchema)(input).pipe(
			Effect.mapError((cause) => toUpdateError(`page ${page}: response schema changed`, cause))
		);
	});
}

function losAngelesDate(now: Date): string {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone: 'America/Los_Angeles',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).formatToParts(now);
	const part = (type: Intl.DateTimeFormatPartTypes) =>
		parts.find((value) => value.type === type)?.value;
	return `${part('year')}-${part('month')}-${part('day')}`;
}

function resolveTermOverride(): string | undefined {
	const scheduleTerm = process.env.SCHEDULE_TERM?.trim();
	if (scheduleTerm) return scheduleTerm;
	const terminalTerm = process.env.TERM?.trim();
	return /^\d{4}$/.test(terminalTerm ?? '') ? terminalTerm : undefined;
}

const program = Effect.gen(function* () {
	const startedAt = Date.now();
	const session = createCookieSession();
	const term = yield* discoverTerm(session, resolveTermOverride());
	console.log(`Term: ${term.label} (${term.code})`);

	const firstPage = yield* fetchPage(session, term.code, 1);
	if (firstPage.pageCount < 1) {
		return yield* Effect.fail(new UpdateError({ message: 'page 1: invalid pageCount' }));
	}
	if (firstPage.pageCount > 1 && firstPage.classes.length === 0) {
		return yield* Effect.fail(
			new UpdateError({ message: `page 1 of ${firstPage.pageCount}: returned empty page` })
		);
	}

	const classes: SourceClass[] = [...firstPage.classes];
	console.log(`Fetched page 1 of ${firstPage.pageCount} (${firstPage.classes.length} classes)`);

	for (let page = 2; page <= firstPage.pageCount; page += 1) {
		const response = yield* fetchPage(session, term.code, page);
		if (response.pageCount !== 0 && response.pageCount !== firstPage.pageCount) {
			return yield* Effect.fail(
				new UpdateError({ message: `page ${page}: conflicting pageCount ${response.pageCount}` })
			);
		}
		if (page < firstPage.pageCount && response.classes.length === 0) {
			return yield* Effect.fail(
				new UpdateError({
					message: `page ${page} of ${firstPage.pageCount}: returned empty page before last page`
				})
			);
		}
		classes.push(...response.classes);
		console.log(
			`Fetched page ${page} of ${firstPage.pageCount} (${response.classes.length} classes)`
		);
	}

	if (classes.length === 0) {
		return yield* Effect.fail(new UpdateError({ message: 'No classes returned' }));
	}

	const now = new Date();
	const today = losAngelesDate(now);
	const dataset = yield* aggregateSchedule(classes, {
		generatedAt: now.toISOString(),
		asOfDate: today,
		term
	});

	if (dataset.asOfDate !== today) {
		console.log(`Snapshot date fallback: requested ${today}, selected ${dataset.asOfDate}`);
	}

	yield* replaceScheduleFile(OUTPUT_PATH, dataset);
	const elapsedSeconds = ((Date.now() - startedAt) / 1000).toFixed(2);
	console.log(
		`Published ${dataset.subjects.length} subjects (asOfDate ${dataset.asOfDate}) to ${OUTPUT_PATH} in ${elapsedSeconds}s`
	);
});

const exit = await Effect.runPromiseExit(program);
if (Exit.isFailure(exit)) {
	console.error(`Schedule update failed: ${String(exit.cause)}`);
	process.exitCode = 1;
}
