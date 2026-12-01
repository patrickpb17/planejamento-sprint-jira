import type { BacklogGroup, BacklogItem, BacklogTotals, GroupTotals } from './types.js';

function emptyGroupTotals(): GroupTotals {
  return { count: 0, estimatedCount: 0, totalPf: 0 };
}

/** Recalcula os totais a partir dos itens em tela (seleção já aplicada localmente) — roda no
 * cliente pra atualizar os KPIs na hora, sem esperar o servidor, sempre que a pessoa marca ou
 * desmarca uma story pro plano. */
export function computeTotals(items: BacklogItem[], hoursPerPf: number): BacklogTotals {
  const totals: BacklogTotals = {
    totalStories: items.length,
    estimatedStories: 0,
    totalPf: 0,
    byGroup: { legislacao: emptyGroupTotals(), melhoria: emptyGroupTotals() },
    plan: { count: 0, totalPf: 0, totalHours: 0 },
  };

  const byGroup: Record<BacklogGroup, GroupTotals> = totals.byGroup;
  for (const item of items) {
    const groupTotals = byGroup[item.group];
    groupTotals.count += 1;
    if (item.storyPoints !== null) {
      groupTotals.estimatedCount += 1;
      groupTotals.totalPf += item.storyPoints;
      totals.estimatedStories += 1;
      totals.totalPf += item.storyPoints;
    }
    if (item.selected) {
      totals.plan.count += 1;
      if (item.storyPoints !== null) totals.plan.totalPf += item.storyPoints;
    }
  }
  totals.plan.totalHours = totals.plan.totalPf * hoursPerPf;

  return totals;
}
