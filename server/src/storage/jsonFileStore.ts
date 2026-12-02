/**
 * Abstrai onde o estado compartilhado (prioridade, planejamento, config/overrides de capacidade)
 * é lido e gravado — hoje um arquivo local, opcionalmente uma pasta do Google Drive quando várias
 * pessoas em máquinas diferentes precisam enxergar o mesmo estado. Cada "name" é um arquivo lógico
 * (ex. "planning-state.json"); o backend decide onde ele realmente mora.
 */
export interface JsonFileStore {
  /** Lê o conteúdo atual; devolve `fallback` se o arquivo não existir ou estiver corrompido. */
  read<T>(name: string, fallback: T): Promise<T>;

  /**
   * Lê o valor atual, aplica `mutate` e grava o resultado — como uma transação. Serializa chamadas
   * concorrentes (mesmo arquivo) e, no backend do Drive, também protege contra duas máquinas
   * diferentes escrevendo ao mesmo tempo (reaplica `mutate` sobre o valor mais recente se detectar
   * que o conteúdo mudou entre a leitura e a escrita).
   */
  update<T>(name: string, fallback: T, mutate: (current: T) => T): Promise<T>;
}
