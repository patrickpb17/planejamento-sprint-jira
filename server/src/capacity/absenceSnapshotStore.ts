import { readFile } from 'node:fs/promises';
import type { IcsEvent } from '../ics/icsEvent.js';

/**
 * Lê um "retrato" local dos eventos de ausência (mesmo formato de `IcsEvent`), sincronizado à mão
 * de tempos em tempos — alternativa ao endereço secreto em iCal quando a política do Workspace da
 * organização não libera esse link (caso real: Betha bloqueia a exportação iCal de agendas
 * compartilhadas, mesmo pra quem tem acesso de edição). Sem o arquivo, simplesmente não há eventos
 * vindos daqui — a marcação manual na grade continua funcionando normalmente.
 */
export async function readAbsenceSnapshot(path: string): Promise<IcsEvent[]> {
  try {
    const raw = await readFile(path, 'utf-8');
    return JSON.parse(raw) as IcsEvent[];
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT' || err instanceof SyntaxError) {
      return [];
    }
    throw err;
  }
}
