import { describe, expect, it } from 'vitest';
import { filterSubjects } from './search';

const subjects = [
	{ code: 'ABUS', label: 'Agricultural Business' },
	{ code: 'AGRI', label: 'Agriculture' },
	{ code: 'BIOL', label: 'Biological Sciences' },
	{ code: 'CHEM', label: 'Chemistry' },
	{ code: 'CHST', label: 'Chicano/a/x Studies' },
	{ code: 'CMST', label: 'Communication Studies' },
	{ code: 'CSCI', label: 'Computer Science' },
	{ code: 'ECON', label: 'Economics' },
	{ code: 'EECE', label: 'Electrical & Computer Engineering' },
	{ code: 'MATH', label: 'Mathematics' },
	{ code: 'MECA', label: 'Mechatronic Engineering' },
	{ code: 'PHYS', label: 'Physics' },
	{ code: 'POLS', label: 'Political Science' },
	{ code: 'PSYC', label: 'Psychology' }
];

describe('subject search', () => {
	it('returns all subjects in original order when query is blank', () => {
		expect(filterSubjects(subjects, '')).toEqual(subjects);
		expect(filterSubjects(subjects, '   ')).toEqual(subjects);
	});

	it('returns only the exact subject for canonical codes, course identifiers, and pasted labels', () => {
		expect(filterSubjects(subjects, 'CSCI').map((subject) => subject.code)).toEqual(['CSCI']);
		expect(filterSubjects(subjects, 'csci').map((subject) => subject.code)).toEqual(['CSCI']);
		expect(filterSubjects(subjects, 'CSCI 101').map((subject) => subject.code)).toEqual(['CSCI']);
		expect(filterSubjects(subjects, 'CSCI101').map((subject) => subject.code)).toEqual(['CSCI']);
		expect(filterSubjects(subjects, 'MATH-120').map((subject) => subject.code)).toEqual(['MATH']);
		expect(filterSubjects(subjects, 'EECE.237A').map((subject) => subject.code)).toEqual(['EECE']);
		expect(
			filterSubjects(subjects, 'Computer Science (CSCI)').map((subject) => subject.code)
		).toEqual(['CSCI']);
		expect(
			filterSubjects(subjects, 'Electrical and Computer Engineering (EECE)').map(
				(subject) => subject.code
			)
		).toEqual(['EECE']);
	});

	it('does not treat a mismatched pasted label and code as an exact canonical match', () => {
		expect(filterSubjects(subjects, 'Mathematics (CSCI)')).toEqual([]);
	});

	it('ranks code prefix matches ahead of loose label matches', () => {
		const csMatches = filterSubjects(subjects, 'cs');
		expect(csMatches[0].code).toBe('CSCI');

		const matMatches = filterSubjects(subjects, 'mat');
		expect(matMatches[0].code).toBe('MATH');

		const bioMatches = filterSubjects(subjects, 'bio');
		expect(bioMatches[0].code).toBe('BIOL');
	});

	it('matches multi-token queries regardless of word order, punctuation, or ampersand spelling', () => {
		expect(filterSubjects(subjects, 'science computer').map((subject) => subject.code)).toEqual([
			'CSCI'
		]);
		expect(
			filterSubjects(subjects, 'electrical and computer engineering').map((subject) => subject.code)
		).toEqual(['EECE']);
		expect(
			filterSubjects(subjects, 'electrical & computer').map((subject) => subject.code)
		).toEqual(['EECE']);
		expect(filterSubjects(subjects, 'comp-sci').map((subject) => subject.code)).toEqual(['CSCI']);
		expect(
			filterSubjects(subjects, '  computer   science  ').map((subject) => subject.code)
		).toEqual(['CSCI']);
		expect(filterSubjects(subjects, 'chicano/a/x').map((subject) => subject.code)).toEqual([
			'CHST'
		]);
	});

	it('matches aliases including mechatronics, communications, and political science', () => {
		expect(filterSubjects(subjects, 'mechatronics')[0].code).toBe('MECA');
		expect(filterSubjects(subjects, 'communications')[0].code).toBe('CMST');
		expect(filterSubjects(subjects, 'polisci')[0].code).toBe('POLS');
		expect(filterSubjects(subjects, 'politics')[0].code).toBe('POLS');
		expect(filterSubjects(subjects, 'ag business')[0].code).toBe('ABUS');
		expect(filterSubjects(subjects, 'psych')[0].code).toBe('PSYC');
	});

	it('strips trailing course and section numbers across aliases and subject codes', () => {
		expect(filterSubjects(subjects, 'cs 101')[0].code).toBe('CSCI');
		expect(filterSubjects(subjects, 'cs101')[0].code).toBe('CSCI');
		expect(filterSubjects(subjects, 'bio 101')[0].code).toBe('BIOL');
		expect(filterSubjects(subjects, 'psych 101')[0].code).toBe('PSYC');
		expect(filterSubjects(subjects, 'comp sci 101A')[0].code).toBe('CSCI');
		expect(filterSubjects(subjects, 'CSCI 101 02').map((subject) => subject.code)).toEqual([
			'CSCI'
		]);
		expect(filterSubjects(subjects, 'CSCI 101A-02').map((subject) => subject.code)).toEqual([
			'CSCI'
		]);
		expect(filterSubjects(subjects, '101')).toEqual([]);
		expect(filterSubjects(subjects, '101 02')).toEqual([]);
	});

	it('returns an empty list when no subject matches or query is punctuation only', () => {
		expect(filterSubjects(subjects, 'zzzz')).toEqual([]);
		expect(filterSubjects(subjects, '---')).toEqual([]);
	});
});
