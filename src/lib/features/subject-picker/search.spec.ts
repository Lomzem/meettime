import { describe, expect, it } from 'vitest';
import { filterSubjects } from './search';

const subjects = [
	{ code: 'ABUS', label: 'Agricultural Business' },
	{ code: 'BIOL', label: 'Biological Sciences' },
	{ code: 'CHEM', label: 'Chemistry' },
	{ code: 'CSCI', label: 'Computer Science' },
	{ code: 'MATH', label: 'Mathematics' },
	{ code: 'PSYC', label: 'Psychology' }
];

describe('subject search', () => {
	it('returns all subjects in original order when query is blank', () => {
		expect(filterSubjects(subjects, '')).toEqual(subjects);
		expect(filterSubjects(subjects, '   ')).toEqual(subjects);
	});

	it('ranks label, code, and alias matches ahead of weaker matches', () => {
		expect(filterSubjects(subjects, 'computer')[0].code).toBe('CSCI');
		expect(filterSubjects(subjects, 'cs')[0].code).toBe('CSCI');
		expect(filterSubjects(subjects, 'comp sci')[0].code).toBe('CSCI');
		expect(filterSubjects(subjects, 'bio')[0].code).toBe('BIOL');
		expect(filterSubjects(subjects, 'ag business')[0].code).toBe('ABUS');
		expect(filterSubjects(subjects, 'MATH')[0].code).toBe('MATH');
	});

	it('returns an empty list when no subject matches', () => {
		expect(filterSubjects(subjects, 'zzzz')).toEqual([]);
	});
});
