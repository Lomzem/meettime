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

<div
	data-slot="dialog-header"
	class={cn(
		'flex min-h-8 flex-col justify-center gap-2 pr-10 pointer-coarse:min-h-11 pointer-coarse:pr-12',
		className
	)}
	{...rest}
>
	{@render children?.()}
</div>
