import { describe, expect, test } from 'vitest';
import { buildRoster, findAmbiguousAbsenceMatches } from './buildRoster.js';
import { overrideKey } from './capacityOverridesStore.js';
import type { IcsEvent } from '../ics/icsEvent.js';

describe('buildRoster', () => {
  const dates = ['2027-01-11', '2027-01-12', '2027-01-13'];

  test('defaults to available when there is no calendar event and no override', () => {
    const roster = buildRoster('coding', ['Gustavo'], dates, [], {});
    expect(roster).toEqual([{ name: 'Gustavo', days: [true, true, true] }]);
  });

  test('a matching absence event marks that day as unavailable', () => {
    const events: IcsEvent[] = [{ summary: '[Férias] Gustavo Junior Vieira', start: '2027-01-12', end: '2027-01-13' }];
    const roster = buildRoster('coding', ['Gustavo'], dates, events, {});
    expect(roster).toEqual([{ name: 'Gustavo', days: [true, false, true] }]);
  });

  test('a manual override wins over the calendar, in either direction', () => {
    const events: IcsEvent[] = [{ summary: '[Férias] Gustavo Junior Vieira', start: '2027-01-12', end: '2027-01-13' }];
    const overrides = {
      [overrideKey('coding', 'Gustavo', '2027-01-12')]: true, // volta antes do previsto
      [overrideKey('coding', 'Gustavo', '2027-01-13')]: false, // saída não programada
    };
    const roster = buildRoster('coding', ['Gustavo'], dates, events, overrides);
    expect(roster).toEqual([{ name: 'Gustavo', days: [true, true, false] }]);
  });

  test('an override under a different role key does not affect this role', () => {
    const overrides = { [overrideKey('testing', 'Gustavo', '2027-01-11')]: false };
    const roster = buildRoster('coding', ['Gustavo'], dates, [], overrides);
    expect(roster[0]!.days).toEqual([true, true, true]);
  });

  describe('finalDaysDiscountPercent', () => {
    const tenDates = Array.from({ length: 10 }, (_, i) => `2027-01-${String(11 + i).padStart(2, '0')}`);

    test('with 0 (the default), no day is discounted', () => {
      const roster = buildRoster('coding', ['Gustavo'], tenDates, [], {});
      expect(roster[0]!.days).toEqual(Array(10).fill(true));
    });

    test('discounts the last N days, proportional to the percentage', () => {
      const roster = buildRoster('coding', ['Gustavo'], tenDates, [], {}, 0.2); // 20% de 10 dias = 2 dias
      expect(roster[0]!.days).toEqual([true, true, true, true, true, true, true, true, false, false]);
    });

    test('a manual override still wins over the discount, in either direction', () => {
      const overrides = {
        [overrideKey('coding', 'Gustavo', '2027-01-19')]: true, // dia descontado, mas liberado manualmente
        [overrideKey('coding', 'Gustavo', '2027-01-15')]: false, // dia normal, mas tirado manualmente
      };
      const roster = buildRoster('coding', ['Gustavo'], tenDates, [], overrides, 0.2);
      expect(roster[0]!.days).toEqual([true, true, true, true, false, true, true, true, true, false]);
    });

    test('does not affect a role the discount was not passed for (e.g. testing)', () => {
      const roster = buildRoster('testing', ['Tester'], tenDates, [], {});
      expect(roster[0]!.days).toEqual(Array(10).fill(true));
    });
  });
});

describe('findAmbiguousAbsenceMatches', () => {
  test('warns when a member name matches more than one distinct person in the calendar', () => {
    const events: IcsEvent[] = [
      { summary: '[Férias] Paulo Henrique Teixeira', start: '2027-01-11', end: '2027-01-27' },
      { summary: '[Férias] Paulo Borges', start: '2027-02-01', end: '2027-02-10' },
    ];
    expect(findAmbiguousAbsenceMatches(['Paulo'], events)).toEqual([
      { member: 'Paulo', matchedNames: ['Paulo Henrique Teixeira', 'Paulo Borges'] },
    ]);
  });

  test('does not warn when the name matches only one person, or no one', () => {
    const events: IcsEvent[] = [{ summary: '[Férias] Gustavo Junior Vieira', start: '2027-01-11', end: '2027-01-27' }];
    expect(findAmbiguousAbsenceMatches(['Gustavo', 'Paulo'], events)).toEqual([]);
  });
});
