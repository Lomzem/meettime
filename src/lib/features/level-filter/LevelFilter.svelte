<script lang="ts">
	import { tick } from 'svelte';
	import { Toggle } from '$lib/components/ui/toggle';
	import { COURSE_LEVEL_LABELS, COURSE_LEVELS, type CourseLevel } from '$lib/features/schedule';

	let {
		hasSelectedSubjects,
		availableLevels,
		selectedLevels,
		onToggleLevel,
		onClearLevels,
		getFallbackFocusEl
	}: {
		readonly hasSelectedSubjects: boolean;
		readonly availableLevels: readonly CourseLevel[];
		readonly selectedLevels: readonly CourseLevel[];
		readonly onToggleLevel: (level: CourseLevel) => void;
		readonly onClearLevels: () => void;
		readonly getFallbackFocusEl: () => HTMLButtonElement | null;
	} = $props();

	let allButtonEl = $state<HTMLButtonElement | null>(null);

	const shouldShow = $derived(
		hasSelectedSubjects && (availableLevels.length > 1 || selectedLevels.length > 0)
	);
	const availableSet = $derived(new Set(availableLevels));
	const selectedSet = $derived(new Set(selectedLevels));
	const displayedLevels = $derived(
		COURSE_LEVELS.filter((level) => availableSet.has(level) || selectedSet.has(level)).map(
			(level) => ({
				level,
				pressed: selectedSet.has(level),
				absent: !availableSet.has(level)
			})
		)
	);

	async function handleClearLevels(): Promise<void> {
		if (selectedLevels.length === 0) return;
		const shouldRestoreFocus = availableLevels.length <= 1;
		onClearLevels();
		if (shouldRestoreFocus) {
			await tick();
			(allButtonEl ?? getFallbackFocusEl())?.focus();
		}
	}

	async function handleToggleLevel(
		level: CourseLevel,
		wasPressed: boolean,
		wasAbsent: boolean
	): Promise<void> {
		const shouldRestoreFocus =
			wasPressed && (wasAbsent || (availableLevels.length <= 1 && selectedLevels.length === 1));
		onToggleLevel(level);
		if (shouldRestoreFocus) {
			await tick();
			(allButtonEl ?? getFallbackFocusEl())?.focus();
		}
	}
</script>

{#if shouldShow}
	<div role="group" aria-label="Course level" class="flex flex-wrap gap-1.5">
		<Toggle
			bind:ref={allButtonEl}
			variant="pill"
			bind:pressed={
				() => selectedLevels.length === 0,
				() => {
					void handleClearLevels();
				}
			}
			onPressedChange={(_next, details) => {
				if (selectedLevels.length === 0) {
					details.cancel();
				}
			}}
		>
			All
		</Toggle>
		{#each displayedLevels as item (item.level)}
			<Toggle
				variant={item.absent ? 'pill-absent' : 'pill'}
				data-absent={item.absent ? 'true' : undefined}
				bind:pressed={
					() => item.pressed,
					() => {
						void handleToggleLevel(item.level, item.pressed, item.absent);
					}
				}
			>
				{COURSE_LEVEL_LABELS[item.level]}
			</Toggle>
		{/each}
	</div>
{/if}
