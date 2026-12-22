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
	class={cn('max-h-72 scroll-py-1 overflow-x-hidden overflow-y-auto outline-none', className)}
	{...rest}
>
	{@render children?.()}
</CommandListPrimitive>
