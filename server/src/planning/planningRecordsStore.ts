import { randomUUID } from 'node:crypto';
import type { JsonFileStore } from '../storage/jsonFileStore.js';

export const PLANNING_RECORDS_FILE = 'planning-records.json';

/**
 * Cadastro nomeado de "quais sprints eu uso pra planejar" — guardado à parte da seleção de sprint
 * em si (que hoje só vive na URL/estado do navegador) pra dar um jeito de reabrir o mesmo conjunto
 * de sprints depois (um F5, fechar e abrir o painel, ou abrir em outra máquina) sem precisar marcar
 * os checkboxes nem lembrar quais sprints eram, de novo.
 */
export interface PlanningRecord {
  id: string;
  name: string;
  /** Data (YYYY-MM-DD) que o usuário deu ao planejamento — livre, não necessariamente a data de hoje. */
  date: string;
  sprintIds: string[];
  createdAt: string;
}

export type PlanningRecords = Record<string, PlanningRecord>;

export function readPlanningRecords(store: JsonFileStore): Promise<PlanningRecords> {
  return store.read(PLANNING_RECORDS_FILE, {});
}

export async function createPlanningRecord(
  store: JsonFileStore,
  input: { name: string; date: string; sprintIds: string[] },
): Promise<PlanningRecord> {
  const record: PlanningRecord = {
    id: randomUUID(),
    name: input.name,
    date: input.date,
    sprintIds: input.sprintIds,
    createdAt: new Date().toISOString(),
  };
  await store.update<PlanningRecords>(PLANNING_RECORDS_FILE, {}, (current) => ({ ...current, [record.id]: record }));
  return record;
}

/** Atualiza nome e/ou sprintIds de um cadastro já salvo (ex.: renomear, ou adicionar mais uma
 * sprint ao planejamento sem precisar criar um cadastro novo). `null` se o id não existir (nada é
 * criado). */
export async function updatePlanningRecord(
  store: JsonFileStore,
  id: string,
  patch: { name?: string; sprintIds?: string[] },
): Promise<PlanningRecord | null> {
  let updated: PlanningRecord | null = null;
  await store.update<PlanningRecords>(PLANNING_RECORDS_FILE, {}, (current) => {
    const existing = current[id];
    if (!existing) return current;
    updated = { ...existing, ...patch };
    return { ...current, [id]: updated };
  });
  return updated;
}

export function deletePlanningRecord(store: JsonFileStore, id: string): Promise<PlanningRecords> {
  return store.update<PlanningRecords>(PLANNING_RECORDS_FILE, {}, (current) => {
    const next = { ...current };
    delete next[id];
    return next;
  });
}
