import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShortcut } from '@ui-sdk/react/shortcuts';
import { Cause, Effect, Exit } from 'effect';
import { ChevronsUpDownIcon, SettingsIcon } from 'lucide-react';
import { ChunkErrorBoundary } from './components/ChunkErrorBoundary';
import { ScheduleHeatmap } from './components/ScheduleHeatmap';
import { SubjectPicker } from './components/SubjectPicker';
import { Button } from './components/ui/button';
import {
	clearLevels,
	clearSubjects,
	closeOverlay,
	createInitialState,
	loadFailed,
	loadSucceeded,
	openOverlay,
	otherTabStorageUpdated,
	retryLoad,
	toggleLevel,
	toggleSubject,
	triggerPickerShortcut,
	visibleSelectedCodes,
	type AppEffect,
	type AppState,
	type Overlay,
	type TransitionResult
} from './domain/app-state';
import {
	availableLevelsForSubjects,
	sumSelectedSubjects,
	type CourseLevel
} from './domain/schedule';
import { fetchSchedule } from './effects/dataset';
import {
	readPreferences,
	readStoredSelectedCodes,
	readStoredSelectedLevels,
	readThemeMode,
	SELECTED_LEVELS_KEY,
	SELECTED_SUBJECTS_KEY,
	writePreferences,
	writeStoredSelectedCodes,
	writeStoredSelectedLevels,
	writeThemeMode,
	type Preferences,
	type ThemeMode
} from './effects/storage';

const SettingsDialog = lazy(() => import('./components/SettingsDialog'));

const HEATMAP_REVEAL_MS = 180;

function applyThemeToDocument(mode: ThemeMode): void {
	const dark =
		mode === 'dark' ||
		(mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
	document.documentElement.classList.toggle('dark', dark);
	document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

function runSelectionEffects(effects: readonly AppEffect[]): void {
	for (const effect of effects) {
		if (effect._tag === 'PersistSelectedCodes') {
			Effect.runSync(writeStoredSelectedCodes(effect.codes).pipe(Effect.ignore));
		} else if (effect._tag === 'PersistSelectedLevels') {
			Effect.runSync(writeStoredSelectedLevels(effect.levels).pipe(Effect.ignore));
		}
	}
}

function createBootState(): AppState {
	const storedCodes = Effect.runSync(readStoredSelectedCodes());
	const storedLevels = Effect.runSync(readStoredSelectedLevels());
	return createInitialState({ storedCodes, storedLevels }).state;
}

export function App() {
	const [state, setState] = useState<AppState>(createBootState);
	const stateRef = useRef(state);
	const [preferences, setPreferences] = useState<Preferences>(() =>
		Effect.runSync(readPreferences())
	);
	const [themeMode, setThemeMode] = useState<ThemeMode>(() => Effect.runSync(readThemeMode()));
	const [settingsMounted, setSettingsMounted] = useState(false);
	const [settingsFailed, setSettingsFailed] = useState(false);
	const [revealHeatmap, setRevealHeatmap] = useState(false);

	const hasRevealedHeatmapRef = useRef(false);
	const restoreFocusAfterRetryRef = useRef(false);
	const pickerTriggerRef = useRef<HTMLButtonElement | null>(null);
	const searchInputRef = useRef<HTMLInputElement | null>(null);
	const settingsTriggerRef = useRef<HTMLButtonElement | null>(null);

	const dispatch = useCallback((transition: (current: AppState) => TransitionResult) => {
		const next = transition(stateRef.current);
		stateRef.current = next.state;
		setState(next.state);
		runSelectionEffects(next.effects);
		return next;
	}, []);

	const loadingRequestId = state.load._tag === 'Loading' ? state.load.requestId : null;

	useEffect(() => {
		if (loadingRequestId === null) return;
		const controller = new AbortController();
		void Effect.runPromiseExit(
			fetchSchedule(import.meta.env.BASE_URL, { signal: controller.signal })
		).then((exit) => {
			if (controller.signal.aborted) return;
			if (Exit.isSuccess(exit)) {
				dispatch((current) => loadSucceeded(current, loadingRequestId, exit.value));
				return;
			}
			const failure = Cause.findErrorOption(exit.cause);
			const message = failure._tag === 'Some' ? failure.value.message : 'Unknown error';
			dispatch((current) => loadFailed(current, loadingRequestId, message));
		});
		return () => controller.abort();
	}, [loadingRequestId, dispatch]);

	useEffect(() => {
		if (state.load._tag !== 'Ready' || !restoreFocusAfterRetryRef.current) return;
		restoreFocusAfterRetryRef.current = false;
		if (document.activeElement === document.body) {
			pickerTriggerRef.current?.focus();
		}
	}, [state.load._tag]);

	useEffect(() => {
		document.documentElement.dataset.animations = preferences.animationsEnabled ? 'on' : 'off';
	}, [preferences.animationsEnabled]);

	useEffect(() => {
		applyThemeToDocument(themeMode);
		if (themeMode !== 'system') return;
		const media = window.matchMedia('(prefers-color-scheme: dark)');
		const handleChange = () => applyThemeToDocument('system');
		media.addEventListener('change', handleChange);
		return () => media.removeEventListener('change', handleChange);
	}, [themeMode]);

	useEffect(() => {
		function handleStorage(event: StorageEvent) {
			if (
				event.key !== SELECTED_SUBJECTS_KEY &&
				event.key !== SELECTED_LEVELS_KEY &&
				event.key !== null
			) {
				return;
			}
			const codes = Effect.runSync(readStoredSelectedCodes());
			const levels = Effect.runSync(readStoredSelectedLevels());
			dispatch((current) => otherTabStorageUpdated(current, codes, levels));
		}
		window.addEventListener('storage', handleStorage);
		return () => window.removeEventListener('storage', handleStorage);
	}, [dispatch]);

	useEffect(() => {
		if (!revealHeatmap) return;
		const timer = window.setTimeout(() => setRevealHeatmap(false), HEATMAP_REVEAL_MS);
		return () => window.clearTimeout(timer);
	}, [revealHeatmap]);

	useShortcut(
		'mod+k',
		() => {
			dispatch((current) => triggerPickerShortcut(current));
		},
		{
			allowInInput: false,
			repeat: false,
			when: () => stateRef.current.load._tag === 'Ready' && stateRef.current.overlay === 'none'
		}
	);

	const dataset = state.load._tag === 'Ready' ? state.load.dataset : null;
	const visibleCodes = useMemo(
		() => visibleSelectedCodes({ load: state.load, selectedCodes: state.selectedCodes }),
		[state.load, state.selectedCodes]
	);
	const selectedSet = useMemo(() => new Set(visibleCodes), [visibleCodes]);
	const selectedLevelsSet = useMemo(() => new Set(state.selectedLevels), [state.selectedLevels]);
	const visibleDayCount = preferences.showWeekends ? 7 : 5;
	const availableLevels = useMemo(
		() => (dataset ? availableLevelsForSubjects(dataset, selectedSet) : []),
		[dataset, selectedSet]
	);
	const unfilteredTotals = useMemo(
		() => (dataset ? sumSelectedSubjects(dataset, selectedSet) : []),
		[dataset, selectedSet]
	);
	const totals = useMemo(() => {
		if (!dataset) return [];
		if (selectedLevelsSet.size === 0) return unfilteredTotals;
		return sumSelectedSubjects(dataset, selectedSet, selectedLevelsSet);
	}, [dataset, selectedSet, selectedLevelsSet, unfilteredTotals]);

	function handleOpenOverlay(overlay: Exclude<Overlay, 'none'>) {
		if (overlay === 'settings' && settingsFailed) return;
		if (overlay === 'settings') setSettingsMounted(true);
		dispatch((current) => openOverlay(current, overlay));
	}

	function handleSettingsChunkError() {
		setSettingsFailed(true);
		dispatch((current) =>
			current.overlay === 'settings' ? closeOverlay(current) : { state: current, effects: [] }
		);
	}

	function handleDismissSettingsError() {
		setSettingsMounted(false);
		setSettingsFailed(false);
		queueMicrotask(() => settingsTriggerRef.current?.focus());
	}

	function handleOverlayOpenChange(overlay: Exclude<Overlay, 'none'>, nextOpen: boolean) {
		if (nextOpen) {
			handleOpenOverlay(overlay);
			return;
		}
		dispatch((current) =>
			current.overlay === overlay ? closeOverlay(current) : { state: current, effects: [] }
		);
	}

	function handleToggleSubject(code: string) {
		const isAddingFirst =
			visibleCodes.length === 0 &&
			!stateRef.current.selectedCodes.includes(code) &&
			!hasRevealedHeatmapRef.current;
		if (isAddingFirst) {
			hasRevealedHeatmapRef.current = true;
			setRevealHeatmap(true);
		}
		dispatch((current) => toggleSubject(current, code));
	}

	function handleToggleLevel(level: CourseLevel) {
		dispatch((current) => toggleLevel(current, level));
	}

	function handleClearLevels() {
		dispatch((current) => clearLevels(current));
	}

	function handleClearAll() {
		dispatch((current) => clearSubjects(current));
	}

	function handlePreferencesChange(next: Preferences) {
		setPreferences(next);
		Effect.runSync(writePreferences(next).pipe(Effect.ignore));
	}

	function handleThemeModeChange(next: ThemeMode) {
		setThemeMode(next);
		applyThemeToDocument(next);
		Effect.runSync(writeThemeMode(next).pipe(Effect.ignore));
	}

	return (
		<main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-4 px-3 py-4 sm:px-6 sm:py-6">
			<header className="flex items-center justify-between gap-3 border-b pb-3">
				<h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
					Chico State <span className="text-primary">Meettime</span>
				</h1>
				<Button
					ref={settingsTriggerRef}
					variant="outline"
					size="icon"
					aria-label="Settings"
					title="Settings"
					className="size-10 sm:size-9"
					onClick={() => handleOpenOverlay('settings')}
				>
					<SettingsIcon aria-hidden="true" />
				</Button>
			</header>

			{settingsMounted && (
				<ChunkErrorBoundary
					onError={handleSettingsChunkError}
					onDismiss={handleDismissSettingsError}
				>
					<Suspense fallback={null}>
						<SettingsDialog
							open={state.overlay === 'settings'}
							onOpenChange={(nextOpen) => handleOverlayOpenChange('settings', nextOpen)}
							finalFocus={() => settingsTriggerRef.current}
							preferences={preferences}
							onPreferencesChange={handlePreferencesChange}
							themeMode={themeMode}
							onThemeModeChange={handleThemeModeChange}
						/>
					</Suspense>
				</ChunkErrorBoundary>
			)}

			{state.load._tag === 'Failed' && (
				<div
					role="alert"
					className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive dark:border-red-400/30 dark:bg-red-950/30 dark:text-red-400"
				>
					<span>Schedule unavailable</span>
					<Button
						variant="outline"
						size="sm"
						onClick={() => {
							restoreFocusAfterRetryRef.current = true;
							dispatch((current) => retryLoad(current));
						}}
					>
						Retry
					</Button>
				</div>
			)}

			{state.load._tag === 'Loading' && (
				<section className="flex flex-col gap-3 rounded-lg border bg-card p-3">
					<Button variant="outline" disabled className="w-full justify-between font-normal">
						<span>Loading…</span>
						<ChevronsUpDownIcon className="size-4 text-muted-foreground" aria-hidden="true" />
					</Button>
				</section>
			)}

			{dataset && (
				<>
					<SubjectPicker
						subjects={dataset.subjects}
						selectedCodes={visibleCodes}
						availableLevels={availableLevels}
						selectedLevels={state.selectedLevels}
						open={state.overlay === 'picker'}
						onOpenChange={(nextOpen) => handleOverlayOpenChange('picker', nextOpen)}
						onToggleSubject={handleToggleSubject}
						onToggleLevel={handleToggleLevel}
						onClearLevels={handleClearLevels}
						onClearAll={handleClearAll}
						triggerRef={pickerTriggerRef}
						inputRef={searchInputRef}
					/>

					{visibleCodes.length > 0 && (
						<ScheduleHeatmap
							dataset={dataset}
							totals={totals}
							unfilteredTotals={unfilteredTotals}
							visibleDayCount={visibleDayCount}
							timeFormat={preferences.timeFormat}
							reveal={revealHeatmap}
						/>
					)}
				</>
			)}

			{(state.load._tag !== 'Loading' || state.selectedCodes.length === 0) && (
				<footer className="mt-auto flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
					<span aria-hidden={!dataset}>{dataset?.term.label ?? '\u00A0'}</span>
					<a
						href="https://github.com/Lomzem/meettime"
						className="relative inline-block w-11 rounded-sm py-0.5 text-right leading-4 after:absolute after:inset-x-0 after:bottom-0 after:h-px after:origin-left after:scale-x-0 after:bg-current after:transition-transform after:duration-200 after:ease-out hover:text-foreground hover:after:scale-x-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
					>
						GitHub
					</a>
				</footer>
			)}
		</main>
	);
}
