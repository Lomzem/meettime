<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import { Popover as PopoverPrimitive } from '@ui-sdk/svelte/popover';

	type PrimitiveProps = Omit<ComponentProps<typeof PopoverPrimitive>, 'children'>;

	let {
		open = $bindable(),
		children,
		...rest
	}: PrimitiveProps & {
		children?: Snippet;
	} = $props();
</script>

<PopoverPrimitive bind:open {...rest}>
	{@render children?.()}
</PopoverPrimitive>
