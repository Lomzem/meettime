import { Effect, Schema } from 'effect';
import {
	getStorageItem,
	setStorageItem,
	type StorageError,
	type TimeFormat
} from '$lib/features/session';

export const TIME_FORMAT_KEY = 'meettime-time-format';
export const ANIMATIONS_KEY = 'meettime-animations';
export const WEEKENDS_KEY = 'meettime-weekends';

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

const TimeFormatSchema = Schema.Literals(['12h', '24h']);
const ToggleSettingSchema = Schema.Literals(['on', 'off']);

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

export function writeTimeFormat(
	timeFormat: TimeFormat,
	storage?: Storage
): Effect.Effect<void, StorageError> {
	return setStorageItem(TIME_FORMAT_KEY, timeFormat, storage);
}

export function writeAnimationsEnabled(
	animationsEnabled: boolean,
	storage?: Storage
): Effect.Effect<void, StorageError> {
	return setStorageItem(ANIMATIONS_KEY, animationsEnabled ? 'on' : 'off', storage);
}

export function writeShowWeekends(
	showWeekends: boolean,
	storage?: Storage
): Effect.Effect<void, StorageError> {
	return setStorageItem(WEEKENDS_KEY, showWeekends ? 'on' : 'off', storage);
}

export function applyAnimationsToDocument(animationsEnabled: boolean): void {
	document.documentElement.dataset.animations = animationsEnabled ? 'on' : 'off';
}
