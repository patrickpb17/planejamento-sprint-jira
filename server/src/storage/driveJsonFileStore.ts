import { readFile } from 'node:fs/promises';
import { google, drive_v3 } from 'googleapis';
import { withFileLock } from '../util/fileLock.js';
import type { JsonFileStore } from './jsonFileStore.js';

const MAX_CONFLICT_RETRIES = 5;

/**
 * Implementação de `JsonFileStore` sobre uma pasta do Google Drive, pra todo mundo na rede Betha
 * enxergar o mesmo estado (planejamento, prioridade, capacidade) sem depender de uma máquina ligada
 * o tempo todo ou de um share de rede.
 *
 * Duas limitações do Drive moldam esse design:
 * - Uma conta de serviço não tem cota de armazenamento própria e não consegue CRIAR arquivo novo
 *   numa pasta de "Meu Drive" comum (só em Drive Compartilhado, recurso só de Workspace pago) —
 *   confirmado na prática (erro `storageQuotaExceeded`). Por isso cada arquivo tem que existir de
 *   antemão (alguém com conta real faz o upload inicial) — esse store só LÊ e ATUALIZA, nunca cria.
 * - Não existe um jeito simples de "escrever só se ninguém mexeu desde que eu li" na API do Drive.
 *   Pra proteger contra duas máquinas diferentes escrevendo ao mesmo tempo, comparamos o
 *   `headRevisionId` do arquivo antes e depois de montar a escrita: se mudou nesse meio tempo,
 *   alguém escreveu primeiro — descartamos nossa escrita e tentamos de novo com o valor mais recente.
 */
export function createDriveJsonFileStore(serviceAccountKeyPath: string, folderId: string): JsonFileStore {
  const authPromise = readFile(serviceAccountKeyPath, 'utf-8').then((raw) => {
    const credentials = JSON.parse(raw) as { client_email?: string };
    return new google.auth.GoogleAuth({
      keyFile: serviceAccountKeyPath,
      scopes: ['https://www.googleapis.com/auth/drive'],
    }).getClient();
  });

  let driveClient: drive_v3.Drive | null = null;
  async function getDrive(): Promise<drive_v3.Drive> {
    if (!driveClient) {
      const auth = await authPromise;
      driveClient = google.drive({ version: 'v3', auth: auth as never });
    }
    return driveClient;
  }

  const fileIdCache = new Map<string, string>();
  async function resolveFileId(name: string): Promise<string | null> {
    const cached = fileIdCache.get(name);
    if (cached) return cached;

    const drive = await getDrive();
    const list = await drive.files.list({
      q: `'${folderId}' in parents and name = '${name.replace(/'/g, "\\'")}' and trashed = false`,
      fields: 'files(id, name)',
      spaces: 'drive',
    });
    const file = list.data.files?.[0];
    if (!file?.id) return null;
    fileIdCache.set(name, file.id);
    return file.id;
  }

  function missingFileError(name: string): Error {
    return new Error(
      `O arquivo "${name}" ainda não existe na pasta compartilhada do Drive. Alguém com acesso real ` +
        `à pasta (não a conta de serviço) precisa fazer o upload inicial dele uma vez — a conta de ` +
        `serviço só consegue atualizar arquivos que já existem, não criar novos.`,
    );
  }

  async function readRaw<T>(name: string, fallback: T): Promise<T> {
    const fileId = await resolveFileId(name);
    if (!fileId) return fallback;

    const drive = await getDrive();
    try {
      const res = await drive.files.get({ fileId, alt: 'media' });
      return (res.data ?? fallback) as T;
    } catch {
      return fallback;
    }
  }

  async function headRevisionId(drive: drive_v3.Drive, fileId: string): Promise<string | null | undefined> {
    const meta = await drive.files.get({ fileId, fields: 'headRevisionId' });
    return meta.data.headRevisionId;
  }

  async function updateRaw<T>(name: string, fallback: T, mutate: (current: T) => T): Promise<T> {
    const fileId = await resolveFileId(name);
    if (!fileId) throw missingFileError(name);

    const drive = await getDrive();
    for (let attempt = 0; attempt < MAX_CONFLICT_RETRIES; attempt++) {
      const before = await headRevisionId(drive, fileId);
      const current = await readRaw<T>(name, fallback);
      const next = mutate(current);

      const after = await headRevisionId(drive, fileId);
      if (after !== before) continue; // alguém escreveu nesse meio-tempo — tenta de novo com o valor mais recente

      await drive.files.update({
        fileId,
        media: { mimeType: 'application/json', body: JSON.stringify(next, null, 2) },
      });
      return next;
    }

    throw new Error(`Conflito de escrita persistente em "${name}" — tente novamente em instantes.`);
  }

  return {
    read: readRaw,
    update: (name, fallback, mutate) => withFileLock(`drive:${name}`, () => updateRaw(name, fallback, mutate)),
  };
}
