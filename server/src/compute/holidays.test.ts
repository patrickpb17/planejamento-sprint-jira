import { describe, expect, test } from 'vitest';
import { nationalHolidays, criciumaHolidays, holidaysBetween } from './holidays.js';

describe('nationalHolidays', () => {
  test('includes the fixed-date national holidays', () => {
    const holidays = nationalHolidays(2026);
    expect(holidays).toContain('2026-01-01');
    expect(holidays).toContain('2026-04-21');
    expect(holidays).toContain('2026-05-01');
    expect(holidays).toContain('2026-09-07');
    expect(holidays).toContain('2026-10-12');
    expect(holidays).toContain('2026-11-02');
    expect(holidays).toContain('2026-11-15');
    expect(holidays).toContain('2026-12-25');
  });

  test('computes the Easter-based movable holidays correctly for known years', () => {
    // Datas de Páscoa conhecidas: 2024-03-31, 2025-04-20, 2026-04-05, 2027-03-28.
    expect(nationalHolidays(2025)).toEqual(
      expect.arrayContaining([
        '2025-03-03', // Carnaval segunda (47 dias antes de 20/04)
        '2025-03-04', // Carnaval terça
        '2025-04-18', // Sexta-feira Santa
        '2025-06-19', // Corpus Christi (60 dias depois)
      ]),
    );
    expect(nationalHolidays(2026)).toEqual(
      expect.arrayContaining(['2026-02-16', '2026-02-17', '2026-04-03', '2026-06-04']),
    );
  });
});

describe('criciumaHolidays', () => {
  test('includes the city anniversary and Santa Bárbara (padroeira dos mineiros)', () => {
    expect(criciumaHolidays(2026)).toEqual(['2026-01-06', '2026-12-04']);
  });
});

describe('holidaysBetween', () => {
  test('covers holidays from every year spanned by the range, including a year turnover', () => {
    const holidays = holidaysBetween('2026-12-20', '2027-01-10');
    expect(holidays.has('2026-12-25')).toBe(true);
    expect(holidays.has('2027-01-01')).toBe(true);
    expect(holidays.has('2027-01-06')).toBe(true); // Criciúma, já no ano seguinte
  });

  test('a range within a single year covers that whole year’s holidays (not just the month)', () => {
    const holidays = holidaysBetween('2026-03-01', '2026-03-31');
    expect(holidays.has('2026-01-01')).toBe(true);
    expect(holidays.has('2027-01-01')).toBe(false);
  });
});
