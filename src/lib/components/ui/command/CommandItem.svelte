<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import { CommandItem as CommandItemPrimitive } from '@ui-sdk/svelte/command';
	import CheckIcon from '@lucide/svelte/icons/check';
	import { cn, type Without } from '../cn';

	type PrimitiveProps = Without<ComponentProps<typeof CommandItemPrimitive>, 'children' | 'class'>;

	let {
		checked,
		class: className,
		children,
		...rest
	}: PrimitiveProps & {
		checked?: boolean;
		class?: string;
		children?: Snippet;
	} = $props();
</script>

<CommandItemPrimitive
	data-checked={checked ? 'true' : undefined}
	aria-selected={checked === undefined ? undefined : checked}
	class={cn(
		"group/command-item relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none pointer-coarse:min-h-11 data-highlighted:bg-muted data-highlighted:text-foreground data-selected:bg-muted data-selected:text-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-highlighted:**:[svg]:text-foreground data-selected:**:[svg]:text-foreground",
		className
	)}
	{...rest}
>
	{@render children?.()}
	<CheckIcon
		class="ml-auto shrink-0 opacity-0 group-data-[checked=true]/command-item:opacity-100"
		aria-hidden="true"
	/>
</CommandItemPrimitive>
