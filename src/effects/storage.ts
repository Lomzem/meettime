import { Data, Effect, Schema } from 'effect';
import type { TimeFormat } from '../domain/heatmap';

export const SELECTED_SUBJECTS_KEY = 'meettime-selected-subjects';
export const TIME_FORMAT_KEY = 'meettime-time-format';
export const ANIMATIONS_KEY = 'meettime-animations';
export const WEEKENDS_KEY = 'meettime-weekends';
export const THEME_KEY = 'mode-watcher-mode';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface Preferences {
	readonly timeFormat: TimeFormat;
	readonly animationsEnabled: boolean;
	readonly showWeekends: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = {
	timeFormat: '12h',
	animationsEnabled: true,
	showWeekends: false
};

export class StorageError extends Data.TaggedError('StorageError')<{
	readonly message: string;
	readonly cause?: unknown;
}> {}

export class ClipboardError extends Data.TaggedError('ClipboardError')<{
	readonly message: string;
	readonly cause?: unknown;
}> {}

const SelectedCodesSchema = Schema.Array(Schema.String);
const TimeFormatSchema = Schema.Literals(['12h', '24h']);
const ToggleSettingSchema = Schema.Literals(['on', 'off']);
const ThemeModeSchema = Schema.Literals(['system', 'light', 'dark']);

function toStorageError(operation: string, cause: unknown): StorageError {
	return new StorageError({
		message: `${operation}: ${cause instanceof Error ? cause.message : String(cause)}`,
		cause
	});
}

function getStorageItem(
	key: string,
	storage?: Storage
): Effect.Effect<string | null, StorageError> {
	return Effect.try({
		try: () => (storage ?? globalThis.localStorage).getItem(key),
		catch: (cause) => toStorageError(`read ${key}`, cause)
	});
}

function setStorageItem(
	key: string,
	value: string,
	storage?: Storage
): Effect.Effect<void, StorageError> {
	return Effect.try({
		try: () => {
			(storage ?? globalThis.localStorage).setItem(key, value);
		},
		catch: (cause) => toStorageError(`write ${key}`, cause)
	});
}

export function decodeSelectedCodesJson(raw: string | null): Effect.Effect<readonly string[]> {
	if (raw === null) return Effect.succeed([]);
	return Effect.gen(function* () {
		const parsed = yield* Effect.try({
			try: () => JSON.parse(raw) as unknown,
			catch: (cause) => toStorageError('parse selected subjects', cause)
		});
		const codes = yield* Schema.decodeUnknownEffect(SelectedCodesSchema)(parsed);
		return [...new Set(codes.filter((code) => code.length > 0))];
	}).pipe(Effect.catch(() => Effect.succeed([] as readonly string[])));
}

export function readStoredSelectedCodes(storage?: Storage): Effect.Effect<readonly string[]> {
	return getStorageItem(SELECTED_SUBJECTS_KEY, storage).pipe(
		Effect.flatMap(decodeSelectedCodesJson),
		Effect.catch(() => Effect.succeed([] as readonly string[]))
	);
}

export function writeStoredSelectedCodes(
	codes: readonly string[],
	storage?: Storage
): Effect.Effect<void, StorageError> {
	return setStorageItem(SELECTED_SUBJECTS_KEY, JSON.stringify(codes), storage);
}

export function readPreferences(storage?: Storage): Effect.Effect<Preferences> {
	return Effect.gen(function* () {
		const rawTimeFormat = yield* getStorageItem(TIME_FORMAT_KEY, storage).pipe(
			Effect.catch(() => Effect.succeed(null))
		);
		const rawAnimations = yield* getStorageItem(ANIMATIONS_KEY, storage).pipe(
			Effect.catch(() => Effect.succeed(null))
		);
		const rawWeekends = yield* getStorageItem(WEEKENDS_KEY, storage).pipe(
			Effect.catch(() => Effect.succeed(null))
		);

		const timeFormat = yield* Schema.decodeUnknownEffect(TimeFormatSchema)(rawTimeFormat).pipe(
			Effect.catch(() => Effect.succeed(DEFAULT_PREFERENCES.timeFormat))
		);
		const animations = yield* Schema.decodeUnknownEffect(ToggleSettingSchema)(rawAnimations).pipe(
			Effect.catch(() => Effect.succeed(DEFAULT_PREFERENCES.animationsEnabled ? 'on' : 'off'))
		);
		const weekends = yield* Schema.decodeUnknownEffect(ToggleSettingSchema)(rawWeekends).pipe(
			Effect.catch(() => Effect.succeed(DEFAULT_PREFERENCES.showWeekends ? 'on' : 'off'))
		);

		return {
			timeFormat,
			animationsEnabled: animations === 'on',
			showWeekends: weekends === 'on'
		};
	});
}

export function writePreferences(
	preferences: Preferences,
	storage?: Storage
): Effect.Effect<void, StorageError> {
	return Effect.gen(function* () {
		yield* setStorageItem(TIME_FORMAT_KEY, preferences.timeFormat, storage);
		yield* setStorageItem(ANIMATIONS_KEY, preferences.animationsEnabled ? 'on' : 'off', storage);
		yield* setStorageItem(WEEKENDS_KEY, preferences.showWeekends ? 'on' : 'off', storage);
	});
}

export function readThemeMode(storage?: Storage): Effect.Effect<ThemeMode> {
	return getStorageItem(THEME_KEY, storage).pipe(
		Effect.flatMap((raw) => Schema.decodeUnknownEffect(ThemeModeSchema)(raw)),
		Effect.catch(() => Effect.succeed('system' as ThemeMode))
	);
}

export function writeThemeMode(
	mode: ThemeMode,
	storage?: Storage
): Effect.Effect<void, StorageError> {
	return setStorageItem(THEME_KEY, mode, storage);
}

export function readUrlSelectedCodes(search: string): readonly string[] | null {
	const raw = new URLSearchParams(search).get('s');
	if (raw === null) return null;
	return [
		...new Set(
			raw
				.split(',')
				.map((code) => code.trim().toUpperCase())
				.filter((code) => code.length > 0)
		)
	];
}

export function buildShareUrl(href: string, codes: readonly string[]): string {
	const url = new URL(href);
	if (codes.length > 0) {
		url.searchParams.set('s', codes.join(','));
	} else {
		url.searchParams.delete('s');
	}
	return url.toString();
}

export function syncSelectionUrl(codes: readonly string[]): Effect.Effect<void, StorageError> {
	return Effect.try({
		try: () => {
			const url = new URL(buildShareUrl(window.location.href, codes));
			const relative = `${url.pathname}${url.search}${url.hash}`;
			window.history.replaceState(null, '', relative);
		},
		catch: (cause) => toStorageError('sync URL', cause)
	});
}

export function copyTextToClipboard(text: string): Effect.Effect<void, ClipboardError> {
	return Effect.tryPromise({
		try: () => navigator.clipboard.writeText(text),
		catch: (cause) =>
			new ClipboardError({
				message: cause instanceof Error ? cause.message : 'Clipboard write failed',
				cause
			})
	});
}
