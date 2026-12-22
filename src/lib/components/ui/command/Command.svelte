<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import { Command as CommandPrimitive } from '@ui-sdk/svelte/command';
	import { cn, type Without } from '../cn';

	type PrimitiveProps = Without<ComponentProps<typeof CommandPrimitive>, 'children' | 'class'>;

	let {
		query = $bindable(),
		value = $bindable(),
		class: className,
		children,
		...rest
	}: PrimitiveProps & {
		class?: string;
		children?: Snippet;
	} = $props();
</script>

<CommandPrimitive
	bind:query
	bind:value
	class={cn(
		'flex min-h-0 w-full flex-col overflow-hidden rounded-md bg-popover text-popover-foreground',
		className
	)}
	{...rest}
>
	{@render children?.()}
</CommandPrimitive>
