<script lang="ts">
	import { getContext, type ComponentProps, type Snippet } from 'svelte';
	import { Toggle as TogglePrimitive } from '@ui-sdk/svelte/toggle';
	import { cn, type Without } from '../cn';
	import { toggleVariants, type ToggleSize, type ToggleVariant } from '../toggle/Toggle.svelte';
	import { TOGGLE_GROUP_CTX, type ToggleGroupContextValue } from './ToggleGroup.svelte';

	type PrimitiveProps = Without<ComponentProps<typeof TogglePrimitive>, 'children' | 'class'>;

	let {
		variant,
		size,
		class: className,
		children,
		...rest
	}: PrimitiveProps & {
		variant?: ToggleVariant;
		size?: ToggleSize;
		class?: string;
		children?: Snippet;
	} = $props();

	const context = getContext<ToggleGroupContextValue | undefined>(TOGGLE_GROUP_CTX);
	const resolvedVariant = $derived(variant ?? context?.variant() ?? 'default');
	const resolvedSize = $derived(
		size ?? (resolvedVariant === 'segment' ? 'none' : (context?.size() ?? 'default'))
	);
	const resolvedSpacing = $derived(context?.spacing() ?? 2);
</script>

<TogglePrimitive
	data-slot="toggle"
	data-variant={resolvedVariant}
	data-size={resolvedSize}
	data-spacing={resolvedSpacing}
	class={cn(
		'shrink-0 group-data-[spacing=0]/toggle-group:rounded-none group-data-[spacing=0]/toggle-group:px-2 group-data-[spacing=0]/toggle-group:shadow-none focus:z-10 focus-visible:z-10 group-data-horizontal/toggle-group:data-[spacing=0]:first:rounded-l-md group-data-vertical/toggle-group:data-[spacing=0]:first:rounded-t-md group-data-horizontal/toggle-group:data-[spacing=0]:last:rounded-r-md group-data-vertical/toggle-group:data-[spacing=0]:last:rounded-b-md group-data-horizontal/toggle-group:data-[spacing=0]:data-[variant=outline]:border-l-0 group-data-horizontal/toggle-group:data-[spacing=0]:data-[variant=segment]:border-l-0 group-data-vertical/toggle-group:data-[spacing=0]:data-[variant=outline]:border-t-0 group-data-vertical/toggle-group:data-[spacing=0]:data-[variant=segment]:border-t-0 group-data-horizontal/toggle-group:data-[spacing=0]:data-[variant=outline]:first:border-l group-data-horizontal/toggle-group:data-[spacing=0]:data-[variant=segment]:first:border-l group-data-vertical/toggle-group:data-[spacing=0]:data-[variant=outline]:first:border-t group-data-vertical/toggle-group:data-[spacing=0]:data-[variant=segment]:first:border-t',
		toggleVariants({ variant: resolvedVariant, size: resolvedSize }),
		className
	)}
	{...rest}
>
	{@render children?.()}
</TogglePrimitive>
