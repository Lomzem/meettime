<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import { PopoverTrigger as PopoverTriggerPrimitive } from '@ui-sdk/svelte/popover';
	import { buttonVariants } from '../button';
	import { cn, type Without } from '../cn';

	type PrimitiveProps = Without<
		ComponentProps<typeof PopoverTriggerPrimitive>,
		'children' | 'class'
	>;

	let {
		ref = $bindable<HTMLButtonElement | null>(null),
		variant = 'default',
		class: className,
		children,
		...rest
	}: PrimitiveProps & {
		ref?: HTMLButtonElement | null;
		variant?: 'default' | 'trigger';
		class?: string;
		children?: Snippet;
	} = $props();

	const triggerClass = $derived(
		variant === 'trigger' ? buttonVariants({ variant: 'trigger', size: 'default' }) : undefined
	);
</script>

<PopoverTriggerPrimitive class={cn(triggerClass, className)} {...rest}>
	{#snippet render({ props })}
		<button bind:this={ref} {...props}>{@render children?.()}</button>
	{/snippet}
</PopoverTriggerPrimitive>
