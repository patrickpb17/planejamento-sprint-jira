import type { RawBacklogStory } from '../jira/fetchBacklog.js';
import { applyOrder } from '../priority/priorityStore.js';
import type { BacklogGroup, BacklogItem, BacklogTotals, GroupTotals } from '../domain/types.js';

function classify(story: RawBacklogStory): BacklogGroup {
  return story.legalRequirement !== null ? 'legislacao' : 'melhoria';
}

function emptyGroupTotals(): GroupTotals {
  return { count: 0, estimatedCount: 0, totalPf: 0 };
}

export interface BuildBacklogInput {
  savedOrder: string[] | undefined;
  /** Chaves das issues marcadas pra entrar no plano da sprint. */
  selectedKeys: string[];
  /** Horas de trabalho por ponto de função, usadas pra calcular as horas do plano selecionado. */
  hoursPerPf: number;
  /** Chaves trazidas pro plano desta sprint pelo Backlog do Produto — vira `item.fromProductBacklog`. */
  productBacklogExtraKeys: Set<string>;
}

/** Monta os itens do backlog (aplicando a ordem de prioridade salva) e os totais agregados —
 * separados em "legislação" (story atende a uma exigência legal/regulatória conhecida, campo
 * "Exigência" do Jira preenchido) e "melhoria" (sem exigência registrada). O PF usado em todo
 * cálculo é sempre o do Jira (Story Points). */
export function buildBacklog(stories: RawBacklogStory[], input: BuildBacklogInput): { items: BacklogItem[]; totals: BacklogTotals } {
  const { savedOrder, hoursPerPf } = input;
  const selectedSet = new Set(input.selectedKeys);
  const orderedKeys = applyOrder(
    stories.map((s) => s.key),
    savedOrder,
  );
  const storyByKey = new Map(stories.map((s) => [s.key, s]));

  const items: BacklogItem[] = orderedKeys.map((key, index) => {
    const story = storyByKey.get(key)!;
    return {
      key: story.key,
      url: story.url,
      summary: story.summary,
      status: story.status,
      statusCategory: story.statusCategory,
      storyPoints: story.storyPoints,
      legalRequirement: story.legalRequirement,
      legalDeadline: story.legalDeadline,
      labels: story.labels,
      reporter: story.reporter,
      assignee: story.assignee,
      group: classify(story),
      priorityOrder: index,
      selected: selectedSet.has(key),
      sprintId: story.sprintId,
      sprintName: story.sprintName,
      fromProductBacklog: input.productBacklogExtraKeys.has(key),
    };
  });

  const totals: BacklogTotals = {
    totalStories: items.length,
    estimatedStories: 0,
    totalPf: 0,
    byGroup: { legislacao: emptyGroupTotals(), melhoria: emptyGroupTotals() },
    plan: { count: 0, totalPf: 0, totalHours: 0 },
  };

  for (const item of items) {
    const groupTotals = totals.byGroup[item.group];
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

  return { items, totals };
}
