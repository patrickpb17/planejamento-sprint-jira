import { describe, expect, test } from 'vitest';
import { buildRoster } from './buildRoster.js';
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
});
