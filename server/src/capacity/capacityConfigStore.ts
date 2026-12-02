import type { JsonFileStore } from '../storage/jsonFileStore.js';

export const CAPACITY_CONFIG_FILE = 'team-capacity-config.json';

/** Configuração do time pra cálculo de capacidade — compartilhada entre sprints (o time e as
 * taxas raramente mudam de uma sprint pra outra; só a presença dia a dia muda). */
export interface CapacityConfig {
  hoursPerDay: number;
  hoursPerPointCoding: number;
  hoursPerPointTest: number;
  /** Fração (0 a 1) de pontos descontada por trabalho com incidentes. */
  incidentsPercent: number;
  /** Fração (0 a 1) aplicada ao converter a folga/falta de teste em pontos de codificação. */
  reworkPercent: number;
  codingMembers: string[];
  testingMembers: string[];
}

export function defaultCapacityConfig(): CapacityConfig {
  return {
    hoursPerDay: 6.5,
    hoursPerPointCoding: 4.5,
    hoursPerPointTest: 1.98,
    incidentsPercent: 0,
    reworkPercent: 1,
    codingMembers: [],
    testingMembers: [],
  };
}

export async function readCapacityConfig(store: JsonFileStore): Promise<CapacityConfig> {
  const parsed = await store.read<Partial<CapacityConfig>>(CAPACITY_CONFIG_FILE, {});
  return { ...defaultCapacityConfig(), ...parsed };
}

export function updateCapacityConfig(
  store: JsonFileStore,
  mutate: (current: CapacityConfig) => CapacityConfig,
): Promise<CapacityConfig> {
  return store.update<CapacityConfig>(CAPACITY_CONFIG_FILE, defaultCapacityConfig(), (raw) =>
    mutate({ ...defaultCapacityConfig(), ...raw }),
  );
}
