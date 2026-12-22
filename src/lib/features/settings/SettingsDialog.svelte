<script lang="ts">
	import { Dialog, DialogContent, DialogHeader, DialogTitle } from '$lib/components/ui/dialog';
	import { Switch } from '$lib/components/ui/switch';
	import { ToggleGroup, ToggleGroupItem } from '$lib/components/ui/toggle-group';
	import type { SettingsController } from './settings.svelte';
	import type { ThemeMode } from './theme';

	const THEME_OPTIONS: ReadonlyArray<{ readonly value: ThemeMode; readonly label: string }> = [
		{ value: 'system', label: 'System' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	];

	let {
		open,
		onOpenChange,
		finalFocus,
		settings
	}: {
		readonly open: boolean;
		readonly onOpenChange: (open: boolean) => void;
		readonly finalFocus: () => HTMLElement | null;
		readonly settings: SettingsController;
	} = $props();

	function handleThemeChange(values: string[]): void {
		const next = values[0];
		if (next === 'system' || next === 'light' || next === 'dark') {
			settings.setThemeMode(next);
		}
	}
</script>

<Dialog bind:open={() => open, (nextOpen) => onOpenChange(nextOpen)}>
	<DialogContent {finalFocus}>
		<DialogHeader>
			<DialogTitle>Settings</DialogTitle>
		</DialogHeader>

		<div class="divide-y">
			<div class="flex items-center justify-between gap-4 py-3 first:pt-0">
				<label for="weekends" class="font-medium">Weekends</label>
				<Switch
					id="weekends"
					bind:checked={
						() => settings.preferences.showWeekends,
						(checked) => settings.setPreferences({ ...settings.preferences, showWeekends: checked })
					}
				/>
			</div>

			<div class="flex items-center justify-between gap-4 py-3">
				<label for="time-format" class="font-medium">24-hour time</label>
				<Switch
					id="time-format"
					bind:checked={
						() => settings.preferences.timeFormat === '24h',
						(checked) =>
							settings.setPreferences({
								...settings.preferences,
								timeFormat: checked ? '24h' : '12h'
							})
					}
				/>
			</div>

			<div class="flex items-center justify-between gap-4 py-3">
				<span id="theme-label" class="font-medium">Theme</span>
				<ToggleGroup
					aria-labelledby="theme-label"
					variant="segment"
					spacing={0}
					deselectable={false}
					bind:value={() => [settings.themeMode], handleThemeChange}
				>
					{#each THEME_OPTIONS as option (option.value)}
						<ToggleGroupItem value={option.value}>{option.label}</ToggleGroupItem>
					{/each}
				</ToggleGroup>
			</div>

			<div class="flex items-center justify-between gap-4 py-3 last:pb-0">
				<label for="animations" class="font-medium">Animations</label>
				<Switch
					id="animations"
					bind:checked={
						() => settings.preferences.animationsEnabled,
						(checked) =>
							settings.setPreferences({ ...settings.preferences, animationsEnabled: checked })
					}
				/>
			</div>
		</div>
	</DialogContent>
</Dialog>
