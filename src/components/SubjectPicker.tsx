import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useShortcutHint } from '@ui-sdk/react/shortcuts';
import { cn } from 'cn';
import { Effect, Exit } from 'effect';
import { CheckIcon, ChevronsUpDownIcon, Link2Icon, XIcon } from 'lucide-react';
import type { SubjectSchedule } from '../domain/schedule';
import { buildShareUrl, copyTextToClipboard } from '../effects/storage';
import { ChunkErrorBoundary } from './ChunkErrorBoundary';
import { Badge } from './ui/badge';
import { Button, buttonVariants } from './ui/button';
import { Kbd } from './ui/kbd';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';

const loadSubjectCommandMenu = () => import('./SubjectCommandMenu');
const SubjectCommandMenu = lazy(loadSubjectCommandMenu);

export interface SubjectPickerProps {
	readonly subjects: readonly SubjectSchedule[];
	readonly selectedCodes: readonly string[];
	readonly open: boolean;
	readonly onOpenChange: (open: boolean) => void;
	readonly onToggleSubject: (code: string) => void;
	readonly onClearAll: () => void;
	readonly triggerRef: React.RefObject<HTMLButtonElement | null>;
	readonly inputRef: React.RefObject<HTMLInputElement | null>;
}

const COPIED_RESET_MS = 2000;

type CopyStatus = 'idle' | 'copied' | 'failed';

export function SubjectPicker({
	subjects,
	selectedCodes,
	open,
	onOpenChange,
	onToggleSubject,
	onClearAll,
	triggerRef,
	inputRef
}: SubjectPickerProps) {
	const [query, setQuery] = useState('');
	const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');
	const { text: shortcutLabel } = useShortcutHint('mod+k');

	const selectedSet = useMemo(() => new Set(selectedCodes), [selectedCodes]);
	const selectedSubjects = useMemo(
		() => subjects.filter(({ code }) => selectedSet.has(code)),
		[subjects, selectedSet]
	);

	useEffect(() => {
		if (copyStatus === 'idle') return;
		const timer = window.setTimeout(() => setCopyStatus('idle'), COPIED_RESET_MS);
		return () => window.clearTimeout(timer);
	}, [copyStatus]);

	function handleOpenChange(nextOpen: boolean) {
		if (!nextOpen) {
			setQuery('');
		}
		onOpenChange(nextOpen);
	}

	function handlePrefetchMenu() {
		void loadSubjectCommandMenu().catch(() => undefined);
	}

	function handleCopyLink() {
		const shareUrl = buildShareUrl(window.location.href, selectedCodes);
		void Effect.runPromiseExit(copyTextToClipboard(shareUrl)).then((exit) => {
			setCopyStatus(Exit.isSuccess(exit) ? 'copied' : 'failed');
		});
	}

	function handleClearAll() {
		setQuery('');
		setCopyStatus('idle');
		onClearAll();
		queueMicrotask(() => triggerRef.current?.focus());
	}

	return (
		<section
			aria-labelledby="subjects-label"
			className="flex max-w-3xl flex-col gap-3 rounded-lg border bg-card p-3"
		>
			<div className="flex w-full flex-col gap-1.5">
				<span id="subjects-label" className="text-sm font-medium">
					Subjects
				</span>
				<Popover open={open} onOpenChange={handleOpenChange}>
					<PopoverTrigger
						ref={triggerRef}
						aria-labelledby="subjects-label"
						aria-expanded={open}
						onPointerEnter={handlePrefetchMenu}
						onFocus={handlePrefetchMenu}
						className={cn(
							buttonVariants({ variant: 'outline' }),
							'w-full justify-between font-normal'
						)}
					>
						<span>
							{selectedCodes.length > 0 ? `${selectedCodes.length} selected` : 'Select subjects'}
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
			</div>

			{selectedSubjects.length > 0 && (
				<div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
					{/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- chip list is a non-form group of removable badges */}
					<div role="group" className="flex flex-wrap gap-2" aria-label="Selected subjects">
						{selectedSubjects.map((subject) => (
							<Badge key={subject.code} variant="secondary" className="chip-enter h-7 gap-1 pl-2.5">
								{subject.label} ({subject.code})
								<button
									type="button"
									className="-mr-1 inline-flex size-6 items-center justify-center rounded-full outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
									onClick={() => onToggleSubject(subject.code)}
									aria-label={`Remove ${subject.label}`}
								>
									<XIcon className="size-3" aria-hidden="true" />
								</button>
							</Badge>
						))}
					</div>
					<div className="flex shrink-0 items-center gap-2 self-end sm:self-start">
						<Button
							variant="outline"
							size="sm"
							onClick={handleCopyLink}
							className="min-w-30 justify-center"
						>
							{copyStatus === 'copied' ? (
								<>
									<CheckIcon className="size-3.5" aria-hidden="true" />
									Copied
								</>
							) : copyStatus === 'failed' ? (
								<>
									<XIcon className="size-3.5" aria-hidden="true" />
									Copy failed
								</>
							) : (
								<>
									<Link2Icon className="size-3.5" aria-hidden="true" />
									Copy link
								</>
							)}
						</Button>
						<Button variant="outline" size="sm" onClick={handleClearAll}>
							Clear all
						</Button>
						<output aria-live="polite" className="sr-only">
							{copyStatus === 'copied'
								? 'Share link copied to clipboard.'
								: copyStatus === 'failed'
									? 'Could not copy share link.'
									: ''}
						</output>
					</div>
				</div>
			)}
		</section>
	);
}
