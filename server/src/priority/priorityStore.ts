import type { JsonFileStore } from '../storage/jsonFileStore.js';

export const PRIORITY_STATE_FILE = 'priority-order.json';

/** Ordem de prioridade (chaves de issue, da mais prioritária pra menos) por conjunto de sprints. */
export type PriorityState = Record<string, string[]>;

export function readPriorityState(store: JsonFileStore): Promise<PriorityState> {
  return store.read(PRIORITY_STATE_FILE, {});
}

export function updatePriorityState(
  store: JsonFileStore,
  mutate: (state: PriorityState) => PriorityState,
): Promise<PriorityState> {
  return store.update(PRIORITY_STATE_FILE, {}, mutate);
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
