<script module lang="ts">
	import { Effect } from 'effect';
	import type SettingsDialogComponent from './SettingsDialog.svelte';

	type SettingsDialogType = typeof SettingsDialogComponent;

	let LoadedDialog = $state<SettingsDialogType | null>(null);
	let pendingLoad: Promise<SettingsDialogType | null> | null = null;

	function loadSettingsDialog(): Promise<SettingsDialogType | null> {
		if (LoadedDialog) return Promise.resolve(LoadedDialog);
		if (!pendingLoad) {
			pendingLoad = Effect.runPromise(
				Effect.tryPromise({
					try: () => import('./SettingsDialog.svelte'),
					catch: () => null
				}).pipe(
					Effect.map((module) => {
						LoadedDialog = module.default;
						return module.default;
					}),
					Effect.catch(() => {
						pendingLoad = null;
						return Effect.succeed(null);
					})
				)
			);
		}
		return pendingLoad;
	}

	export function preloadSettingsDialog(): void {
		if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
		void loadSettingsDialog();
	}
</script>

<script lang="ts">
	import type { SettingsController } from './settings.svelte';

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

	function loadForOpen(): Promise<void> {
		return loadSettingsDialog().then((component) => {
			if (component || !open) return;
			onOpenChange(false);
			if (typeof navigator === 'undefined' || navigator.onLine !== false) {
				window.location.reload();
			}
		});
	}
</script>

{#if LoadedDialog}
	<LoadedDialog {open} {onOpenChange} {finalFocus} {settings} />
{:else if open}
	{#await loadForOpen()}{/await}
{/if}
