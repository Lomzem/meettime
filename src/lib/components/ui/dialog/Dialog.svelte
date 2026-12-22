<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import { Dialog as DialogPrimitive } from '@ui-sdk/svelte/dialog';

	type PrimitiveProps = Omit<ComponentProps<typeof DialogPrimitive>, 'children'>;

	let {
		open = $bindable(),
		children,
		...rest
	}: PrimitiveProps & {
		children?: Snippet;
	} = $props();
</script>

<DialogPrimitive bind:open {...rest}>
	{@render children?.()}
</DialogPrimitive>
