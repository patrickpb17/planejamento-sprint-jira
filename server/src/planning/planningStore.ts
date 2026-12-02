import type { JsonFileStore } from '../storage/jsonFileStore.js';

export const PLANNING_STATE_FILE = 'planning-state.json';
export const DEFAULT_HOURS_PER_PF = 4;

export interface ScopePlanningState {
  /** Horas de trabalho por ponto de função usadas no planejamento deste conjunto de sprints. Null usa o padrão. */
  hoursPerPf: number | null;
  /** Quantidade total de pontos planejada (capacidade), informada manualmente. Null quando ainda não definida. */
  plannedPoints: number | null;
  /** Chaves das issues marcadas pra entrar no plano da sprint. */
  selectedKeys: string[];
}

export type PlanningState = Record<string, ScopePlanningState>;

function emptyScopeState(): ScopePlanningState {
  return { hoursPerPf: null, plannedPoints: null, selectedKeys: [] };
}

export function readPlanningState(store: JsonFileStore): Promise<PlanningState> {
  return store.read(PLANNING_STATE_FILE, {});
}

export function updatePlanningState(
  store: JsonFileStore,
  mutate: (state: PlanningState) => PlanningState,
): Promise<PlanningState> {
  return store.update(PLANNING_STATE_FILE, {}, mutate);
}

export function getScopePlanningState(state: PlanningState, scopeId: string): ScopePlanningState {
  return state[scopeId] ?? emptyScopeState();
}
