import type { JsonFileStore } from '../storage/jsonFileStore.js';
import { updatePlanningState, getScopePlanningState } from './planningStore.js';
import { updatePriorityState } from '../priority/priorityStore.js';
import { updateProductBacklogExtras } from '../backlog/productBacklogExtrasStore.js';
import { updateCapacityOverrides } from '../capacity/capacityOverridesStore.js';

/**
 * `scopeId` é derivado ao vivo dos ids de sprint do cadastro (ordenados e unidos) — não é um campo
 * salvo no `PlanningRecord`. Então, ao mudar quais sprints um planejamento cobre (ex.: remover uma),
 * o escopo muda de chave e tudo que estava guardado pro escopo antigo (seleção, ordem de prioridade,
 * horas/PF, pontos planejados, extras puxados do backlog do produto, ajustes de presença da
 * Capacidade do Time) ficaria órfão, inacessível sob a nova chave — essa função migra esse estado
 * do escopo antigo pro novo em vez de deixar sumir. Se o escopo novo já tiver dado próprio (ex.: um
 * planejamento que antes cobria só aquela sprint sozinha), o que já estava lá tem prioridade — o que
 * vem do escopo antigo só preenche o que faltar.
 */
export async function migrateScopeData(store: JsonFileStore, oldScopeId: string, newScopeId: string): Promise<void> {
  if (oldScopeId === newScopeId) return;

  await updatePlanningState(store, (state) => {
    const old = state[oldScopeId];
    if (!old) return state;
    const current = getScopePlanningState(state, newScopeId);
    const next = {
      ...state,
      [newScopeId]: {
        hoursPerPf: current.hoursPerPf ?? old.hoursPerPf,
        plannedPoints: current.plannedPoints ?? old.plannedPoints,
        selectedKeys: Array.from(new Set([...current.selectedKeys, ...old.selectedKeys])),
      },
    };
    delete next[oldScopeId];
    return next;
  });

  await updatePriorityState(store, (state) => {
    const old = state[oldScopeId];
    if (!old) return state;
    const current = state[newScopeId] ?? [];
    const next = { ...state, [newScopeId]: Array.from(new Set([...current, ...old])) };
    delete next[oldScopeId];
    return next;
  });

  await updateProductBacklogExtras(store, (state) => {
    const old = state[oldScopeId];
    if (!old) return state;
    const current = state[newScopeId] ?? [];
    const next = { ...state, [newScopeId]: Array.from(new Set([...current, ...old])) };
    delete next[oldScopeId];
    return next;
  });

  await updateCapacityOverrides(store, (state) => {
    const old = state[oldScopeId];
    if (!old) return state;
    const current = state[newScopeId] ?? {};
    const next = { ...state, [newScopeId]: { ...old, ...current } };
    delete next[oldScopeId];
    return next;
  });
}
