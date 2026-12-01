import { readFile, rename, writeFile } from 'node:fs/promises';

export interface AppConfig {
  vertical: string | null;
  jiraUsername: string | null;
  jiraPassword: string | null;
}

function emptyConfig(): AppConfig {
  return { vertical: null, jiraUsername: null, jiraPassword: null };
}

export async function readConfig(configPath: string): Promise<AppConfig> {
  try {
    const raw = await readFile(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<AppConfig>;
    return {
      vertical: parsed.vertical ?? null,
      jiraUsername: parsed.jiraUsername ?? null,
      jiraPassword: parsed.jiraPassword ?? null,
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT' || err instanceof SyntaxError) {
      return emptyConfig();
    }
    throw err;
  }
}

/**
 * Escreve num arquivo temporário ao lado e troca pelo definitivo com rename (atômico na mesma
 * pasta) — grava direto no `configPath` deixava uma janela onde um restart do servidor no meio da
 * escrita (ex.: tsx watch recarregando por uma mudança de código) truncava o arquivo e perdia toda
 * a configuração salva.
 */
export async function writeConfig(configPath: string, config: AppConfig): Promise<void> {
  const tmpPath = `${configPath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmpPath, JSON.stringify(config, null, 2) + '\n', 'utf-8');
  await rename(tmpPath, configPath);
}
