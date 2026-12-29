import { describe, expect, test } from 'vitest';
import { distinctMatchingNames, eventMatchesMember, memberAbsenceByDate } from './matchAbsences.js';
import type { IcsEvent } from './icsEvent.js';

describe('eventMatchesMember', () => {
  test('matches a first name against a full-name summary, accent/case-insensitive', () => {
    expect(eventMatchesMember({ summary: '[Férias] Murilo Fernandes Pavanati' }, 'Murilo')).toBe(true);
    expect(eventMatchesMember({ summary: '[FÉRIAS] GABRIELA CAMILO SERAFIM' }, 'gabriela')).toBe(true);
  });

  test('requires every word of a two-word member name', () => {
    expect(eventMatchesMember({ summary: '[Férias] Rafael Pauli' }, 'Rafael Pauli')).toBe(true);
    expect(eventMatchesMember({ summary: '[Férias] Rafael Silva' }, 'Rafael Pauli')).toBe(false);
  });

  test('does not match a different name that merely shares a substring', () => {
    expect(eventMatchesMember({ summary: '[Férias] Mariana Costa' }, 'Ana')).toBe(false);
  });
});

describe('distinctMatchingNames', () => {
  test('returns the one full name behind a first-name match', () => {
    const events: IcsEvent[] = [{ summary: '[Férias] Paulo Henrique Teixeira', start: '2027-01-11', end: '2027-01-27' }];
    expect(distinctMatchingNames(events, 'Paulo')).toEqual(['Paulo Henrique Teixeira']);
  });

  test('returns every distinct person a short name collides with', () => {
    const events: IcsEvent[] = [
      { summary: '[Férias] Paulo Henrique Teixeira', start: '2027-01-11', end: '2027-01-27' },
      { summary: '[Férias] Paulo Borges', start: '2027-02-01', end: '2027-02-10' },
    ];
    expect(distinctMatchingNames(events, 'Paulo')).toEqual(['Paulo Henrique Teixeira', 'Paulo Borges']);
  });

  test('does not duplicate repeated events for the same person (e.g. more than one leave period)', () => {
    const events: IcsEvent[] = [
      { summary: '[Férias] Gustavo Junior Vieira', start: '2026-12-21', end: '2027-01-06' },
      { summary: '[FÉRIAS] Gustavo Junior Vieira', start: '2027-02-01', end: '2027-02-08' },
    ];
    expect(distinctMatchingNames(events, 'Gustavo')).toEqual(['Gustavo Junior Vieira']);
  });

  test('returns an empty list when nothing matches', () => {
    const events: IcsEvent[] = [{ summary: '[Férias] Mariana Costa', start: '2027-01-01', end: '2027-01-10' }];
    expect(distinctMatchingNames(events, 'Paulo')).toEqual([]);
  });
});

describe('memberAbsenceByDate', () => {
  const events: IcsEvent[] = [{ summary: '[Férias] Wesley Ricardo de Souza', start: '2027-01-07', end: '2027-01-22' }];

  test('marks a date inside the event range (start inclusive, end exclusive) as absent', () => {
    const dates = ['2027-01-06', '2027-01-07', '2027-01-21', '2027-01-22'];
    expect(memberAbsenceByDate(events, 'Wesley', dates)).toEqual([false, true, true, false]);
  });

  test('a member with no matching event is never marked absent', () => {
    const dates = ['2027-01-07', '2027-01-08'];
    expect(memberAbsenceByDate(events, 'Gustavo', dates)).toEqual([false, false]);
  });
});
