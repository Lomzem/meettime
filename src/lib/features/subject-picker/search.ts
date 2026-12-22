import { fuzzyScore } from '@ui-sdk/core/text-match';
import type { SubjectSchedule } from '$lib/features/schedule';

export const SUBJECT_ALIASES: Readonly<Record<string, readonly string[]>> = {
	ABUS: ['ag business'],
	AGRI: ['ag', 'agriculture'],
	BIOL: ['bio', 'biology'],
	CHEM: ['chem', 'chemistry'],
	CSCI: ['cs', 'comp sci', 'computer science'],
	EECE: ['electrical engineering', 'computer engineering'],
	MATH: ['math', 'mathematics'],
	PHYS: ['physics'],
	PSYC: ['psych', 'psychology']
};

export type SearchableSubject = Pick<SubjectSchedule, 'code' | 'label'>;

export function scoreSubject(subject: SearchableSubject, query: string): number {
	const trimmed = query.trim();
	if (!trimmed) return 1;

	let best = Math.max(fuzzyScore(subject.label, trimmed), fuzzyScore(subject.code, trimmed) * 0.98);

	const aliases = SUBJECT_ALIASES[subject.code] ?? [];
	for (const alias of aliases) {
		best = Math.max(best, fuzzyScore(alias, trimmed) * 0.95);
	}

	return best;
}

export function filterSubjects<T extends SearchableSubject>(
	subjects: readonly T[],
	query: string
): T[] {
	const trimmed = query.trim();
	if (!trimmed) return [...subjects];

	return subjects
		.map((subject, index) => ({ subject, index, score: scoreSubject(subject, trimmed) }))
		.filter(({ score }) => score > 0)
		.sort((left, right) => right.score - left.score || left.index - right.index)
		.map(({ subject }) => subject);
}
