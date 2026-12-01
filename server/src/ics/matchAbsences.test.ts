import { describe, expect, test } from 'vitest';
import { eventMatchesMember, memberAbsenceByDate } from './matchAbsences.js';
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
