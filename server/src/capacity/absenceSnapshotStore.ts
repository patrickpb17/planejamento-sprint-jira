import type { JsonFileStore } from '../storage/jsonFileStore.js';
import type { IcsEvent } from '../ics/icsEvent.js';

export const ABSENCE_SNAPSHOT_FILE = 'absence-events.json';

/**
 * Lê um "retrato" dos eventos de ausência (mesmo formato de `IcsEvent`), sincronizado à mão de
 * tempos em tempos — alternativa ao endereço secreto em iCal quando a política do Workspace da
 * organização não libera esse link (caso real: Betha bloqueia a exportação iCal de agendas
 * compartilhadas, mesmo pra quem tem acesso de edição). Sem o arquivo, simplesmente não há eventos
 * vindos daqui — a marcação manual na grade continua funcionando normalmente.
 */
export function readAbsenceSnapshot(store: JsonFileStore): Promise<IcsEvent[]> {
  return store.read(ABSENCE_SNAPSHOT_FILE, []);
}
