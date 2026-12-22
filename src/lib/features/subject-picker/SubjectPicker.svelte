<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import { useShortcutHint } from '@ui-sdk/svelte/shortcuts';
	import ChevronsUpDownIcon from '@lucide/svelte/icons/chevrons-up-down';
	import XIcon from '@lucide/svelte/icons/x';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Kbd } from '$lib/components/ui/kbd';
	import { Popover, PopoverContent, PopoverTrigger } from '$lib/components/ui/popover';
	import type { SubjectSchedule } from '$lib/features/schedule';
	import SubjectCommandMenu from './SubjectCommandMenu.svelte';

	let {
		subjects,
		selectedCodes,
		open,
		onOpenChange,
		onToggleSubject,
		onClearAll,
		triggerEl = $bindable<HTMLButtonElement | null>(null),
		children
	}: {
		readonly subjects: readonly SubjectSchedule[];
		readonly selectedCodes: readonly string[];
		readonly open: boolean;
		readonly onOpenChange: (open: boolean) => void;
		readonly onToggleSubject: (code: string) => void;
		readonly onClearAll: () => void;
		triggerEl?: HTMLButtonElement | null;
		readonly children?: Snippet;
	} = $props();

	let query = $state('');
	let inputEl = $state<HTMLInputElement | null>(null);
	const shortcutHint = useShortcutHint('mod+k');

	const selectedSet = $derived(new Set(selectedCodes));
	const selectedSubjects = $derived(subjects.filter(({ code }) => selectedSet.has(code)));

	function handleOpenChange(nextOpen: boolean): void {
		if (!nextOpen) {
			query = '';
		}
		onOpenChange(nextOpen);
	}

	async function handleClearAll(): Promise<void> {
		query = '';
		onClearAll();
		await tick();
		triggerEl?.focus();
	}
</script>

<section class="flex flex-col gap-3 rounded-lg border bg-card p-3">
	<Popover bind:open={() => open, handleOpenChange}>
		<PopoverTrigger bind:ref={triggerEl} variant="trigger" aria-expanded={open}>
			<span class="flex items-center gap-2">
				<span>Subjects</span>
				{#if selectedCodes.length > 0}
					<Badge variant="count">{selectedCodes.length}</Badge>
				{/if}
			</span>
			<span class="flex items-center gap-2">
				<Kbd class="hidden md:inline-flex" aria-hidden="true">{shortcutHint.text}</Kbd>
				<ChevronsUpDownIcon class="size-4 text-muted-foreground" aria-hidden="true" />
			</span>
		</PopoverTrigger>
		<PopoverContent variant="flush" align="start" initialFocus={() => inputEl} finalFocus="trigger">
			<SubjectCommandMenu
				{subjects}
				{selectedSet}
				{query}
				onQueryChange={(nextQuery) => {
					query = nextQuery;
				}}
				{onToggleSubject}
				bind:inputEl
			/>
		</PopoverContent>
	</Popover>

	{#if selectedSubjects.length > 0}
		<div class="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
			<div role="group" class="flex min-w-0 flex-wrap gap-2" aria-label="Selected subjects">
				{#each selectedSubjects as subject (subject.code)}
					<Badge variant="chip">
						<span class="truncate">{subject.label} ({subject.code})</span>
						<button
							type="button"
							class="-mr-1 inline-flex size-7 shrink-0 items-center justify-center rounded-full outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
							onclick={() => onToggleSubject(subject.code)}
							aria-label={`Remove ${subject.label}`}
						>
							<XIcon class="size-3" aria-hidden="true" />
						</button>
					</Badge>
				{/each}
			</div>
			<Button variant="clear" aria-label="Clear selected subjects" onclick={handleClearAll}>
				Clear
			</Button>
		</div>
	{/if}

	{@render children?.()}
</section>
