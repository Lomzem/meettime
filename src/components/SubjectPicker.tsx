import { lazy, Suspense, useMemo, useState } from 'react';
import { useShortcutHint } from '@ui-sdk/react/shortcuts';
import { cn } from 'cn';
import { ChevronsUpDownIcon, XIcon } from 'lucide-react';
import type { CourseLevel, SubjectSchedule } from '../domain/schedule';
import { ChunkErrorBoundary } from './ChunkErrorBoundary';
import { LevelFilter } from './LevelFilter';
import { Badge } from './ui/badge';
import { Button, buttonVariants } from './ui/button';
import { Kbd } from './ui/kbd';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';

const loadSubjectCommandMenu = () => import('./SubjectCommandMenu');
const SubjectCommandMenu = lazy(loadSubjectCommandMenu);

export interface SubjectPickerProps {
	readonly subjects: readonly SubjectSchedule[];
	readonly selectedCodes: readonly string[];
	readonly availableLevels: readonly CourseLevel[];
	readonly selectedLevels: readonly CourseLevel[];
	readonly open: boolean;
	readonly onOpenChange: (open: boolean) => void;
	readonly onToggleSubject: (code: string) => void;
	readonly onToggleLevel: (level: CourseLevel) => void;
	readonly onClearLevels: () => void;
	readonly onClearAll: () => void;
	readonly triggerRef: React.RefObject<HTMLButtonElement | null>;
	readonly inputRef: React.RefObject<HTMLInputElement | null>;
}

export function SubjectPicker({
	subjects,
	selectedCodes,
	availableLevels,
	selectedLevels,
	open,
	onOpenChange,
	onToggleSubject,
	onToggleLevel,
	onClearLevels,
	onClearAll,
	triggerRef,
	inputRef
}: SubjectPickerProps) {
	const [query, setQuery] = useState('');
	const { text: shortcutLabel } = useShortcutHint('mod+k');

	const selectedSet = useMemo(() => new Set(selectedCodes), [selectedCodes]);
	const selectedSubjects = useMemo(
		() => subjects.filter(({ code }) => selectedSet.has(code)),
		[subjects, selectedSet]
	);

	function handleOpenChange(nextOpen: boolean) {
		if (!nextOpen) {
			setQuery('');
		}
		onOpenChange(nextOpen);
	}

	function handlePrefetchMenu() {
		void loadSubjectCommandMenu().catch(() => undefined);
	}

	function handleClearAll() {
		setQuery('');
		onClearAll();
		queueMicrotask(() => triggerRef.current?.focus());
	}

	return (
		<section className="flex flex-col gap-3 rounded-lg border bg-card p-3">
			<Popover open={open} onOpenChange={handleOpenChange}>
				<PopoverTrigger
					ref={triggerRef}
					aria-expanded={open}
					onPointerEnter={handlePrefetchMenu}
					onFocus={handlePrefetchMenu}
					className={cn(
						buttonVariants({ variant: 'outline' }),
						'w-full justify-between font-normal'
					)}
				>
					<span className="flex items-center gap-2">
						<span>Subjects</span>
						{selectedCodes.length > 0 && (
							<Badge variant="secondary" className="tabular-nums">
								{selectedCodes.length}
							</Badge>
						)}
					</span>
					<span className="flex items-center gap-2">
						<Kbd className="hidden md:inline-flex" aria-hidden="true">
							{shortcutLabel}
						</Kbd>
						<ChevronsUpDownIcon className="size-4 text-muted-foreground" aria-hidden="true" />
					</span>
				</PopoverTrigger>
				<PopoverContent
					align="start"
					initialFocus={() => inputRef.current}
					finalFocus="trigger"
					className="w-(--anchor-width) gap-0 p-0"
				>
					<ChunkErrorBoundary className="m-2">
						<Suspense
							fallback={
								<div className="flex h-[345px] items-center justify-center text-sm text-muted-foreground">
									Loading…
								</div>
							}
						>
							<SubjectCommandMenu
								subjects={subjects}
								selectedSet={selectedSet}
								query={query}
								onQueryChange={setQuery}
								onToggleSubject={onToggleSubject}
								inputRef={inputRef}
							/>
						</Suspense>
					</ChunkErrorBoundary>
				</PopoverContent>
			</Popover>

			{selectedSubjects.length > 0 && (
				<div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
					{/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- chip list is a non-form group of removable badges */}
					<div role="group" className="flex min-w-0 flex-wrap gap-2" aria-label="Selected subjects">
						{selectedSubjects.map((subject) => (
							<Badge
								key={subject.code}
								variant="secondary"
								className="chip-enter h-9 max-w-full gap-1 pl-2.5 sm:h-7"
							>
								<span className="truncate">
									{subject.label} ({subject.code})
								</span>
								<button
									type="button"
									className="-mr-1 inline-flex size-7 shrink-0 items-center justify-center rounded-full outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
									onClick={() => onToggleSubject(subject.code)}
									aria-label={`Remove ${subject.label}`}
								>
									<XIcon className="size-3" aria-hidden="true" />
								</button>
							</Badge>
						))}
					</div>
					<Button
						variant="outline"
						size="sm"
						aria-label="Clear selected subjects"
						onClick={handleClearAll}
						className="shrink-0 self-end sm:self-start"
					>
						Clear
					</Button>
				</div>
			)}

			<LevelFilter
				hasSelectedSubjects={selectedSubjects.length > 0}
				availableLevels={availableLevels}
				selectedLevels={selectedLevels}
				onToggleLevel={onToggleLevel}
				onClearLevels={onClearLevels}
				fallbackFocusRef={triggerRef}
			/>
		</section>
	);
}
