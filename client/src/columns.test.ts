import { describe, expect, test } from 'vitest';
import { columnGroup, getColumn, isFixedOrderColumn, isPlannedColumn, sortByLegalDeadline } from './columns.js';

describe('getColumn', () => {
  test('an unconfirmed story (not selected) sits in the backlog column of its own group', () => {
    expect(getColumn({ selected: false, group: 'legislacao' })).toBe('backlog-legislacao');
    expect(getColumn({ selected: false, group: 'melhoria' })).toBe('backlog-melhoria');
  });

  test('a confirmed story (selected) sits in the planejado column of its own group', () => {
    expect(getColumn({ selected: true, group: 'legislacao' })).toBe('planejado-legislacao');
    expect(getColumn({ selected: true, group: 'melhoria' })).toBe('planejado-melhoria');
  });
});

describe('columnGroup / isPlannedColumn / isFixedOrderColumn', () => {
  test('derives the group and stage from the column name', () => {
    expect(columnGroup('backlog-legislacao')).toBe('legislacao');
    expect(columnGroup('planejado-melhoria')).toBe('melhoria');
    expect(isPlannedColumn('planejado-legislacao')).toBe(true);
    expect(isPlannedColumn('backlog-melhoria')).toBe(false);
  });

  test('only the legislacao columns have a fixed (date-based) order', () => {
    expect(isFixedOrderColumn('backlog-legislacao')).toBe(true);
    expect(isFixedOrderColumn('planejado-legislacao')).toBe(true);
    expect(isFixedOrderColumn('backlog-melhoria')).toBe(false);
    expect(isFixedOrderColumn('planejado-melhoria')).toBe(false);
  });
});

describe('sortByLegalDeadline', () => {
  test('orders items by the nearest deadline first', () => {
    const items = [
      { key: 'A', legalDeadline: '2026-12-22' },
      { key: 'B', legalDeadline: '2026-12-01' },
      { key: 'C', legalDeadline: '2027-01-04' },
    ];
    expect(sortByLegalDeadline(items).map((i) => i.key)).toEqual(['B', 'A', 'C']);
  });

  test('puts items with no deadline at the end, in their original relative order', () => {
    const items = [
      { key: 'A', legalDeadline: null },
      { key: 'B', legalDeadline: '2026-12-01' },
      { key: 'C', legalDeadline: null },
    ];
    expect(sortByLegalDeadline(items).map((i) => i.key)).toEqual(['B', 'A', 'C']);
  });

  test('does not mutate the input array', () => {
    const items = [
      { key: 'A', legalDeadline: '2026-12-22' },
      { key: 'B', legalDeadline: '2026-12-01' },
    ];
    const original = [...items];
    sortByLegalDeadline(items);
    expect(items).toEqual(original);
  });
});
