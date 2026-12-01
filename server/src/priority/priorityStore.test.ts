import { describe, expect, test } from 'vitest';
import { applyOrder } from './priorityStore.js';

describe('applyOrder', () => {
  test('keeps the Jira order when there is no saved order', () => {
    expect(applyOrder(['A-1', 'A-2', 'A-3'], undefined)).toEqual(['A-1', 'A-2', 'A-3']);
  });

  test('applies the saved order when every key is still present', () => {
    expect(applyOrder(['A-1', 'A-2', 'A-3'], ['A-3', 'A-1', 'A-2'])).toEqual(['A-3', 'A-1', 'A-2']);
  });

  test('drops keys from the saved order that no longer exist in the backlog', () => {
    expect(applyOrder(['A-1', 'A-2'], ['A-3', 'A-1', 'A-2'])).toEqual(['A-1', 'A-2']);
  });

  test('appends new keys (not in the saved order) at the end, in their original order', () => {
    expect(applyOrder(['A-1', 'A-2', 'A-3'], ['A-2', 'A-1'])).toEqual(['A-2', 'A-1', 'A-3']);
  });
});
