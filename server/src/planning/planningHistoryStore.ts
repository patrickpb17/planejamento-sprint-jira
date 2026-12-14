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
  /** Cadastro de planejamento de onde isso foi confirmado — ausente em entradas de antes dessa
   * ligação existir, que continuam aparecendo soltas por sprint. */
  planId?: string;
  /** Retrato do nome do cadastro no momento da confirmação — sobrevive a ele ser renomeado ou
   * apagado depois. */
  planName?: string;
}

export type PlanningHistory = Record<string, PlanningHistoryEntry>;

function entryId(scopeId: string, key: string): string {
  return `${scopeId}::${key}`;
}

/** Remove entradas do histórico pelos seus ids (`${scopeId}::${key}`, o mesmo formato usado como
 * chave de cada linha na tela de Planejados) — usado pra "limpar" manualmente o histórico, por story
 * ou por sprint inteira de uma vez. Se a sprint ainda estiver aberta e a story ainda marcada no plano
 * dela, a próxima consulta ao backlog dessa sprint volta a trazer a entrada de volta (o histórico
 * espelha a seleção atual enquanto a sprint está acessível — ver `syncPlanningHistoryWithSelection`). */
export function removePlanningHistoryEntries(store: JsonFileStore, ids: string[]): Promise<PlanningHistory> {
  return store.update<PlanningHistory>(PLANNING_HISTORY_FILE, {}, (current) => {
    const next = { ...current };
    for (const id of ids) delete next[id];
    return next;
  });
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
      // Só os campos de verdade do histórico — nunca espalha o objeto recebido direto (ele pode vir
      // com campos a mais de quem chamou, ex.: o `BacklogItem` inteiro por engano).
      next[entryId(scopeId, entry.key)] = {
        key: entry.key,
        sprintNames: entry.sprintNames,
        sprintStartDate: entry.sprintStartDate,
        summary: entry.summary,
        status: entry.status,
        statusCategory: entry.statusCategory,
        storyPoints: entry.storyPoints,
        group: entry.group,
        scopeId,
        confirmedAt,
        planId: entry.planId,
        planName: entry.planName,
      };
    }
    return next;
  });
}
