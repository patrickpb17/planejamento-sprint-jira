import { memberAbsenceByDate } from '../ics/matchAbsences.js';
import type { IcsEvent } from '../ics/icsEvent.js';
import type { CapacityMember } from '../compute/teamCapacity.js';
import { overrideKey } from './capacityOverridesStore.js';

/**
 * Resolve, pra cada pessoa e cada dia, se ela está disponível: por padrão sim, a não ser que o
 * calendário de ausências diga que não — e um ajuste manual (override) sempre vence sobre os dois.
 */
export function buildRoster(
  role: 'coding' | 'testing',
  members: string[],
  dates: string[],
  absenceEvents: IcsEvent[],
  overrides: Record<string, boolean>,
): CapacityMember[] {
  return members.map((name) => {
    const absentByCalendar = memberAbsenceByDate(absenceEvents, name, dates);
    const days = dates.map((date, index) => {
      const key = overrideKey(role, name, date);
      if (key in overrides) return overrides[key]!;
      return !absentByCalendar[index];
    });
    return { name, days };
  });
}
