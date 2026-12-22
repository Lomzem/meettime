<script module lang="ts">
	import { cva, type VariantProps } from 'class-variance-authority';

	export const toggleVariants = cva(
		"group/toggle inline-flex items-center justify-center gap-1 rounded-md text-sm font-medium whitespace-nowrap transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
		{
			variants: {
				variant: {
					default:
						'bg-transparent aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90 aria-pressed:hover:text-background',
					outline:
						'border border-input bg-transparent shadow-xs hover:bg-muted aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90 aria-pressed:hover:text-background',
					pill: 'relative h-8 min-w-6 flex-auto rounded-sm border border-transparent bg-transparent px-0.5 text-2xs text-muted-foreground tabular-nums after:absolute after:inset-x-0 after:-inset-y-1 hover:bg-transparent hover:text-foreground aria-pressed:border-foreground/60 aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:hover:bg-background sm:text-xs lg:flex-none lg:px-2.5 lg:text-sm',
					'pill-absent':
						'relative h-8 min-w-6 flex-auto rounded-sm border border-transparent bg-transparent px-0.5 text-2xs text-muted-foreground tabular-nums after:absolute after:inset-x-0 after:-inset-y-1 hover:bg-transparent hover:text-foreground aria-pressed:border-dashed aria-pressed:border-foreground/60 aria-pressed:bg-transparent aria-pressed:text-muted-foreground aria-pressed:hover:bg-transparent sm:text-xs lg:flex-none lg:px-2.5 lg:text-sm',
					segment:
						'h-8 min-w-8 border border-input bg-transparent px-2 shadow-xs hover:bg-muted aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90 aria-pressed:hover:text-background'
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
	data-slot="toggle"
	class={cn(toggleVariants({ variant, size: resolvedSize }), className)}
	{...rest}
>
	{#snippet render({ props })}
		<button bind:this={ref} {...props}>{@render children?.()}</button>
	{/snippet}
</TogglePrimitive>
