import { readFile, rename, writeFile } from 'node:fs/promises';

/** Ajustes manuais de presença, por conjunto de sprints (scopeId): sobrepõem o que o calendário
 * de ausências (ou o padrão "disponível") diria pra aquele dia — ex.: uma falta não programada,
 * ou corrigir um falso positivo do calendário. Chave interna: `${role}|${member}|${date}`. */
export type CapacityOverrides = Record<string, Record<string, boolean>>;

export function overrideKey(role: 'coding' | 'testing', member: string, date: string): string {
  return `${role}|${member}|${date}`;
}

export async function readCapacityOverrides(path: string): Promise<CapacityOverrides> {
  try {
    const raw = await readFile(path, 'utf-8');
    return JSON.parse(raw) as CapacityOverrides;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT' || err instanceof SyntaxError) {
      return {};
    }
    throw err;
  }
}

export async function writeCapacityOverrides(path: string, state: CapacityOverrides): Promise<void> {
  const tmpPath = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmpPath, JSON.stringify(state, null, 2) + '\n', 'utf-8');
  await rename(tmpPath, path);
}
