import { Router } from 'express';
import { readConfig } from '../config/configStore.js';
import { discoverSprints } from '../jira/discoverSprints.js';

export function sprintsRouter(configPath: string): Router {
  const router = Router();

  router.get('/sprints', async (_req, res) => {
    const config = await readConfig(configPath);
    if (!config.vertical || !config.jiraUsername || !config.jiraPassword) {
      res.status(409).json({ error: 'Configuração incompleta. Informe vertical, usuário e senha do Jira.' });
      return;
    }

    try {
      const sprints = await discoverSprints(config.vertical, {
        username: config.jiraUsername,
        password: config.jiraPassword,
      });
      res.json({ sprints });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro desconhecido ao buscar sprints.';
      res.status(502).json({ error: message });
    }
  });

  return router;
}
