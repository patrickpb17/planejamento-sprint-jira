import { randomUUID } from 'node:crypto';
import type { JsonFileStore } from '../storage/jsonFileStore.js';
import type { CapacityConfig } from './capacityConfigStore.js';
import type { CapacityMember, RoleCapacity } from '../compute/teamCapacity.js';

export const CAPACITY_HISTORY_FILE = 'team-capacity-history.json';

export interface CapacityHistoryEntry {
  id: string;
  scopeId: string;
  savedAt: string;
  startDate: string;
  endDate: string;
  config: CapacityConfig;
  coding: RoleCapacity & { members: CapacityMember[] };
  testing: RoleCapacity & { members: CapacityMember[] };
  testHoursSurplus: number;
  testPointsConverted: number;
  totalPoints: number;
}

export type CapacityHistory = CapacityHistoryEntry[];

export function readCapacityHistory(store: JsonFileStore): Promise<CapacityHistory> {
  return store.read(CAPACITY_HISTORY_FILE, []);
}

export async function appendCapacityHistoryEntry(
  store: JsonFileStore,
  entry: Omit<CapacityHistoryEntry, 'id' | 'savedAt'>,
): Promise<CapacityHistoryEntry> {
  const full: CapacityHistoryEntry = { ...entry, id: randomUUID(), savedAt: new Date().toISOString() };
  await store.update<CapacityHistory>(CAPACITY_HISTORY_FILE, [], (current) => [full, ...current]);
  return full;
}

export type CapacityHistoryEntryPatch = Partial<Omit<CapacityHistoryEntry, 'id' | 'savedAt' | 'scopeId'>>;

/** Corrige um planejamento já salvo — tanto uma correção pontual (só período ou total) quanto a
 * edição completa (config, time e grade recalculados do zero, mesmas opções de quando se cadastra
 * uma capacidade). Os campos não informados ficam como estavam. */
export async function updateCapacityHistoryEntry(
  store: JsonFileStore,
  id: string,
  patch: CapacityHistoryEntryPatch,
): Promise<CapacityHistoryEntry | null> {
  let updated: CapacityHistoryEntry | null = null;
  await store.update<CapacityHistory>(CAPACITY_HISTORY_FILE, [], (current) =>
    current.map((entry) => {
      if (entry.id !== id) return entry;
      updated = { ...entry, ...patch };
      return updated;
    }),
  );
  return updated;
}

export async function deleteCapacityHistoryEntry(store: JsonFileStore, id: string): Promise<boolean> {
  let found = false;
  await store.update<CapacityHistory>(CAPACITY_HISTORY_FILE, [], (current) => {
    const next = current.filter((entry) => entry.id !== id);
    found = next.length !== current.length;
    return next;
  });
  return found;
}
