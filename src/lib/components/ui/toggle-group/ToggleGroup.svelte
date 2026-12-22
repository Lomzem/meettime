<script module lang="ts">
	import type { ToggleSize, ToggleVariant } from '../toggle/Toggle.svelte';

	export interface ToggleGroupContextValue {
		readonly variant: () => ToggleVariant;
		readonly size: () => ToggleSize;
		readonly spacing: () => 0 | 2;
	}

	export const TOGGLE_GROUP_CTX = Symbol('meettime.toggle-group');
</script>

<script lang="ts">
	import { setContext, type ComponentProps, type Snippet } from 'svelte';
	import { ToggleGroup as ToggleGroupPrimitive } from '@ui-sdk/svelte/toggle';
	import { cva } from 'class-variance-authority';
	import { cn, type Without } from '../cn';

	const toggleGroupVariants = cva(
		'group/toggle-group flex w-fit flex-row items-center rounded-md data-[spacing=0]:data-[variant=outline]:shadow-xs data-[spacing=0]:data-[variant=segment]:shadow-xs data-vertical:flex-col data-vertical:items-stretch',
		{
			variants: {
				spacing: {
					0: 'gap-0',
					2: 'gap-2'
				}
			},
			defaultVariants: {
				spacing: 2
			}
		}
	);

	type PrimitiveProps = Without<ComponentProps<typeof ToggleGroupPrimitive>, 'children' | 'class'>;

	let {
		value = $bindable(),
		variant = 'default',
		size = 'default',
		spacing = 2,
		orientation = 'horizontal',
		class: className,
		children,
		...rest
	}: PrimitiveProps & {
		variant?: ToggleVariant;
		size?: ToggleSize;
		spacing?: 0 | 2;
		class?: string;
		children?: Snippet;
	} = $props();

	setContext<ToggleGroupContextValue>(TOGGLE_GROUP_CTX, {
		variant: () => variant,
		size: () => size,
		spacing: () => spacing
	});
</script>

<ToggleGroupPrimitive
	bind:value
	data-variant={variant}
	data-size={size}
	data-spacing={spacing}
	{orientation}
	class={cn(toggleGroupVariants({ spacing }), className)}
	{...rest}
>
	{@render children?.()}
</ToggleGroupPrimitive>
