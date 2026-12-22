import type { Preferences, ThemeMode } from '../effects/storage';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Switch } from './ui/switch';
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group';

export interface SettingsDialogProps {
	readonly open: boolean;
	readonly onOpenChange: (open: boolean) => void;
	readonly finalFocus: () => HTMLElement | null;
	readonly preferences: Preferences;
	readonly onPreferencesChange: (next: Preferences) => void;
	readonly themeMode: ThemeMode;
	readonly onThemeModeChange: (next: ThemeMode) => void;
}

const THEME_OPTIONS: ReadonlyArray<{ readonly value: ThemeMode; readonly label: string }> = [
	{ value: 'system', label: 'System' },
	{ value: 'light', label: 'Light' },
	{ value: 'dark', label: 'Dark' }
];

export function SettingsDialog({
	open,
	onOpenChange,
	finalFocus,
	preferences,
	onPreferencesChange,
	themeMode,
	onThemeModeChange
}: SettingsDialogProps) {
	function handleThemeChange(values: string[]) {
		const next = values[0];
		if (next === 'system' || next === 'light' || next === 'dark') {
			onThemeModeChange(next);
		}
	}

	return (
		<Dialog open={open} onOpenChange={(nextOpen) => onOpenChange(nextOpen)}>
			<DialogContent finalFocus={finalFocus} className="gap-4 p-4 sm:p-6">
				<DialogHeader>
					<DialogTitle>Settings</DialogTitle>
				</DialogHeader>

				<div className="divide-y">
					<div className="flex items-center justify-between gap-4 py-3 first:pt-0">
						<label htmlFor="weekends" className="font-medium">
							Weekends
						</label>
						<Switch
							id="weekends"
							checked={preferences.showWeekends}
							onCheckedChange={(checked) =>
								onPreferencesChange({ ...preferences, showWeekends: checked })
							}
						/>
					</div>

					<div className="flex items-center justify-between gap-4 py-3">
						<label htmlFor="time-format" className="font-medium">
							24-hour time
						</label>
						<Switch
							id="time-format"
							checked={preferences.timeFormat === '24h'}
							onCheckedChange={(checked) =>
								onPreferencesChange({ ...preferences, timeFormat: checked ? '24h' : '12h' })
							}
						/>
					</div>

					<div className="flex items-center justify-between gap-4 py-3">
						<span id="theme-label" className="font-medium">
							Theme
						</span>
						<ToggleGroup
							aria-labelledby="theme-label"
							variant="outline"
							size="sm"
							spacing={0}
							deselectable={false}
							value={[themeMode]}
							onValueChange={handleThemeChange}
						>
							{THEME_OPTIONS.map((option) => (
								<ToggleGroupItem key={option.value} value={option.value}>
									{option.label}
								</ToggleGroupItem>
							))}
						</ToggleGroup>
					</div>

					<div className="flex items-center justify-between gap-4 py-3 last:pb-0">
						<label htmlFor="animations" className="font-medium">
							Animations
						</label>
						<Switch
							id="animations"
							checked={preferences.animationsEnabled}
							onCheckedChange={(checked) =>
								onPreferencesChange({ ...preferences, animationsEnabled: checked })
							}
						/>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}

export default SettingsDialog;
