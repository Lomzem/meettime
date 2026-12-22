<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import { CommandInput as CommandInputPrimitive } from '@ui-sdk/svelte/command';
	import SearchIcon from '@lucide/svelte/icons/search';
	import { cn, type Without } from '../cn';

	type PrimitiveProps = Without<ComponentProps<typeof CommandInputPrimitive>, 'class' | 'children'>;

	let {
		ref = $bindable<HTMLInputElement | null>(null),
		endAdornment,
		class: className,
		placeholder,
		...rest
	}: PrimitiveProps & {
		ref?: HTMLInputElement | null;
		endAdornment?: Snippet;
		class?: string;
	} = $props();
</script>

<div data-slot="command-input-wrapper" class="shrink-0 border-b p-1.5">
	<div
		class="flex h-9 items-center gap-2 rounded-md border border-input/50 bg-input/20 px-2.5 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30"
	>
		<SearchIcon class="size-4 shrink-0 opacity-50" aria-hidden="true" />
		<CommandInputPrimitive
			{placeholder}
			aria-label={
				typeof placeholder === 'string' && placeholder.length > 0 ? placeholder : 'Search'
			}
			class={cn(
				'min-w-0 flex-1 bg-transparent text-base outline-hidden placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50',
				className
			)}
			{...rest}
		>
			{#snippet render({ props })}
				<input
					bind:this={ref}
					autocapitalize="none"
					autocorrect="off"
					spellcheck={false}
					{...props}
				/>
			{/snippet}
		</CommandInputPrimitive>
		{@render endAdornment?.()}
	</div>
</div>
