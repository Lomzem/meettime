import type { SubjectSchedule } from '$lib/features/schedule';

export const SUBJECT_ALIASES: Readonly<Record<string, readonly string[]>> = {
	ABUS: ['ag business'],
	AGRI: ['ag', 'agriculture'],
	BIOL: ['bio', 'biology'],
	CHEM: ['chem', 'chemistry'],
	CMST: ['communications'],
	CSCI: ['cs', 'comp sci', 'computer science'],
	EECE: ['electrical engineering', 'computer engineering'],
	MATH: ['math', 'mathematics'],
	MECA: ['mechatronics'],
	PHYS: ['physics'],
	POLS: ['polisci', 'politics'],
	PSYC: ['psych', 'psychology']
};

export type SearchableSubject = Pick<SubjectSchedule, 'code' | 'label'>;

const SEPARATOR_PATTERN = /[\s\-./(),_:']+/g;
const EXACT_CODE_PATTERN = /^[a-z]{2,6}$/i;
const TRAILING_COURSE_NUMBER_PATTERN = /(?:[\s\-./]*\d+[a-z]{0,2})(?:[\s\-./]+\d+[a-z]{0,2})*$/i;
const LABELED_CODE_PATTERN = /^(.+?)\s*\(\s*([a-z]{2,6})\s*\)$/i;

function stripTrailingCourseNumbers(value: string): string {
	return value.replace(TRAILING_COURSE_NUMBER_PATTERN, '').trim();
}

function normalizeText(value: string): string {
	return value.toLowerCase().replaceAll('&', ' and ').replaceAll(SEPARATOR_PATTERN, ' ').trim();
}

function tokenize(value: string): readonly string[] {
	const normalized = normalizeText(value);
	return normalized.length > 0 ? normalized.split(' ') : [];
}

function findExactSubject<T extends SearchableSubject>(
	subjects: readonly T[],
	trimmed: string,
	cleaned: string
): T | null {
	const labeledMatch = LABELED_CODE_PATTERN.exec(trimmed);
	if (labeledMatch) {
		const target = labeledMatch[2].toUpperCase();
		const matched = subjects.find((subject) => subject.code === target);
		if (!matched) return null;

		const queryLabelTokens = tokenize(labeledMatch[1]);
		const subjectLabelTokens = tokenize(matched.label);
		const agrees =
			queryLabelTokens.length > 0 &&
			queryLabelTokens.every((token) => subjectLabelTokens.includes(token));
		return agrees ? matched : null;
	}

	if (EXACT_CODE_PATTERN.test(cleaned)) {
		const target = cleaned.toUpperCase();
		return subjects.find((subject) => subject.code === target) ?? null;
	}

	return null;
}

function bestTokenScore(queryToken: string, candidates: readonly string[]): number {
	let best = 0;
	for (const candidate of candidates) {
		if (candidate === queryToken) return 3;
		if (candidate.startsWith(queryToken)) {
			best = Math.max(best, 2);
		} else if (candidate.includes(queryToken)) {
			best = Math.max(best, 1);
		}
	}
	return best;
}

function matchTokensScore(queryTokens: readonly string[], candidates: readonly string[]): number {
	let total = 0;
	for (const queryToken of queryTokens) {
		const tokenScore = bestTokenScore(queryToken, candidates);
		if (tokenScore === 0) return 0;
		total += tokenScore;
	}
	return total;
}

function scoreSubjectTokens(
	subject: SearchableSubject,
	queryTokens: readonly string[],
	normalizedQuery: string
): number {
	const codeLower = subject.code.toLowerCase();
	if (queryTokens.length === 1 && codeLower.startsWith(queryTokens[0])) {
		return 1000 + Math.round((queryTokens[0].length / codeLower.length) * 100);
	}

	const labelNormalized = normalizeText(subject.label);
	const labelTokens = tokenize(subject.label);
	const aliases = SUBJECT_ALIASES[subject.code] ?? [];
	const aliasTokens = aliases.flatMap(tokenize);
	const combinedTokens = [codeLower, ...labelTokens, ...aliasTokens];

	const combinedScore = matchTokensScore(queryTokens, combinedTokens);
	if (combinedScore === 0) return 0;

	const labelScore = matchTokensScore(queryTokens, labelTokens);
	const startsLabelBonus = labelNormalized.startsWith(normalizedQuery) ? 50 : 0;
	const exactLabelBonus = labelNormalized === normalizedQuery ? 100 : 0;
	return combinedScore * 10 + labelScore * 5 + startsLabelBonus + exactLabelBonus;
}

export function filterSubjects<T extends SearchableSubject>(
	subjects: readonly T[],
	query: string
): T[] {
	const trimmed = query.trim();
	if (!trimmed) return [...subjects];

	const cleaned = stripTrailingCourseNumbers(trimmed);
	const exact = findExactSubject(subjects, trimmed, cleaned);
	if (exact) return [exact];
	if (!cleaned) return [];

	const normalizedQuery = normalizeText(cleaned);
	const queryTokens = tokenize(cleaned);
	if (queryTokens.length === 0) return [];

	return subjects
		.map((subject, index) => ({
			subject,
			index,
			score: scoreSubjectTokens(subject, queryTokens, normalizedQuery)
		}))
		.filter(({ score }) => score > 0)
		.sort((left, right) => right.score - left.score || left.index - right.index)
		.map(({ subject }) => subject);
}
