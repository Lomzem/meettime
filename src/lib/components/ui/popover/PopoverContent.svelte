<script module lang="ts">
	import { cva, type VariantProps } from 'class-variance-authority';

	export const popoverContentVariants = cva(
		'flex origin-(--transform-origin) flex-col rounded-md bg-popover text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden duration-100 data-starting-style:opacity-0 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:fill-mode-forwards data-closed:zoom-out-95',
		{
			variants: {
				variant: {
					default: 'w-72 gap-4 p-4',
					flush: 'w-(--anchor-width) gap-0 p-0'
				}
			},
			defaultVariants: {
				variant: 'default'
			}
		}
	);

	export type PopoverContentVariant = NonNullable<
		VariantProps<typeof popoverContentVariants>['variant']
	>;
</script>

<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import { PopoverContent as PopoverContentPrimitive } from '@ui-sdk/svelte/popover';
	import { cn, type Without } from '../cn';

	type PrimitiveProps = Without<
		ComponentProps<typeof PopoverContentPrimitive>,
		'children' | 'class'
	>;

	let {
		variant = 'default',
		align = 'center',
		alignOffset = 0,
		side = 'bottom',
		sideOffset = 4,
		class: className,
		children,
		...rest
	}: PrimitiveProps & {
		variant?: PopoverContentVariant;
		class?: string;
		children?: Snippet;
	} = $props();
</script>

<PopoverContentPrimitive
	data-slot="popover-content"
	{align}
	{alignOffset}
	{side}
	{sideOffset}
	class={cn(popoverContentVariants({ variant }), className)}
	{...rest}
>
	{@render children?.()}
</PopoverContentPrimitive>
