import type { JsonFileStore } from '../storage/jsonFileStore.js';

export const PRODUCT_BACKLOG_EXTRAS_FILE = 'product-backlog-extras.json';

/** Chaves de issues puxadas do backlog geral do produto (fora de qualquer sprint no Jira) pra
 * dentro do plano de um conjunto de sprints — sem isso, ao recarregar o backlog (que busca só o que
 * o Jira diz estar nas sprints escolhidas) esses itens desapareceriam de novo. */
export type ProductBacklogExtras = Record<string, string[]>;

export function readProductBacklogExtras(store: JsonFileStore): Promise<ProductBacklogExtras> {
  return store.read(PRODUCT_BACKLOG_EXTRAS_FILE, {});
}

export function updateProductBacklogExtras(
  store: JsonFileStore,
  mutate: (state: ProductBacklogExtras) => ProductBacklogExtras,
): Promise<ProductBacklogExtras> {
  return store.update(PRODUCT_BACKLOG_EXTRAS_FILE, {}, mutate);
}

export function addProductBacklogExtra(store: JsonFileStore, scopeId: string, key: string): Promise<ProductBacklogExtras> {
  return store.update<ProductBacklogExtras>(PRODUCT_BACKLOG_EXTRAS_FILE, {}, (current) => {
    const existing = current[scopeId] ?? [];
    if (existing.includes(key)) return current;
    return { ...current, [scopeId]: [...existing, key] };
  });
}

/** Desfaz `addProductBacklogExtra` — usado ao remover do plano um item que tinha sido trazido do
 * backlog geral do produto, devolvendo-o pra lá (ele não pertence de fato a nenhuma sprint no Jira,
 * então sem isso ele ficaria perdido: nem nas sprints, nem de volta no backlog do produto). */
export function removeProductBacklogExtra(store: JsonFileStore, scopeId: string, key: string): Promise<ProductBacklogExtras> {
  return store.update<ProductBacklogExtras>(PRODUCT_BACKLOG_EXTRAS_FILE, {}, (current) => {
    const existing = current[scopeId] ?? [];
    if (!existing.includes(key)) return current;
    return { ...current, [scopeId]: existing.filter((k) => k !== key) };
  });
}
