import { Router } from 'express';
import { readConfig } from '../config/configStore.js';
import { fetchPrioritizedProductBacklog, searchAvailableProductBacklog } from '../jira/fetchProductBacklog.js';

const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9]*$/;

export function productBacklogRouter(configPath: string): Router {
  const router = Router();

  router.get('/product-backlog/prioritized', async (req, res) => {
    const projectKey = typeof req.query.projectKey === 'string' ? req.query.projectKey : '';
    if (!PROJECT_KEY_PATTERN.test(projectKey)) {
      res.status(400).json({ error: 'Informe "projectKey" (ex.: COM).' });
      return;
    }

    const config = await readConfig(configPath);
    if (!config.jiraUsername || !config.jiraPassword) {
      res.status(409).json({ error: 'Configuração incompleta. Informe usuário e senha do Jira.' });
      return;
    }

    try {
      const items = await fetchPrioritizedProductBacklog(projectKey, { username: config.jiraUsername, password: config.jiraPassword });
      res.json({ items });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Erro ao buscar o backlog priorizado no Jira.' });
    }
  });

  router.get('/product-backlog/available', async (req, res) => {
    const projectKey = typeof req.query.projectKey === 'string' ? req.query.projectKey : '';
    if (!PROJECT_KEY_PATTERN.test(projectKey)) {
      res.status(400).json({ error: 'Informe "projectKey" (ex.: COM).' });
      return;
    }
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const startAt = Number(req.query.startAt ?? 0);
    const maxResults = Math.min(Number(req.query.maxResults ?? 30), 100);
    if (!Number.isFinite(startAt) || startAt < 0 || !Number.isFinite(maxResults) || maxResults <= 0) {
      res.status(400).json({ error: '"startAt" e "maxResults" devem ser números válidos.' });
      return;
    }

    const config = await readConfig(configPath);
    if (!config.jiraUsername || !config.jiraPassword) {
      res.status(409).json({ error: 'Configuração incompleta. Informe usuário e senha do Jira.' });
      return;
    }

    try {
      const page = await searchAvailableProductBacklog(projectKey, search, startAt, maxResults, {
        username: config.jiraUsername,
        password: config.jiraPassword,
      });
      res.json(page);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Erro ao buscar o backlog disponível no Jira.' });
    }
  });

  return router;
}
