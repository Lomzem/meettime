<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '../cn';

	let {
		class: className,
		children,
		...rest
	}: Omit<HTMLAttributes<HTMLDivElement>, 'class'> & {
		class?: string;
		children?: Snippet;
	} = $props();
</script>

<div data-slot="dialog-header" class={cn('flex flex-col gap-2', className)} {...rest}>
	{@render children?.()}
</div>
