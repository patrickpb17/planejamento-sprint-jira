import { describe, expect, test } from 'vitest';
import { buildBacklog, type BuildBacklogInput } from './backlogTotals.js';
import type { RawBacklogStory } from '../jira/fetchBacklog.js';

function story(overrides: Partial<RawBacklogStory> & { key: string }): RawBacklogStory {
  return {
    url: `https://desenv.betha.com.br/browse/${overrides.key}`,
    summary: `Story ${overrides.key}`,
    status: 'Novo',
    statusCategory: 'Pendências',
    storyPoints: null,
    legalRequirement: null,
    legalDeadline: null,
    labels: [],
    reporter: null,
    assignee: null,
    sprintId: '1',
    sprintName: 'Sprint 1',
    sprintStartDate: '2026-01-01',
    ...overrides,
  };
}

function input(overrides: Partial<BuildBacklogInput> = {}): BuildBacklogInput {
  return { savedOrder: undefined, selectedKeys: [], hoursPerPf: 4, productBacklogExtraKeys: new Set(), ...overrides };
}

describe('buildBacklog', () => {
  test('classifies a story with a legal requirement as "legislacao" and the rest as "melhoria"', () => {
    const { items } = buildBacklog(
      [story({ key: 'A-1', legalRequirement: 'e-SFINGE', storyPoints: 5 }), story({ key: 'A-2', storyPoints: 3 })],
      input(),
    );

    expect(items.find((i) => i.key === 'A-1')?.group).toBe('legislacao');
    expect(items.find((i) => i.key === 'A-2')?.group).toBe('melhoria');
  });

  test('sums PF only from estimated stories and counts unestimated ones separately', () => {
    const { totals } = buildBacklog(
      [
        story({ key: 'A-1', legalRequirement: 'e-SFINGE', storyPoints: 5 }),
        story({ key: 'A-2', legalRequirement: 'e-SFINGE', storyPoints: null }),
        story({ key: 'A-3', storyPoints: 3 }),
      ],
      input(),
    );

    expect(totals.totalStories).toBe(3);
    expect(totals.estimatedStories).toBe(2);
    expect(totals.totalPf).toBe(8);
    expect(totals.byGroup.legislacao).toEqual({ count: 2, estimatedCount: 1, totalPf: 5 });
    expect(totals.byGroup.melhoria).toEqual({ count: 1, estimatedCount: 1, totalPf: 3 });
  });

  test('orders items by the saved priority order and numbers priorityOrder from 0', () => {
    const { items } = buildBacklog(
      [story({ key: 'A-1' }), story({ key: 'A-2' }), story({ key: 'A-3' })],
      input({ savedOrder: ['A-3', 'A-1', 'A-2'] }),
    );

    expect(items.map((i) => i.key)).toEqual(['A-3', 'A-1', 'A-2']);
    expect(items.map((i) => i.priorityOrder)).toEqual([0, 1, 2]);
  });

  test('carries the origin sprint id/name through to each item, for a unified multi-sprint backlog', () => {
    const { items } = buildBacklog(
      [
        story({ key: 'A-1', sprintId: '10', sprintName: 'Compras' }),
        story({ key: 'A-2', sprintId: '20', sprintName: 'Frotas' }),
      ],
      input(),
    );

    expect(items.find((i) => i.key === 'A-1')).toMatchObject({ sprintId: '10', sprintName: 'Compras' });
    expect(items.find((i) => i.key === 'A-2')).toMatchObject({ sprintId: '20', sprintName: 'Frotas' });
  });

  test('computes the selected-plan totals (count, PF and hours) from selected stories only', () => {
    const { totals } = buildBacklog(
      [story({ key: 'A-1', storyPoints: 5 }), story({ key: 'A-2', storyPoints: 3 }), story({ key: 'A-3', storyPoints: 10 })],
      input({ selectedKeys: ['A-1', 'A-2'], hoursPerPf: 4 }),
    );

    expect(totals.plan).toEqual({ count: 2, totalPf: 8, totalHours: 32 });
  });

  test('a selected story without any PF does not count towards the plan PF/hours, but still counts', () => {
    const { totals } = buildBacklog([story({ key: 'A-1', storyPoints: null })], input({ selectedKeys: ['A-1'], hoursPerPf: 4 }));

    expect(totals.plan).toEqual({ count: 1, totalPf: 0, totalHours: 0 });
  });

  test('marks fromProductBacklog only for stories brought in via the product backlog', () => {
    const { items } = buildBacklog(
      [story({ key: 'A-1' }), story({ key: 'A-2' })],
      input({ productBacklogExtraKeys: new Set(['A-1']) }),
    );

    expect(items.find((i) => i.key === 'A-1')?.fromProductBacklog).toBe(true);
    expect(items.find((i) => i.key === 'A-2')?.fromProductBacklog).toBe(false);
  });
});
