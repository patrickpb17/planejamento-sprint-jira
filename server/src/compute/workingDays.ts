import { holidaysBetween } from './holidays.js';

/** Gera as datas úteis (segunda a sexta, sem feriados nacionais ou municipais de Criciúma) entre
 * `startDate` e `endDate` (YYYY-MM-DD), ambas inclusivas. A data fim é livre (não precisa ser um
 * número exato de semanas), pra bater com sprints que não duram exatamente 4 semanas corridas. */
export function workingDaysInRange(startDate: string, endDate: string): string[] {
  const [startYear, startMonth, startDay] = startDate.split('-').map(Number);
  const [endYear, endMonth, endDay] = endDate.split('-').map(Number);
  const cursor = new Date(Date.UTC(startYear!, startMonth! - 1, startDay));
  const end = new Date(Date.UTC(endYear!, endMonth! - 1, endDay));
  const holidays = holidaysBetween(startDate, endDate);

  const days: string[] = [];
  while (cursor <= end) {
    const weekday = cursor.getUTCDay(); // 0 = domingo, 6 = sábado
    const iso = cursor.toISOString().slice(0, 10);
    if (weekday !== 0 && weekday !== 6 && !holidays.has(iso)) days.push(iso);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}
