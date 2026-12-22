import { Effect, Schema } from 'effect';
import { getStorageItem, setStorageItem, type StorageError } from '$lib/features/session';

export const THEME_KEY = 'mode-watcher-mode';

export type ThemeMode = 'system' | 'light' | 'dark';

const ThemeModeSchema = Schema.Literals(['system', 'light', 'dark']);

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

export function applyThemeToDocument(mode: ThemeMode): void {
	const dark =
		mode === 'dark' ||
		(mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
	document.documentElement.classList.toggle('dark', dark);
	document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}
