<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import { CommandList as CommandListPrimitive } from '@ui-sdk/svelte/command';
	import { cn, type Without } from '../cn';

	type PrimitiveProps = Without<ComponentProps<typeof CommandListPrimitive>, 'children' | 'class'>;

	let {
		class: className,
		children,
		...rest
	}: PrimitiveProps & {
		class?: string;
		children?: Snippet;
	} = $props();
</script>

<CommandListPrimitive
	class={cn(
		'min-h-0 scroll-py-1 overflow-x-hidden overflow-y-auto overscroll-contain p-1 outline-none',
		className
	)}
	{...rest}
>
	{@render children?.()}
</CommandListPrimitive>
