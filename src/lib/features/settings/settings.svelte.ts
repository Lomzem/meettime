import { Effect } from 'effect';
import type { TimeFormat } from '$lib/features/session';
import {
	applyAnimationsToDocument,
	DEFAULT_PREFERENCES,
	readPreferences,
	writePreferences,
	type Preferences
} from './preferences';
import { applyThemeToDocument, readThemeMode, writeThemeMode, type ThemeMode } from './theme';

export interface SettingsController {
	readonly preferences: Preferences;
	readonly themeMode: ThemeMode;
	readonly showWeekends: boolean;
	readonly timeFormat: TimeFormat;
	readonly boot: () => () => void;
	readonly setPreferences: (next: Preferences) => void;
	readonly setThemeMode: (next: ThemeMode) => void;
}

export function createSettingsController(): SettingsController {
	let preferences = $state<Preferences>(DEFAULT_PREFERENCES);
	let themeMode = $state<ThemeMode>('system');

	function boot(): () => void {
		preferences = Effect.runSync(readPreferences());
		themeMode = Effect.runSync(readThemeMode());
		applyAnimationsToDocument(preferences.animationsEnabled);
		applyThemeToDocument(themeMode);

		const media = window.matchMedia('(prefers-color-scheme: dark)');
		function handleSystemThemeChange(): void {
			if (themeMode === 'system') {
				applyThemeToDocument('system');
			}
		}
		media.addEventListener('change', handleSystemThemeChange);

		return () => {
			media.removeEventListener('change', handleSystemThemeChange);
		};
	}

	function setPreferences(next: Preferences): void {
		preferences = next;
		applyAnimationsToDocument(next.animationsEnabled);
		Effect.runSync(writePreferences(next).pipe(Effect.ignore));
	}

	function setThemeMode(next: ThemeMode): void {
		themeMode = next;
		applyThemeToDocument(next);
		Effect.runSync(writeThemeMode(next).pipe(Effect.ignore));
	}

	return {
		get preferences() {
			return preferences;
		},
		get themeMode() {
			return themeMode;
		},
		get showWeekends() {
			return preferences.showWeekends;
		},
		get timeFormat() {
			return preferences.timeFormat;
		},
		boot,
		setPreferences,
		setThemeMode
	};
}
