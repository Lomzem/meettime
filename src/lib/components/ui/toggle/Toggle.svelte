<script module lang="ts">
	import { cva, type VariantProps } from 'class-variance-authority';

	export const toggleVariants = cva(
		"group/toggle inline-flex items-center justify-center gap-1 rounded-md text-sm font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] outline-none hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 aria-pressed:text-background aria-pressed:hover:text-background dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
		{
			variants: {
				variant: {
					default:
						'bg-transparent aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:hover:bg-foreground/90',
					outline:
						'border border-input bg-transparent shadow-xs hover:bg-muted aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:hover:bg-foreground/90',
					pill: 'h-10 border border-input bg-transparent px-3 shadow-xs hover:bg-muted active:translate-y-px aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:hover:bg-foreground/90 sm:h-8 sm:px-2.5 pointer-coarse:h-11',
					'pill-absent':
						'h-10 border border-dashed border-input bg-transparent px-3 shadow-xs hover:bg-muted active:translate-y-px aria-pressed:border-foreground/75 aria-pressed:bg-foreground/75 aria-pressed:hover:bg-foreground/65 sm:h-8 sm:px-2.5 pointer-coarse:h-11',
					segment:
						'h-8 min-w-8 border border-input bg-transparent px-2 shadow-xs hover:bg-muted aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:hover:bg-foreground/90'
				},
				size: {
					default: 'h-9 min-w-9 px-2.5',
					sm: 'h-8 min-w-8 px-2.5',
					lg: 'h-10 min-w-10 px-2.5',
					none: ''
				}
			},
			defaultVariants: {
				variant: 'default',
				size: 'default'
			}
		}
	);

	export type ToggleVariant = NonNullable<VariantProps<typeof toggleVariants>['variant']>;
	export type ToggleSize = NonNullable<VariantProps<typeof toggleVariants>['size']>;
</script>

<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import { Toggle as TogglePrimitive } from '@ui-sdk/svelte/toggle';
	import { cn, type Without } from '../cn';

	type PrimitiveProps = Without<ComponentProps<typeof TogglePrimitive>, 'children' | 'class'>;

	let {
		ref = $bindable<HTMLButtonElement | null>(null),
		pressed = $bindable(),
		variant = 'default',
		size,
		class: className,
		children,
		...rest
	}: PrimitiveProps & {
		ref?: HTMLButtonElement | null;
		variant?: ToggleVariant;
		size?: ToggleSize;
		class?: string;
		children?: Snippet;
	} = $props();

	const resolvedSize: ToggleSize = $derived(
		size ??
			(variant === 'pill' || variant === 'pill-absent' || variant === 'segment'
				? 'none'
				: 'default')
	);
</script>

<TogglePrimitive
	bind:pressed
	class={cn(toggleVariants({ variant, size: resolvedSize }), className)}
	{...rest}
>
	{#snippet render({ props })}
		<button bind:this={ref} {...props}>{@render children?.()}</button>
	{/snippet}
</TogglePrimitive>
