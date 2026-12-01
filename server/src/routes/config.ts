import { Router } from 'express';
import { readConfig, writeConfig, type AppConfig } from '../config/configStore.js';

function toPublicConfig(config: AppConfig) {
  // Nunca devolve a senha em texto puro para o cliente — só se ela já está configurada.
  return {
    vertical: config.vertical,
    jiraUsername: config.jiraUsername,
    jiraPasswordSet: Boolean(config.jiraPassword),
  };
}

export function configRouter(configPath: string): Router {
  const router = Router();

  router.get('/config', async (_req, res) => {
    const config = await readConfig(configPath);
    res.json(toPublicConfig(config));
  });

  router.post('/config', async (req, res) => {
    const vertical = typeof req.body?.vertical === 'string' ? req.body.vertical.trim() : '';
    const jiraUsername = typeof req.body?.jiraUsername === 'string' ? req.body.jiraUsername.trim() : '';
    const jiraPasswordInput = typeof req.body?.jiraPassword === 'string' ? req.body.jiraPassword.trim() : '';

    if (!vertical || !jiraUsername) {
      res.status(400).json({ error: 'Informe a vertical e o usuário do Jira.' });
      return;
    }

    // Campo de senha em branco na edição mantém a senha já salva; na primeira configuração é obrigatório.
    const existing = await readConfig(configPath);
    const jiraPassword = jiraPasswordInput || existing.jiraPassword;
    if (!jiraPassword) {
      res.status(400).json({ error: 'Informe a senha do Jira.' });
      return;
    }

    const next: AppConfig = { vertical, jiraUsername, jiraPassword };
    await writeConfig(configPath, next);
    res.json(toPublicConfig(next));
  });

  return router;
}
