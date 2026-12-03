import { describe, expect, test } from 'vitest';
import { computeTotals } from './totals.js';
import type { BacklogItem } from './types.js';

function item(overrides: Partial<BacklogItem> & { key: string }): BacklogItem {
  return {
    url: `https://example/${overrides.key}`,
    summary: 'Story',
    status: 'Novo',
    statusCategory: 'Pendências',
    storyPoints: null,
    legalRequirement: null,
    legalDeadline: null,
    labels: [],
    reporter: null,
    assignee: null,
    group: 'melhoria',
    priorityOrder: 0,
    selected: false,
    sprintId: '1',
    sprintName: 'Sprint 1',
    fromProductBacklog: false,
    ...overrides,
  };
}

describe('computeTotals', () => {
  test('sums PF per group from storyPoints, ignoring unestimated stories', () => {
    const totals = computeTotals(
      [
        item({ key: 'A-1', group: 'legislacao', storyPoints: 5 }),
        item({ key: 'A-2', group: 'legislacao', storyPoints: null }),
        item({ key: 'A-3', group: 'melhoria', storyPoints: 3 }),
      ],
      4,
    );

    expect(totals.totalStories).toBe(3);
    expect(totals.estimatedStories).toBe(2);
    expect(totals.totalPf).toBe(8);
    expect(totals.byGroup.legislacao).toEqual({ count: 2, estimatedCount: 1, totalPf: 5 });
    expect(totals.byGroup.melhoria).toEqual({ count: 1, estimatedCount: 1, totalPf: 3 });
  });

  test('computes plan totals (count, PF, hours) from selected items and hoursPerPf', () => {
    const totals = computeTotals(
      [
        item({ key: 'A-1', storyPoints: 5, selected: true }),
        item({ key: 'A-2', storyPoints: 3, selected: true }),
        item({ key: 'A-3', storyPoints: 10, selected: false }),
      ],
      4,
    );

    expect(totals.plan).toEqual({ count: 2, totalPf: 8, totalHours: 32 });
  });

  test('recomputes plan hours immediately when hoursPerPf changes', () => {
    const items = [item({ key: 'A-1', storyPoints: 5, selected: true })];
    expect(computeTotals(items, 4).plan.totalHours).toBe(20);
    expect(computeTotals(items, 6).plan.totalHours).toBe(30);
  });
});
