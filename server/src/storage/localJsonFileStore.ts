import { readFile, rename, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { withFileLock } from '../util/fileLock.js';
import type { JsonFileStore } from './jsonFileStore.js';

/** Implementação de `JsonFileStore` em disco local — mesmo padrão (ler com fallback, gravar em
 * arquivo temporário e trocar com rename atômico) que cada store já usava antes, só generalizado. */
export function createLocalJsonFileStore(baseDir: string): JsonFileStore {
  function pathFor(name: string): string {
    return resolve(baseDir, name);
  }

  async function readRaw<T>(name: string, fallback: T): Promise<T> {
    try {
      const raw = await readFile(pathFor(name), 'utf-8');
      return JSON.parse(raw) as T;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT' || err instanceof SyntaxError) {
        return fallback;
      }
      throw err;
    }
  }

  async function writeRaw<T>(name: string, data: T): Promise<void> {
    const path = pathFor(name);
    const tmpPath = `${path}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
    await rename(tmpPath, path);
  }

  return {
    read: readRaw,
    update: (name, fallback, mutate) =>
      withFileLock(pathFor(name), async () => {
        const current = await readRaw(name, fallback);
        const next = mutate(current);
        await writeRaw(name, next);
        return next;
      }),
  };
}
