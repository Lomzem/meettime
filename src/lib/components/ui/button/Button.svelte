<script module lang="ts">
	import { cva, type VariantProps } from 'class-variance-authority';

	export const buttonVariants = cva(
		"group/button inline-flex shrink-0 items-center rounded-md border bg-clip-padding text-sm whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
		{
			variants: {
				variant: {
					default:
						'justify-center border-transparent bg-primary font-medium text-primary-foreground hover:bg-primary/80',
					outline:
						'justify-center border-border bg-background font-medium shadow-xs hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50',
					ghost:
						'justify-center border-transparent font-medium hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50',
					trigger:
						'w-full justify-between border-border bg-background font-normal shadow-xs hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50',
					clear:
						'justify-center self-end border-border bg-background font-medium shadow-xs hover:bg-muted hover:text-foreground sm:self-start dark:border-input dark:bg-input/30 dark:hover:bg-input/50',
					'icon-trigger':
						'size-10 justify-center border-border bg-background font-medium shadow-xs hover:bg-muted hover:text-foreground sm:size-9 dark:border-input dark:bg-input/30 dark:hover:bg-input/50'
				},
				size: {
					default: 'h-9 gap-1.5 px-2.5',
					sm: 'h-8 gap-1 rounded-[min(var(--radius-md),10px)] px-2.5',
					icon: 'size-9',
					'icon-sm': 'size-8 rounded-[min(var(--radius-md),10px)]',
					none: ''
				}
			},
			defaultVariants: {
				variant: 'default',
				size: 'default'
			}
		}
	);

	export type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>['variant']>;
	export type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>['size']>;
</script>

<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import { Button as ButtonPrimitive } from '@ui-sdk/svelte/button';
	import { cn, type Without } from '../cn';

	type PrimitiveProps = Without<ComponentProps<typeof ButtonPrimitive>, 'children' | 'class'>;

	let {
		ref = $bindable<HTMLButtonElement | null>(null),
		variant = 'default',
		size,
		class: className,
		children,
		...rest
	}: PrimitiveProps & {
		ref?: HTMLButtonElement | null;
		variant?: ButtonVariant;
		size?: ButtonSize;
		class?: string;
		children?: Snippet;
	} = $props();

	const resolvedSize: ButtonSize = $derived(
		size ?? (variant === 'icon-trigger' ? 'none' : variant === 'clear' ? 'sm' : 'default')
	);
</script>

<ButtonPrimitive class={cn(buttonVariants({ variant, size: resolvedSize }), className)} {...rest}>
	{#snippet render({ props })}
		<button bind:this={ref} {...props}>{@render children?.()}</button>
	{/snippet}
</ButtonPrimitive>
