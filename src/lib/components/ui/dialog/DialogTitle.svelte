<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import { DialogTitle as DialogTitlePrimitive } from '@ui-sdk/svelte/dialog';
	import { cn, type Without } from '../cn';

	type PrimitiveProps = Without<ComponentProps<typeof DialogTitlePrimitive>, 'children' | 'class'>;

	let {
		class: className,
		children,
		...rest
	}: PrimitiveProps & {
		class?: string;
		children?: Snippet;
	} = $props();
</script>

<DialogTitlePrimitive class={cn('font-heading leading-none font-medium', className)} {...rest}>
	{@render children?.()}
</DialogTitlePrimitive>
