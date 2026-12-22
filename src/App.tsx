import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShortcut } from '@ui-sdk/react/shortcuts';
import { Cause, Effect, Exit } from 'effect';
import { ChevronsUpDownIcon, CircleHelpIcon, SettingsIcon } from 'lucide-react';
import { BestTimesStrip, bestWindowKey } from './components/BestTimesStrip';
import { ChunkErrorBoundary } from './components/ChunkErrorBoundary';
import { ScheduleHeatmap } from './components/ScheduleHeatmap';
import { SubjectPicker } from './components/SubjectPicker';
import { Button } from './components/ui/button';
import {
	clearSubjects,
	closeOverlay,
	createInitialState,
	loadFailed,
	loadSucceeded,
	openOverlay,
	otherTabStorageUpdated,
	retryLoad,
	toggleSubject,
	triggerPickerShortcut,
	visibleSelectedCodes,
	type AppEffect,
	type AppState,
	type Overlay,
	type TransitionResult
} from './domain/app-state';
import { rankBestWindows, type BestWindow } from './domain/heatmap';
import { sumSelectedSubjects } from './domain/schedule';
import { fetchSchedule } from './effects/dataset';
import {
	readPreferences,
	readStoredSelectedCodes,
	readThemeMode,
	readUrlSelectedCodes,
	SELECTED_SUBJECTS_KEY,
	syncSelectionUrl,
	writePreferences,
	writeStoredSelectedCodes,
	writeThemeMode,
	type Preferences,
	type ThemeMode
} from './effects/storage';

const SettingsDialog = lazy(() => import('./components/SettingsDialog'));
const HelpDialog = lazy(() => import('./components/HelpDialog'));

const HEATMAP_REVEAL_MS = 180;

function applyThemeToDocument(mode: ThemeMode): void {
	const dark =
		mode === 'dark' ||
		(mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
	document.documentElement.classList.toggle('dark', dark);
	document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

function formatUpdatedDate(generatedAt: string): string {
	return new Intl.DateTimeFormat('en-US', {
		month: 'short',
		day: 'numeric',
		timeZone: 'America/Los_Angeles'
	}).format(new Date(generatedAt));
}

function runSelectionEffects(effects: readonly AppEffect[]): void {
	for (const effect of effects) {
		if (effect._tag === 'PersistSelection') {
			Effect.runSync(writeStoredSelectedCodes(effect.codes).pipe(Effect.ignore));
		} else if (effect._tag === 'SyncSelectionUrl') {
			Effect.runSync(syncSelectionUrl(effect.codes).pipe(Effect.ignore));
		}
	}
}

function createBootState(): AppState {
	const urlCodes = readUrlSelectedCodes(window.location.search);
	const storedCodes = Effect.runSync(readStoredSelectedCodes());
	return createInitialState({ urlCodes, storedCodes }).state;
}

export function App() {
	const [state, setState] = useState<AppState>(createBootState);
	const stateRef = useRef(state);
	const [preferences, setPreferences] = useState<Preferences>(() =>
		Effect.runSync(readPreferences())
	);
	const [themeMode, setThemeMode] = useState<ThemeMode>(() => Effect.runSync(readThemeMode()));
	const [settingsMounted, setSettingsMounted] = useState(false);
	const [helpMounted, setHelpMounted] = useState(false);
	const [settingsFailed, setSettingsFailed] = useState(false);
	const [helpFailed, setHelpFailed] = useState(false);
	const [revealHeatmap, setRevealHeatmap] = useState(false);
	const [activeWindowKey, setActiveWindowKey] = useState<string | null>(null);

	const hasRevealedHeatmapRef = useRef(false);
	const restoreFocusAfterRetryRef = useRef(false);
	const pickerTriggerRef = useRef<HTMLButtonElement | null>(null);
	const searchInputRef = useRef<HTMLInputElement | null>(null);
	const settingsTriggerRef = useRef<HTMLButtonElement | null>(null);
	const helpTriggerRef = useRef<HTMLButtonElement | null>(null);

	const dispatch = useCallback((transition: (current: AppState) => TransitionResult) => {
		const next = transition(stateRef.current);
		stateRef.current = next.state;
		setState(next.state);
		if (visibleSelectedCodes(next.state).length === 0) {
			setActiveWindowKey(null);
		}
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
			if (event.key !== SELECTED_SUBJECTS_KEY && event.key !== null) return;
			const codes = Effect.runSync(readStoredSelectedCodes());
			dispatch((current) => otherTabStorageUpdated(current, codes));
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
		() => visibleSelectedCodes({ load: state.load, selection: state.selection }),
		[state.load, state.selection]
	);
	const selectedSet = useMemo(() => new Set(visibleCodes), [visibleCodes]);
	const visibleDayCount = preferences.showWeekends ? 7 : 5;
	const totals = useMemo(
		() => (dataset ? sumSelectedSubjects(dataset, selectedSet) : []),
		[dataset, selectedSet]
	);
	const bestWindows = useMemo(
		() =>
			dataset && visibleCodes.length > 0 ? rankBestWindows(dataset, totals, visibleDayCount) : [],
		[dataset, visibleCodes.length, totals, visibleDayCount]
	);
	const highlightedWindow = useMemo(
		() => bestWindows.find((window) => bestWindowKey(window) === activeWindowKey) ?? null,
		[bestWindows, activeWindowKey]
	);
	const updatedLabel = useMemo(
		() => (dataset ? formatUpdatedDate(dataset.generatedAt) : ''),
		[dataset]
	);

	function handleOpenOverlay(overlay: Exclude<Overlay, 'none'>) {
		if (overlay === 'settings' && settingsFailed) return;
		if (overlay === 'help' && helpFailed) return;
		if (overlay === 'settings') setSettingsMounted(true);
		if (overlay === 'help') setHelpMounted(true);
		dispatch((current) => openOverlay(current, overlay));
	}

	function handleDialogChunkError(overlay: 'settings' | 'help') {
		if (overlay === 'settings') setSettingsFailed(true);
		if (overlay === 'help') setHelpFailed(true);
		dispatch((current) =>
			current.overlay === overlay ? closeOverlay(current) : { state: current, effects: [] }
		);
	}

	function handleDismissDialogError(overlay: 'settings' | 'help') {
		if (overlay === 'settings') {
			setSettingsMounted(false);
			setSettingsFailed(false);
			return;
		}
		setHelpMounted(false);
		setHelpFailed(false);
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
			!stateRef.current.selection.codes.includes(code) &&
			!hasRevealedHeatmapRef.current;
		if (isAddingFirst) {
			hasRevealedHeatmapRef.current = true;
			setRevealHeatmap(true);
		}
		dispatch((current) => toggleSubject(current, code));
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

	function handleToggleBestWindow(window: BestWindow) {
		const key = bestWindowKey(window);
		setActiveWindowKey((current) => (current === key ? null : key));
	}

	return (
		<main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-4 px-3 py-4 sm:px-6 sm:py-6">
			<header className="flex items-start justify-between gap-3 border-b pb-3 md:items-center">
				<div className="min-w-0 md:flex md:items-baseline md:gap-3">
					<h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
						Chico State <span className="text-primary">Meettime</span>
					</h1>
					{dataset ? (
						<p className="min-h-4 text-xs text-muted-foreground md:min-h-5 md:text-sm">
							{dataset.term.label} · Updated {updatedLabel}
						</p>
					) : (
						<p aria-hidden="true" className="min-h-4 text-xs text-muted-foreground md:hidden">
							&nbsp;
						</p>
					)}
				</div>
				<div className="flex shrink-0 gap-2">
					<Button
						ref={helpTriggerRef}
						variant="outline"
						size="icon"
						aria-label="Help"
						title="Help"
						onClick={() => handleOpenOverlay('help')}
					>
						<CircleHelpIcon aria-hidden="true" />
					</Button>
					<Button
						ref={settingsTriggerRef}
						variant="outline"
						size="icon"
						aria-label="Settings"
						title="Settings"
						onClick={() => handleOpenOverlay('settings')}
					>
						<SettingsIcon aria-hidden="true" />
					</Button>
				</div>
			</header>

			{settingsMounted && (
				<ChunkErrorBoundary
					onError={() => handleDialogChunkError('settings')}
					onDismiss={() => handleDismissDialogError('settings')}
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
			{helpMounted && (
				<ChunkErrorBoundary
					onError={() => handleDialogChunkError('help')}
					onDismiss={() => handleDismissDialogError('help')}
				>
					<Suspense fallback={null}>
						<HelpDialog
							open={state.overlay === 'help'}
							onOpenChange={(nextOpen) => handleOverlayOpenChange('help', nextOpen)}
							finalFocus={() => helpTriggerRef.current}
						/>
					</Suspense>
				</ChunkErrorBoundary>
			)}

			{state.load._tag === 'Failed' && (
				<div
					role="alert"
					className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
				>
					<span>Could not load schedule data: {state.load.error}</span>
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
				<section
					aria-labelledby="subjects-label"
					className="flex max-w-3xl flex-col gap-3 rounded-lg border bg-card p-3"
				>
					<div className="flex w-full flex-col gap-1.5">
						<span id="subjects-label" className="text-sm font-medium">
							Subjects
						</span>
						<Button
							variant="outline"
							disabled
							aria-labelledby="subjects-label"
							className="w-full justify-between font-normal"
						>
							<span>Loading…</span>
							<ChevronsUpDownIcon className="size-4 text-muted-foreground" aria-hidden="true" />
						</Button>
					</div>
				</section>
			)}

			{dataset && (
				<>
					<SubjectPicker
						subjects={dataset.subjects}
						selectedCodes={visibleCodes}
						open={state.overlay === 'picker'}
						onOpenChange={(nextOpen) => handleOverlayOpenChange('picker', nextOpen)}
						onToggleSubject={handleToggleSubject}
						onClearAll={handleClearAll}
						triggerRef={pickerTriggerRef}
						inputRef={searchInputRef}
					/>

					{visibleCodes.length > 0 && (
						<>
							<BestTimesStrip
								windows={bestWindows}
								timeFormat={preferences.timeFormat}
								activeWindowKey={highlightedWindow ? bestWindowKey(highlightedWindow) : null}
								onToggleWindow={handleToggleBestWindow}
							/>
							<ScheduleHeatmap
								dataset={dataset}
								totals={totals}
								visibleDayCount={visibleDayCount}
								timeFormat={preferences.timeFormat}
								reveal={revealHeatmap}
								highlightedWindow={highlightedWindow}
							/>
						</>
					)}
				</>
			)}

			{(state.load._tag !== 'Loading' || state.selection.codes.length === 0) && (
				<footer className="mt-auto border-t pt-3 text-center text-xs text-muted-foreground">
					<a
						href="https://github.com/Lomzem/meettime"
						className="rounded-sm underline underline-offset-4 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
					>
						View source on GitHub
					</a>
				</footer>
			)}
		</main>
	);
}
