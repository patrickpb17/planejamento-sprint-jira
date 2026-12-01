const queues = new Map<string, Promise<unknown>>();

/**
 * Serializa chamadas concorrentes que leem, alteram e regravam o mesmo arquivo (chaveado por
 * `key`, normalmente o caminho do arquivo) — sem isso, duas requisições em paralelo liam o mesmo
 * estado, uma sobrescrevia a mudança da outra (lost update) e, no pior caso, colidiam no mesmo nome
 * de arquivo temporário da escrita atômica e derrubavam o processo (rename ENOENT). Cada chamador
 * recebe o resultado (ou erro) da sua própria `fn`; uma falha não trava as chamadas seguintes.
 */
export function withFileLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve();
  const run = previous.then(fn, fn);
  queues.set(
    key,
    run.then(
      () => undefined,
      () => undefined,
    ),
  );
  return run;
}
