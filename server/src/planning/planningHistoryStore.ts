import type { JsonFileStore } from '../storage/jsonFileStore.js';
import type { BacklogGroup } from '../domain/types.js';

export const PLANNING_HISTORY_FILE = 'planning-history.json';

/**
 * Histórico do que já foi confirmado como planejado, por sprint(s) — guardado à parte porque, uma
 * vez que uma sprint fecha, o Jira para de devolvê-la (`GET /sprints` só lista abertas/futuras) e o
 * painel perde acesso ao backlog dela. Sem isso, o planejamento de uma sprint fechada some pra
 * sempre; com isso, fica como um retrato congelado de quando foi confirmado pela última vez.
 */
export interface PlanningHistoryEntry {
  key: string;
  scopeId: string;
  /** Nome(s) da(s) sprint(s) deste escopo, já concatenados pra exibição. */
  sprintNames: string;
  /** Data usada pra ordenar "mais recente primeiro" — a mais tardia entre as sprints do escopo. */
  sprintStartDate: string;
  summary: string;
  status: string;
  statusCategory: string;
  storyPoints: number | null;
  group: BacklogGroup;
  confirmedAt: string;
}

export type PlanningHistory = Record<string, PlanningHistoryEntry>;

function entryId(scopeId: string, key: string): string {
  return `${scopeId}::${key}`;
}

export function readPlanningHistory(store: JsonFileStore): Promise<PlanningHistory> {
  return store.read(PLANNING_HISTORY_FILE, {});
}

/** Atualiza o histórico pra refletir uma confirmação: `upsert` entra/atualiza (stories que acabaram
 * de ser confirmadas como planejadas), `remove` sai (stories desconfirmadas) — assim o histórico de
 * uma sprint ainda aberta sempre reflete o plano atual dela, e congela quando ela fecha. */
export function syncPlanningHistory(
  store: JsonFileStore,
  scopeId: string,
  upsert: Omit<PlanningHistoryEntry, 'scopeId' | 'confirmedAt'>[],
  remove: string[],
): Promise<PlanningHistory> {
  return store.update<PlanningHistory>(PLANNING_HISTORY_FILE, {}, (current) => {
    const next = { ...current };
    for (const key of remove) {
      delete next[entryId(scopeId, key)];
    }
    const confirmedAt = new Date().toISOString();
    for (const entry of upsert) {
      next[entryId(scopeId, entry.key)] = { ...entry, scopeId, confirmedAt };
    }
    return next;
  });
}
