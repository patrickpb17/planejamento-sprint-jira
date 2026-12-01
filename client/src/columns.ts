import type { BacklogGroup, BacklogItem } from './types.js';

export type BacklogColumn = 'backlog-legislacao' | 'planejado-legislacao' | 'backlog-melhoria' | 'planejado-melhoria';

/** Em qual das 4 colunas uma story aparece: o grupo (legislacao/melhoria) decide o par de colunas, e
 * `selected` decide se está no backlog daquele grupo ou já confirmada no planejado dele. */
export function getColumn(item: Pick<BacklogItem, 'selected' | 'group'>): BacklogColumn {
  const stage = item.selected ? 'planejado' : 'backlog';
  return `${stage}-${item.group}` as BacklogColumn;
}

export function columnGroup(column: BacklogColumn): BacklogGroup {
  return column.endsWith('legislacao') ? 'legislacao' : 'melhoria';
}

export function isPlannedColumn(column: BacklogColumn): boolean {
  return column.startsWith('planejado');
}

/** Exigência legal é sempre ordenada pelo prazo — arrastar um card pra dentro da mesma coluna não
 * reordena, só arrastar pra outra coluna (backlog <-> planejado) tem efeito. */
export function isFixedOrderColumn(column: BacklogColumn): boolean {
  return column.endsWith('legislacao');
}

/** Ordena as exigências legais sempre pelo prazo mais próximo primeiro — sem prazo definido fica
 * por último. Essa coluna não é reordenável manualmente, justamente pra essa regra sempre valer. */
export function sortByLegalDeadline<T extends Pick<BacklogItem, 'legalDeadline'>>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    if (a.legalDeadline === b.legalDeadline) return 0;
    if (a.legalDeadline === null) return 1;
    if (b.legalDeadline === null) return -1;
    return a.legalDeadline.localeCompare(b.legalDeadline);
  });
}
