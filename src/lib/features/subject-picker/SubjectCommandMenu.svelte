<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { Command, CommandInput, CommandItem, CommandList } from '$lib/components/ui/command';
	import type { SubjectSchedule } from '$lib/features/schedule';
	import { filterSubjects } from './search';

	let {
		subjects,
		selectedSet,
		query,
		onQueryChange,
		onToggleSubject
	}: {
		readonly subjects: readonly SubjectSchedule[];
		readonly selectedSet: ReadonlySet<string>;
		readonly query: string;
		readonly onQueryChange: (query: string) => void;
		readonly onToggleSubject: (code: string) => void;
	} = $props();

	let inputEl = $state<HTMLInputElement | null>(null);
	const filteredSubjects = $derived(filterSubjects(subjects, query));

	function handleClearQuery(): void {
		inputEl?.focus();
		onQueryChange('');
	}

	function handleAction(value: string, details: { readonly source: string }): void {
		onToggleSubject(value);
		if (details.source === 'keyboard' && query.length > 0) {
			inputEl?.select();
		}
	}
</script>

<Command
	filter={false}
	loop
	bind:query={() => query, (nextQuery) => onQueryChange(nextQuery)}
	onAction={(value, details) => handleAction(value, details)}
>
	<CommandInput bind:ref={inputEl} placeholder="Search subjects…" aria-label="Search subjects">
		{#snippet endAdornment()}
			{#if query.length > 0}
				<button
					type="button"
					aria-label="Clear subject search"
					onclick={handleClearQuery}
					class="relative inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none after:absolute after:-inset-2 hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-9"
				>
					<XIcon class="size-3.5" aria-hidden="true" />
				</button>
			{/if}
		{/snippet}
	</CommandInput>
	<CommandList aria-multiselectable="true" aria-label="Subjects">
		{#if filteredSubjects.length === 0}
			<div class="py-6 text-center text-sm text-muted-foreground">No results</div>
		{:else}
			{#each filteredSubjects as subject (subject.code)}
				<CommandItem value={subject.code} checked={selectedSet.has(subject.code)}>
					<span class="min-w-0 flex-1 truncate">{subject.label}</span>
					<span class="shrink-0 text-xs text-muted-foreground">{subject.code}</span>
				</CommandItem>
			{/each}
		{/if}
	</CommandList>
</Command>
