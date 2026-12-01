import { readFile, rename, writeFile } from 'node:fs/promises';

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

export async function readCapacityConfig(path: string): Promise<CapacityConfig> {
  try {
    const raw = await readFile(path, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<CapacityConfig>;
    return { ...defaultCapacityConfig(), ...parsed };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT' || err instanceof SyntaxError) {
      return defaultCapacityConfig();
    }
    throw err;
  }
}

export async function writeCapacityConfig(path: string, config: CapacityConfig): Promise<void> {
  const tmpPath = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmpPath, JSON.stringify(config, null, 2) + '\n', 'utf-8');
  await rename(tmpPath, path);
}
