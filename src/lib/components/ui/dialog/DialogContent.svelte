<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import {
		DialogBackdrop,
		DialogClose,
		DialogContent as DialogContentPrimitive
	} from '@ui-sdk/svelte/dialog';
	import XIcon from '@lucide/svelte/icons/x';
	import { Button } from '../button';
	import { cn, type Without } from '../cn';

	type PrimitiveProps = Without<
		ComponentProps<typeof DialogContentPrimitive>,
		'children' | 'class'
	>;

	let {
		showCloseButton = true,
		class: className,
		children,
		...rest
	}: PrimitiveProps & {
		showCloseButton?: boolean;
		class?: string;
		children?: Snippet;
	} = $props();
</script>

<DialogBackdrop
	class="fixed inset-0 bg-overlay duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 data-closed:fill-mode-forwards"
/>
<DialogContentPrimitive
	class={cn(
		'fixed top-1/2 left-1/2 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-2 rounded-md bg-popover p-4 text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none sm:max-w-md sm:gap-3 sm:p-6 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:fill-mode-forwards data-closed:zoom-out-95',
		className
	)}
	{...rest}
>
	{@render children?.()}
	{#if showCloseButton}
		<DialogClose>
			{#snippet render({ props })}
				<Button
					variant="ghost"
					size="icon-sm"
					class="absolute top-4 right-4 sm:top-6 sm:right-6 pointer-coarse:size-11"
					{...props}
				>
					<XIcon aria-hidden="true" />
					<span class="sr-only">Close</span>
				</Button>
			{/snippet}
		</DialogClose>
	{/if}
</DialogContentPrimitive>
