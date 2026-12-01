import { describe, expect, test } from 'vitest';
import { workingDaysInRange } from './workingDays.js';

describe('workingDaysInRange', () => {
  test('lists only Monday-to-Friday dates, skipping weekends', () => {
    // 13/01/2026 é uma terça-feira, 16/01/2026 é sexta — sem feriado nesse intervalo.
    expect(workingDaysInRange('2026-01-13', '2026-01-16')).toEqual(['2026-01-13', '2026-01-14', '2026-01-15', '2026-01-16']);
  });

  test('also skips holidays that fall on a weekday', () => {
    // 06/01/2026 (terça) é feriado municipal de Criciúma (aniversário da cidade).
    const days = workingDaysInRange('2026-01-05', '2026-01-09');
    expect(days).toEqual(['2026-01-05', '2026-01-07', '2026-01-08', '2026-01-09']);
  });

  test('both the start and the end date are inclusive', () => {
    const days = workingDaysInRange('2026-01-05', '2026-02-01');
    expect(days[0]).toBe('2026-01-05');
    expect(days).not.toContain('2026-01-06'); // feriado de Criciúma
    expect(days[days.length - 1]).toBe('2026-01-30'); // 01/02/2026 é domingo, não entra
  });

  test('an end date that is not an exact number of weeks after the start still works', () => {
    // 07/01/2026 (quarta) a 12/01/2026 (segunda): 6 dias corridos, 4 dias úteis, sem feriado.
    expect(workingDaysInRange('2026-01-07', '2026-01-12')).toEqual(['2026-01-07', '2026-01-08', '2026-01-09', '2026-01-12']);
  });

  test('an end date before the start date yields no working days', () => {
    expect(workingDaysInRange('2026-01-10', '2026-01-05')).toEqual([]);
  });
});
