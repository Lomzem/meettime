<script module lang="ts">
	import { cva, type VariantProps } from 'class-variance-authority';

	export const badgeVariants = cva(
		'group/badge inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border border-transparent py-0.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!',
		{
			variants: {
				variant: {
					default: 'h-5 bg-primary px-2 text-primary-foreground',
					secondary: 'h-5 bg-secondary px-2 text-secondary-foreground',
					count: 'h-5 rounded-sm bg-muted px-1.5 text-foreground tabular-nums',
					chip: 'chip-enter h-7 max-w-full gap-0 overflow-visible rounded-md border-border/60 bg-secondary py-0 pr-0 pl-2 text-secondary-foreground'
				}
			},
			defaultVariants: {
				variant: 'default'
			}
		}
	);

	export type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>['variant']>;
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '../cn';

	let {
		variant = 'default',
		class: className,
		children,
		...rest
	}: Omit<HTMLAttributes<HTMLSpanElement>, 'class'> & {
		variant?: BadgeVariant;
		class?: string;
		children?: Snippet;
	} = $props();
</script>

<span
	data-slot="badge"
	data-variant={variant}
	class={cn(badgeVariants({ variant }), className)}
	{...rest}
>
	{@render children?.()}
</span>
