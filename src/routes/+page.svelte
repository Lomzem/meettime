<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { useShortcut } from '@ui-sdk/svelte/shortcuts';
	import ChevronsUpDownIcon from '@lucide/svelte/icons/chevrons-up-down';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import { Button } from '$lib/components/ui/button';
	import { ScheduleHeatmap } from '$lib/features/heatmap';
	import { LevelFilter } from '$lib/features/level-filter';
	import {
		availableLevelsForSubjects,
		sumSelectedSubjects,
		type CourseLevel
	} from '$lib/features/schedule';
	import {
		clearLevels,
		clearSubjects,
		closeOverlay,
		createMeettimeClient,
		openOverlay,
		retryLoad,
		toggleLevel,
		toggleSubject,
		triggerPickerShortcut,
		visibleSelectedCodes,
		type Overlay
	} from '$lib/features/session';
	import { createSettingsController, SettingsDialog } from '$lib/features/settings';
	import { SubjectPicker } from '$lib/features/subject-picker';

	const HEATMAP_REVEAL_MS = 180;

	let revealHeatmap = $state(false);
	let hasRevealedHeatmap = false;
	let restoreFocusAfterRetry = false;
	let revealTimer: number | null = null;
	let pickerTriggerEl = $state<HTMLButtonElement | null>(null);
	let settingsTriggerEl = $state<HTMLButtonElement | null>(null);

	async function handleReady(): Promise<void> {
		if (!restoreFocusAfterRetry) return;
		restoreFocusAfterRetry = false;
		await tick();
		if (document.activeElement === document.body) {
			pickerTriggerEl?.focus();
		}
	}

	const settings = createSettingsController();
	const client = createMeettimeClient({
		onReady: () => {
			void handleReady();
		}
	});

	onMount(() => {
		const stopSettings = settings.boot();
		const stopClient = client.boot();
		return () => {
			stopClient();
			stopSettings();
			if (revealTimer !== null) {
				window.clearTimeout(revealTimer);
				revealTimer = null;
			}
		};
	});

	useShortcut(
		'mod+k',
		() => {
			client.dispatch((current) => triggerPickerShortcut(current));
		},
		{
			allowInInput: false,
			repeat: false,
			when: () => client.state.load._tag === 'Ready' && client.state.overlay === 'none'
		}
	);

	const dataset = $derived(client.state.load._tag === 'Ready' ? client.state.load.dataset : null);
	const visibleCodes = $derived(
		visibleSelectedCodes({ load: client.state.load, selectedCodes: client.state.selectedCodes })
	);
	const selectedSet = $derived(new Set(visibleCodes));
	const selectedLevelsSet = $derived(new Set(client.state.selectedLevels));
	const visibleDayCount = $derived(settings.showWeekends ? 7 : 5);
	const availableLevels = $derived(dataset ? availableLevelsForSubjects(dataset, selectedSet) : []);
	const unfilteredTotals = $derived(dataset ? sumSelectedSubjects(dataset, selectedSet) : []);
	const totals = $derived.by(() => {
		if (!dataset) return [];
		if (selectedLevelsSet.size === 0) return unfilteredTotals;
		return sumSelectedSubjects(dataset, selectedSet, selectedLevelsSet);
	});

	function handleOverlayOpenChange(overlay: Exclude<Overlay, 'none'>, nextOpen: boolean): void {
		if (nextOpen) {
			client.dispatch((current) => openOverlay(current, overlay));
			return;
		}
		client.dispatch((current) =>
			current.overlay === overlay ? closeOverlay(current) : { state: current, effects: [] }
		);
	}

	function handleToggleSubject(code: string): void {
		const isAddingFirst =
			visibleCodes.length === 0 &&
			!client.state.selectedCodes.includes(code) &&
			!hasRevealedHeatmap;
		if (isAddingFirst) {
			hasRevealedHeatmap = true;
			revealHeatmap = true;
			if (revealTimer !== null) {
				window.clearTimeout(revealTimer);
			}
			revealTimer = window.setTimeout(() => {
				revealHeatmap = false;
				revealTimer = null;
			}, HEATMAP_REVEAL_MS);
		}
		client.dispatch((current) => toggleSubject(current, code));
	}

	function handleToggleLevel(level: CourseLevel): void {
		client.dispatch((current) => toggleLevel(current, level));
	}

	function handleClearLevels(): void {
		client.dispatch((current) => clearLevels(current));
	}

	function handleClearAll(): void {
		client.dispatch((current) => clearSubjects(current));
	}

	function handleRetry(): void {
		restoreFocusAfterRetry = true;
		client.dispatch((current) => retryLoad(current));
	}
</script>

<main class="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-4 px-3 py-4 sm:px-6 sm:py-6">
	<header class="flex items-center justify-between gap-3 border-b pb-3">
		<h1 class="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
			Chico State <span class="text-primary">Meettime</span>
		</h1>
		<Button
			bind:ref={settingsTriggerEl}
			variant="icon-trigger"
			aria-label="Settings"
			title="Settings"
			onclick={() => handleOverlayOpenChange('settings', true)}
		>
			<SettingsIcon aria-hidden="true" />
		</Button>
	</header>

	<SettingsDialog
		open={client.state.overlay === 'settings'}
		onOpenChange={(nextOpen) => handleOverlayOpenChange('settings', nextOpen)}
		finalFocus={() => settingsTriggerEl}
		{settings}
	/>

	{#if client.state.load._tag === 'Failed'}
		<div
			role="alert"
			class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
		>
			<span>Schedule unavailable</span>
			<Button variant="outline" size="sm" onclick={handleRetry}>Retry</Button>
		</div>
	{/if}

	{#if client.state.load._tag === 'Loading'}
		<section class="flex flex-col gap-3 rounded-lg border bg-card p-3">
			<Button variant="trigger" disabled>
				<span>Loading…</span>
				<ChevronsUpDownIcon class="size-4 text-muted-foreground" aria-hidden="true" />
			</Button>
		</section>
	{/if}

	{#if dataset}
		<SubjectPicker
			subjects={dataset.subjects}
			selectedCodes={visibleCodes}
			open={client.state.overlay === 'picker'}
			onOpenChange={(nextOpen) => handleOverlayOpenChange('picker', nextOpen)}
			onToggleSubject={handleToggleSubject}
			onClearAll={handleClearAll}
			bind:triggerEl={pickerTriggerEl}
		>
			<LevelFilter
				hasSelectedSubjects={visibleCodes.length > 0}
				{availableLevels}
				selectedLevels={client.state.selectedLevels}
				onToggleLevel={handleToggleLevel}
				onClearLevels={handleClearLevels}
				getFallbackFocusEl={() => pickerTriggerEl}
			/>
		</SubjectPicker>

		{#if visibleCodes.length > 0}
			<ScheduleHeatmap
				{dataset}
				{totals}
				{unfilteredTotals}
				{visibleDayCount}
				timeFormat={settings.timeFormat}
				reveal={revealHeatmap}
			/>
		{/if}
	{/if}

	{#if client.state.load._tag !== 'Loading' || client.state.selectedCodes.length === 0}
		<footer
			class="mt-auto flex items-center justify-between border-t pt-3 text-xs text-muted-foreground"
		>
			<span aria-hidden={!dataset}>{dataset?.term.label ?? '\u00A0'}</span>
			<a
				href="https://github.com/Lomzem/meettime"
				class="relative inline-block w-11 rounded-sm py-0.5 text-right leading-4 after:absolute after:inset-x-0 after:bottom-0 after:h-px after:origin-left after:scale-x-0 after:bg-current after:transition-transform after:duration-200 after:ease-out hover:text-foreground hover:after:scale-x-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
			>
				GitHub
			</a>
		</footer>
	{/if}
</main>
