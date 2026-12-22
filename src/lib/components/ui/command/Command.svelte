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
		'flex size-full flex-col overflow-hidden rounded-xl! bg-popover p-1 text-popover-foreground',
		className
	)}
	{...rest}
>
	{@render children?.()}
</CommandPrimitive>
