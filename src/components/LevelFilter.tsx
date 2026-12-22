import { useEffect, useMemo, useRef } from 'react';
import { cn } from 'cn';
import { COURSE_LEVEL_LABELS, COURSE_LEVELS, type CourseLevel } from '../domain/schedule';
import { Toggle } from './ui/toggle';

export interface LevelFilterProps {
	readonly hasSelectedSubjects: boolean;
	readonly availableLevels: readonly CourseLevel[];
	readonly selectedLevels: readonly CourseLevel[];
	readonly onToggleLevel: (level: CourseLevel) => void;
	readonly onClearLevels: () => void;
	readonly fallbackFocusRef: React.RefObject<HTMLButtonElement | null>;
}

const PILL_CLASS = 'h-10 px-3 active:translate-y-px sm:h-8 sm:px-2.5 pointer-coarse:h-11';

export function LevelFilter({
	hasSelectedSubjects,
	availableLevels,
	selectedLevels,
	onToggleLevel,
	onClearLevels,
	fallbackFocusRef
}: LevelFilterProps) {
	const allButtonRef = useRef<HTMLButtonElement | null>(null);
	const pendingFocusRestoreRef = useRef(false);

	const shouldShow =
		hasSelectedSubjects && (availableLevels.length > 1 || selectedLevels.length > 0);
	const availableSet = useMemo(() => new Set(availableLevels), [availableLevels]);
	const selectedSet = useMemo(() => new Set(selectedLevels), [selectedLevels]);
	const displayedLevels = useMemo(
		() => COURSE_LEVELS.filter((level) => availableSet.has(level) || selectedSet.has(level)),
		[availableSet, selectedSet]
	);

	useEffect(() => {
		if (!pendingFocusRestoreRef.current) return;
		pendingFocusRestoreRef.current = false;
		const target = allButtonRef.current ?? fallbackFocusRef.current;
		target?.focus();
	}, [shouldShow, selectedLevels, availableLevels, fallbackFocusRef]);

	if (!shouldShow) return null;

	return (
		// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- course level toggles are a non-form filter group
		<div role="group" aria-label="Course level" className="flex flex-wrap gap-1.5">
			<Toggle
				ref={allButtonRef}
				variant="outline"
				pressed={selectedLevels.length === 0}
				onPressedChange={() => {
					if (selectedLevels.length === 0) return;
					if (availableLevels.length <= 1) {
						pendingFocusRestoreRef.current = true;
					}
					onClearLevels();
				}}
				className={PILL_CLASS}
			>
				All
			</Toggle>
			{displayedLevels.map((level) => {
				const pressed = selectedSet.has(level);
				const absent = !availableSet.has(level);
				return (
					<Toggle
						key={level}
						variant="outline"
						pressed={pressed}
						data-absent={absent ? 'true' : undefined}
						onPressedChange={() => {
							if (
								pressed &&
								(absent || (availableLevels.length <= 1 && selectedLevels.length === 1))
							) {
								pendingFocusRestoreRef.current = true;
							}
							onToggleLevel(level);
						}}
						className={cn(
							PILL_CLASS,
							absent &&
								'border-dashed aria-pressed:border-foreground/75 aria-pressed:bg-foreground/75 aria-pressed:hover:bg-foreground/65'
						)}
					>
						{COURSE_LEVEL_LABELS[level]}
					</Toggle>
				);
			})}
		</div>
	);
}
