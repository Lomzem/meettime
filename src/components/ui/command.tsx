import * as React from 'react';
import * as CommandPrimitive from '@ui-sdk/react/command';
import { cn } from 'cn';
import { CheckIcon, SearchIcon } from 'lucide-react';

function Command({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.Command>) {
	return (
		<CommandPrimitive.Command
			className={cn(
				'flex size-full flex-col overflow-hidden rounded-xl! bg-popover p-1 text-popover-foreground',
				className
			)}
			{...props}
		/>
	);
}

function CommandInput({
	className,
	endAdornment,
	...props
}: React.ComponentProps<typeof CommandPrimitive.CommandInput> & {
	endAdornment?: React.ReactNode;
}) {
	return (
		<div data-slot="command-input-wrapper" className="border-b p-1.5">
			<div className="flex h-9 items-center gap-2 rounded-lg border border-input/50 bg-input/20 px-2.5 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30">
				<SearchIcon className="size-4 shrink-0 opacity-50" aria-hidden="true" />
				<CommandPrimitive.CommandInput
					aria-label={props.placeholder || 'Search'}
					className={cn(
						'min-w-0 flex-1 bg-transparent text-base outline-hidden placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50',
						className
					)}
					{...props}
				/>
				{endAdornment}
			</div>
		</div>
	);
}

function CommandList({
	className,
	...props
}: React.ComponentProps<typeof CommandPrimitive.CommandList>) {
	return (
		<CommandPrimitive.CommandList
			className={cn(
				'max-h-72 scroll-py-1 overflow-x-hidden overflow-y-auto outline-none',
				className
			)}
			{...props}
		/>
	);
}

function CommandEmpty({
	className,
	...props
}: React.ComponentProps<typeof CommandPrimitive.CommandEmpty>) {
	return (
		<CommandPrimitive.CommandEmpty
			className={cn('py-6 text-center text-sm not-data-empty:py-0', className)}
			{...props}
		/>
	);
}

function CommandGroup({
	className,
	heading,
	children,
	...props
}: Omit<React.ComponentProps<typeof CommandPrimitive.CommandGroup>, 'children'> & {
	children?: React.ReactNode;
	heading?: React.ReactNode;
}) {
	return (
		<CommandPrimitive.CommandGroup
			className={cn(
				'overflow-hidden p-1 text-foreground **:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:py-1.5 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:font-medium **:[[cmdk-group-heading]]:text-muted-foreground',
				className
			)}
			{...props}
		>
			{heading && (
				<CommandPrimitive.CommandGroupLabel cmdk-group-heading="">
					{heading}
				</CommandPrimitive.CommandGroupLabel>
			)}
			{children}
		</CommandPrimitive.CommandGroup>
	);
}

function CommandSeparator({
	className,
	...props
}: React.ComponentProps<typeof CommandPrimitive.CommandSeparator>) {
	return (
		<CommandPrimitive.CommandSeparator
			className={cn('-mx-1 h-px w-auto bg-border', className)}
			{...props}
		/>
	);
}

function CommandItem({
	className,
	checked,
	children,
	...props
}: Omit<React.ComponentProps<typeof CommandPrimitive.CommandItem>, 'children'> & {
	checked?: boolean;
	children?: React.ReactNode;
}) {
	return (
		<CommandPrimitive.CommandItem
			data-checked={checked ? 'true' : undefined}
			aria-selected={checked === undefined ? undefined : checked}
			className={cn(
				"group/command-item relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none in-data-[slot=dialog-content]:rounded-lg! data-highlighted:bg-muted data-highlighted:text-foreground data-selected:bg-muted data-selected:text-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-highlighted:**:[svg]:text-foreground data-selected:**:[svg]:text-foreground",
				className
			)}
			{...props}
		>
			{children}
			<CheckIcon
				className="ml-auto opacity-0 group-has-data-[slot=command-shortcut]/command-item:hidden group-data-[checked=true]/command-item:opacity-100"
				aria-hidden="true"
			/>
		</CommandPrimitive.CommandItem>
	);
}

function CommandShortcut({
	className,
	...props
}: React.ComponentProps<typeof CommandPrimitive.CommandShortcut>) {
	return (
		<CommandPrimitive.CommandShortcut
			className={cn(
				'ml-auto text-xs tracking-widest text-muted-foreground group-data-highlighted/command-item:text-foreground group-data-selected/command-item:text-foreground',
				className
			)}
			{...props}
		/>
	);
}

export {
	Command,
	CommandInput,
	CommandList,
	CommandEmpty,
	CommandGroup,
	CommandItem,
	CommandShortcut,
	CommandSeparator
};
