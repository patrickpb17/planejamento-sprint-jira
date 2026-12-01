import type { BacklogItem } from './types.js';

/** Move o item arrastado pra logo antes do item alvo, preservando a ordem relativa dos demais. */
export function reorderByDrop<T extends { key: string }>(items: T[], draggedKey: string, targetKey: string): T[] {
  const draggedIndex = items.findIndex((i) => i.key === draggedKey);
  if (draggedIndex === -1 || draggedKey === targetKey) return items;

  const next = [...items];
  const [dragged] = next.splice(draggedIndex, 1);
  const targetIndex = next.findIndex((i) => i.key === targetKey);
  if (targetIndex === -1) {
    next.splice(draggedIndex, 0, dragged);
    return next;
  }
  next.splice(targetIndex, 0, dragged);
  return next;
}

export type { BacklogItem };
