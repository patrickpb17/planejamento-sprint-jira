import { readFile, rename, writeFile } from 'node:fs/promises';

/** Ordem de prioridade (chaves de issue, da mais prioritária pra menos) salva localmente por sprint. */
export type PriorityState = Record<string, string[]>;

export async function readPriorityState(path: string): Promise<PriorityState> {
  try {
    const raw = await readFile(path, 'utf-8');
    return JSON.parse(raw) as PriorityState;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT' || err instanceof SyntaxError) {
      return {};
    }
    throw err;
  }
}

export async function writePriorityState(path: string, state: PriorityState): Promise<void> {
  const tmpPath = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmpPath, JSON.stringify(state, null, 2) + '\n', 'utf-8');
  await rename(tmpPath, path);
}

/**
 * Aplica a ordem salva (se houver) às chaves atuais do backlog: itens já ordenados antes mantêm a
 * posição relativa entre si; itens novos (ainda não vistos) entram no fim, na ordem em que vieram
 * do Jira — sem isso, toda issue nova faria a lista inteira perder a prioridade já definida.
 */
export function applyOrder(currentKeys: string[], savedOrder: string[] | undefined): string[] {
  if (!savedOrder || savedOrder.length === 0) return currentKeys;
  const currentSet = new Set(currentKeys);
  const known = savedOrder.filter((key) => currentSet.has(key));
  const knownSet = new Set(known);
  const unseen = currentKeys.filter((key) => !knownSet.has(key));
  return [...known, ...unseen];
}
