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
