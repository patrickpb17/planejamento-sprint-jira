import type { JsonFileStore } from '../storage/jsonFileStore.js';

export const CAPACITY_OVERRIDES_FILE = 'team-capacity-overrides.json';

/** Ajustes manuais de presença, por conjunto de sprints (scopeId): sobrepõem o que o calendário
 * de ausências (ou o padrão "disponível") diria pra aquele dia — ex.: uma falta não programada,
 * ou corrigir um falso positivo do calendário. Chave interna: `${role}|${member}|${date}`. */
export type CapacityOverrides = Record<string, Record<string, boolean>>;

export function overrideKey(role: 'coding' | 'testing', member: string, date: string): string {
  return `${role}|${member}|${date}`;
}

export function readCapacityOverrides(store: JsonFileStore): Promise<CapacityOverrides> {
  return store.read(CAPACITY_OVERRIDES_FILE, {});
}

export function updateCapacityOverrides(
  store: JsonFileStore,
  mutate: (current: CapacityOverrides) => CapacityOverrides,
): Promise<CapacityOverrides> {
  return store.update(CAPACITY_OVERRIDES_FILE, {}, mutate);
}
