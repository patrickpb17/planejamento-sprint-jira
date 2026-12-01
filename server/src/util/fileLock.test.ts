import { describe, expect, test } from 'vitest';
import { withFileLock } from './fileLock.js';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('withFileLock', () => {
  test('serializes concurrent read-modify-write cycles on the same key, with no lost updates', async () => {
    let value = 0;
    async function increment() {
      return withFileLock('counter', async () => {
        const current = value; // lê
        await delay(5); // simula I/O entre ler e escrever
        value = current + 1; // escreve
      });
    }

    await Promise.all([increment(), increment(), increment(), increment(), increment()]);

    expect(value).toBe(5);
  });

  test('does not serialize calls made under different keys', async () => {
    const order: string[] = [];
    async function task(key: string, label: string, ms: number) {
      return withFileLock(key, async () => {
        await delay(ms);
        order.push(label);
      });
    }

    await Promise.all([task('a', 'a-slow', 20), task('b', 'b-fast', 1)]);

    expect(order).toEqual(['b-fast', 'a-slow']);
  });

  test('a failed call does not block later calls on the same key', async () => {
    await expect(
      withFileLock('x', async () => {
        throw new Error('falha');
      }),
    ).rejects.toThrow('falha');

    const result = await withFileLock('x', async () => 'ok depois da falha');
    expect(result).toBe('ok depois da falha');
  });
});
