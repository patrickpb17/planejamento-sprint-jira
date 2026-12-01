import type { IcsEvent } from './icsEvent.js';

/** Remove acentos e caixa, pra comparar nomes sem depender de acentuação exata. */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

function wordsOf(text: string): string[] {
  return normalize(text)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/** O nome do membro bate com o evento quando toda palavra do nome aparece entre as palavras do
 * SUMMARY (ex.: membro "Murilo" bate com "[Férias] Murilo Fernandes Pavanati"; membro "Rafael
 * Pauli" exige as duas palavras). */
export function eventMatchesMember(event: Pick<IcsEvent, 'summary'>, memberName: string): boolean {
  const memberWords = wordsOf(memberName);
  if (memberWords.length === 0) return false;
  const summaryWords = new Set(wordsOf(event.summary));
  return memberWords.every((word) => summaryWords.has(word));
}

/** Para uma data (YYYY-MM-DD), diz se ela cai dentro de um evento — início inclusivo, fim
 * exclusivo, como nos eventos de dia inteiro do Google Calendar. */
function dateWithinEvent(date: string, event: Pick<IcsEvent, 'start' | 'end'>): boolean {
  return date >= event.start && date < event.end;
}

/**
 * Pra cada dia em `dates`, diz se o membro está ausente segundo algum evento do calendário —
 * usado pra pré-marcar a grade de presença a partir do calendário de ausências, em vez de marcar
 * um por um manualmente.
 */
export function memberAbsenceByDate(events: IcsEvent[], memberName: string, dates: string[]): boolean[] {
  const memberEvents = events.filter((event) => eventMatchesMember(event, memberName));
  return dates.map((date) => memberEvents.some((event) => dateWithinEvent(date, event)));
}
