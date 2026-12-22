import { useEffect, useMemo } from 'react';
import { XIcon } from 'lucide-react';
import type { SubjectSchedule } from '../domain/schedule';
import { filterSubjects } from '../domain/search';
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from './ui/command';

export interface SubjectCommandMenuProps {
	readonly subjects: readonly SubjectSchedule[];
	readonly selectedSet: ReadonlySet<string>;
	readonly query: string;
	readonly onQueryChange: (query: string) => void;
	readonly onToggleSubject: (code: string) => void;
	readonly inputRef: React.RefObject<HTMLInputElement | null>;
}

export function SubjectCommandMenu({
	subjects,
	selectedSet,
	query,
	onQueryChange,
	onToggleSubject,
	inputRef
}: SubjectCommandMenuProps) {
	const filteredSubjects = useMemo(() => filterSubjects(subjects, query), [subjects, query]);

	useEffect(() => {
		inputRef.current?.focus();
	}, [inputRef]);

	function handleClearQuery() {
		inputRef.current?.focus();
		onQueryChange('');
	}

	const clearSearchButton =
		query.length > 0 ? (
			<button
				type="button"
				aria-label="Clear subject search"
				onClick={handleClearQuery}
				className="inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
			>
				<XIcon className="size-3.5" aria-hidden="true" />
			</button>
		) : null;

	return (
		<Command
			filter={false}
			loop
			query={query}
			onQueryChange={(nextQuery) => onQueryChange(nextQuery)}
			onAction={(value) => onToggleSubject(value)}
		>
			<CommandInput
				ref={inputRef}
				placeholder="Search subjects…"
				aria-label="Search subjects"
				endAdornment={clearSearchButton}
			/>
			<CommandList id="subject-picker-list" aria-multiselectable="true" aria-label="Subjects">
				{filteredSubjects.length === 0 ? (
					<div className="py-6 text-center text-sm text-muted-foreground">No subjects found.</div>
				) : (
					<CommandGroup>
						{filteredSubjects.map((subject) => (
							<CommandItem
								key={subject.code}
								value={subject.code}
								checked={selectedSet.has(subject.code)}
							>
								<span>{subject.label}</span>
								<span className="text-muted-foreground">({subject.code})</span>
							</CommandItem>
						))}
					</CommandGroup>
				)}
			</CommandList>
		</Command>
	);
}

export default SubjectCommandMenu;
