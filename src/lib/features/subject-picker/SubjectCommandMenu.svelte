<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import {
		Command,
		CommandGroup,
		CommandInput,
		CommandItem,
		CommandList
	} from '$lib/components/ui/command';
	import type { SubjectSchedule } from '$lib/features/schedule';
	import { filterSubjects } from './search';

	let {
		subjects,
		selectedSet,
		query,
		onQueryChange,
		onToggleSubject,
		inputEl = $bindable<HTMLInputElement | null>(null)
	}: {
		readonly subjects: readonly SubjectSchedule[];
		readonly selectedSet: ReadonlySet<string>;
		readonly query: string;
		readonly onQueryChange: (query: string) => void;
		readonly onToggleSubject: (code: string) => void;
		inputEl?: HTMLInputElement | null;
	} = $props();

	const filteredSubjects = $derived(filterSubjects(subjects, query));

	function handleClearQuery(): void {
		inputEl?.focus();
		onQueryChange('');
	}
</script>

<Command
	filter={false}
	loop
	bind:query={() => query, (nextQuery) => onQueryChange(nextQuery)}
	onAction={(value) => onToggleSubject(value)}
>
	<CommandInput bind:ref={inputEl} placeholder="Search subjects…" aria-label="Search subjects">
		{#snippet endAdornment()}
			{#if query.length > 0}
				<button
					type="button"
					aria-label="Clear subject search"
					onclick={handleClearQuery}
					class="inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				>
					<XIcon class="size-3.5" aria-hidden="true" />
				</button>
			{/if}
		{/snippet}
	</CommandInput>
	<CommandList id="subject-picker-list" aria-multiselectable="true" aria-label="Subjects">
		{#if filteredSubjects.length === 0}
			<div class="py-6 text-center text-sm text-muted-foreground">No results</div>
		{:else}
			<CommandGroup>
				{#each filteredSubjects as subject (subject.code)}
					<CommandItem value={subject.code} checked={selectedSet.has(subject.code)}>
						<span>{subject.label}</span>
						<span class="text-muted-foreground">({subject.code})</span>
					</CommandItem>
				{/each}
			</CommandGroup>
		{/if}
	</CommandList>
</Command>
