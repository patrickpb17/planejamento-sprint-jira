import { describe, expect, test } from 'vitest';
import { reorderByDrop } from './backlogOrdering.js';

function keys(items: { key: string }[]): string[] {
  return items.map((i) => i.key);
}

describe('reorderByDrop', () => {
  test('moves the dragged item to just before the target item', () => {
    const items = [{ key: 'A' }, { key: 'B' }, { key: 'C' }, { key: 'D' }];
    expect(keys(reorderByDrop(items, 'D', 'B'))).toEqual(['A', 'D', 'B', 'C']);
  });

  test('moving an item forward past its target works the same way', () => {
    const items = [{ key: 'A' }, { key: 'B' }, { key: 'C' }, { key: 'D' }];
    expect(keys(reorderByDrop(items, 'A', 'C'))).toEqual(['B', 'A', 'C', 'D']);
  });

  test('returns the same order when dragged and target are the same item', () => {
    const items = [{ key: 'A' }, { key: 'B' }];
    expect(keys(reorderByDrop(items, 'A', 'A'))).toEqual(['A', 'B']);
  });

  test('is a no-op when the dragged key does not exist', () => {
    const items = [{ key: 'A' }, { key: 'B' }];
    expect(keys(reorderByDrop(items, 'Z', 'A'))).toEqual(['A', 'B']);
  });
});
