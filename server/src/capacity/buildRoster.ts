import { distinctMatchingNames, memberAbsenceByDate } from '../ics/matchAbsences.js';
import type { IcsEvent } from '../ics/icsEvent.js';
import type { CapacityMember } from '../compute/teamCapacity.js';
import { overrideKey } from './capacityOverridesStore.js';

export interface AmbiguousAbsenceWarning {
  member: string;
  /** Nomes completos distintos, do calendário de ausências, que bateram com esse membro. */
  matchedNames: string[];
}

/** Aponta cadastros (geralmente só o primeiro nome) que bateram com mais de uma pessoa diferente
 * no calendário de ausências sincronizado — sinal de que o nome é curto demais pra identificar com
 * segurança quem é quem, e a marcação automática de férias pode estar pegando a ausência de outra
 * pessoa de mesmo nome. */
export function findAmbiguousAbsenceMatches(members: string[], absenceEvents: IcsEvent[]): AmbiguousAbsenceWarning[] {
  const warnings: AmbiguousAbsenceWarning[] = [];
  for (const member of members) {
    const matchedNames = distinctMatchingNames(absenceEvents, member);
    if (matchedNames.length > 1) warnings.push({ member, matchedNames });
  }
  return warnings;
}

/**
 * Resolve, pra cada pessoa e cada dia, se ela está disponível: por padrão sim, a não ser que o
 * calendário de ausências diga que não, ou que o dia caia nos últimos `finalDaysDiscountPercent`
 * dias úteis do período (ex.: reservados pra fase de testes) — e um ajuste manual (override)
 * sempre vence sobre os três.
 */
export function buildRoster(
  role: 'coding' | 'testing',
  members: string[],
  dates: string[],
  absenceEvents: IcsEvent[],
  overrides: Record<string, boolean>,
  finalDaysDiscountPercent = 0,
): CapacityMember[] {
  // Índice a partir do qual um dia já conta como "descontado" — ex.: 20 dias úteis e 10% vira 18
  // (os 2 últimos dias ficam de fora).
  const discountFromIndex = dates.length - Math.round(dates.length * finalDaysDiscountPercent);

  return members.map((name) => {
    const absentByCalendar = memberAbsenceByDate(absenceEvents, name, dates);
    const days = dates.map((date, index) => {
      const key = overrideKey(role, name, date);
      if (key in overrides) return overrides[key]!;
      const discounted = finalDaysDiscountPercent > 0 && index >= discountFromIndex;
      return !absentByCalendar[index] && !discounted;
    });
    return { name, days };
  });
}
