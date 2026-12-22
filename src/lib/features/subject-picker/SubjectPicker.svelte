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
	let barEl = $state<HTMLDivElement | null>(null);
	const shortcutHint = useShortcutHint('mod+k');
	const chipRemoveEls = new Map<string, HTMLButtonElement>();

	const selectedSet = $derived(new Set(selectedCodes));
	const selectedSubjects = $derived(subjects.filter(({ code }) => selectedSet.has(code)));

	function registerChipRemove(code: string) {
		return (node: HTMLButtonElement) => {
			chipRemoveEls.set(code, node);
			return () => {
				if (chipRemoveEls.get(code) === node) {
					chipRemoveEls.delete(code);
				}
			};
		};
	}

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
		triggerEl?.focus({ preventScroll: true });
	}

	async function handleRemoveSubject(code: string, index: number): Promise<void> {
		const remaining = selectedSubjects.filter((subject) => subject.code !== code);
		const nextTargetCode =
			remaining.length === 0 ? null : remaining[Math.min(index, remaining.length - 1)].code;
		onToggleSubject(code);
		await tick();
		const target = nextTargetCode ? (chipRemoveEls.get(nextTargetCode) ?? triggerEl) : triggerEl;
		target?.focus({ preventScroll: true });
	}
</script>

<section class="flex flex-col gap-2">
	<div class="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
		<div bind:this={barEl} class="flex min-w-0 items-center gap-2">
			<Popover modal={true} bind:open={() => open, handleOpenChange}>
				<PopoverTrigger
					bind:ref={triggerEl}
					variant="trigger"
					aria-expanded={open}
					aria-keyshortcuts={shortcutHint.ariaKeyshortcuts}
				>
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
				<PopoverContent
					variant="flush"
					align="start"
					anchor={barEl}
					collisionPadding={12}
					finalFocus="trigger"
				>
					<SubjectCommandMenu
						{subjects}
						{selectedSet}
						{query}
						onQueryChange={(nextQuery) => {
							query = nextQuery;
						}}
						{onToggleSubject}
					/>
				</PopoverContent>
			</Popover>
			{#if selectedSubjects.length > 0}
				<Button variant="clear" aria-label="Clear selected subjects" onclick={handleClearAll}>
					Clear
				</Button>
			{/if}
		</div>

		{@render children?.()}
	</div>

	{#if selectedSubjects.length > 0}
		<div
			role="group"
			class="flex min-w-0 flex-wrap items-center gap-2 lg:gap-1.5"
			aria-label="Selected subjects"
		>
			{#each selectedSubjects as subject, index (subject.code)}
				<Badge variant="chip">
					<span class="truncate lg:hidden">{subject.code}</span>
					<span class="hidden truncate lg:inline">{subject.label}</span>
					<span class="hidden shrink-0 pl-1 text-muted-foreground lg:inline">({subject.code})</span>
					<button
						type="button"
						{@attach registerChipRemove(subject.code)}
						class="relative inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none after:absolute after:-inset-1 hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
						onclick={() => void handleRemoveSubject(subject.code, index)}
						aria-label={`Remove ${subject.label}`}
					>
						<XIcon class="size-3" aria-hidden="true" />
					</button>
				</Badge>
			{/each}
		</div>
	{/if}
</section>
