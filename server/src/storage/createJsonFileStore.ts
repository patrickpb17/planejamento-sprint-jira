import { createLocalJsonFileStore } from './localJsonFileStore.js';
import { createDriveJsonFileStore } from './driveJsonFileStore.js';
import type { JsonFileStore } from './jsonFileStore.js';

/**
 * Escolhe o backend do estado compartilhado a partir do ambiente: por padrão um arquivo local
 * (`localDir`), ou o Google Drive quando `GOOGLE_SERVICE_ACCOUNT_KEY_PATH` e `GOOGLE_DRIVE_FOLDER_ID`
 * estiverem configurados — assim o mesmo código roda tanto em quem ainda não configurou o
 * compartilhamento (ou está rodando os testes) quanto em quem já configurou.
 */
export function createJsonFileStoreFromEnv(localDir: string, env: NodeJS.ProcessEnv = process.env): JsonFileStore {
  const keyPath = env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH;
  const folderId = env.GOOGLE_DRIVE_FOLDER_ID;

  if (keyPath && folderId) {
    return createDriveJsonFileStore(keyPath, folderId);
  }

  return createLocalJsonFileStore(localDir);
}
