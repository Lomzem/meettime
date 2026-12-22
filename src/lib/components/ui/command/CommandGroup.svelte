<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import { CommandGroup as CommandGroupPrimitive } from '@ui-sdk/svelte/command';
	import { cn, type Without } from '../cn';

	type PrimitiveProps = Without<ComponentProps<typeof CommandGroupPrimitive>, 'children' | 'class'>;

	let {
		class: className,
		children,
		...rest
	}: PrimitiveProps & {
		class?: string;
		children?: Snippet;
	} = $props();
</script>

<CommandGroupPrimitive class={cn('overflow-hidden p-1 text-foreground', className)} {...rest}>
	{@render children?.()}
</CommandGroupPrimitive>
