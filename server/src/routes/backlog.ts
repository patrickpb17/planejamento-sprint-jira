import { Router } from 'express';
import { readConfig } from '../config/configStore.js';
import { fetchBacklogStories } from '../jira/fetchBacklog.js';
import { buildBacklog } from '../compute/backlogTotals.js';
import { readPriorityState, writePriorityState } from '../priority/priorityStore.js';
import { readPlanningState, writePlanningState, getScopePlanningState, DEFAULT_HOURS_PER_PF } from '../planning/planningStore.js';
import { updateStoryPoints } from '../jira/updateStoryPoints.js';
import { withFileLock } from '../util/fileLock.js';

/** Um conjunto de sprints combinado é identificado por essa chave (ids ordenados e unidos) — usada
 * pra salvar ordem de prioridade, seleção, horas/PF e pontos planejados daquele conjunto específico,
 * separado do que cada sprint individual tem quando vista sozinha. */
function buildScopeId(sprintIds: string[]): string {
  return [...sprintIds].sort().join('+');
}

function parseSprintIds(req: import('express').Request): string[] {
  const raw = req.query.sprintId;
  const values = Array.isArray(raw) ? raw : raw !== undefined ? [raw] : [];
  return values.map((v) => String(v).trim()).filter(Boolean);
}

export function backlogRouter(configPath: string, priorityStatePath: string, planningStatePath: string): Router {
  const router = Router();

  router.get('/backlog', async (req, res) => {
    const sprintIds = parseSprintIds(req);
    if (sprintIds.length === 0) {
      res.status(400).json({ error: 'Informe ao menos uma sprint em "sprintId".' });
      return;
    }

    const config = await readConfig(configPath);
    if (!config.vertical || !config.jiraUsername || !config.jiraPassword) {
      res.status(409).json({ error: 'Configuração incompleta. Informe vertical, usuário e senha do Jira.' });
      return;
    }

    const scopeId = buildScopeId(sprintIds);

    try {
      const stories = await fetchBacklogStories(config.vertical, sprintIds, {
        username: config.jiraUsername,
        password: config.jiraPassword,
      });
      const priorityState = await readPriorityState(priorityStatePath);
      const planningState = getScopePlanningState(await readPlanningState(planningStatePath), scopeId);
      const hoursPerPf = planningState.hoursPerPf ?? DEFAULT_HOURS_PER_PF;
      const { items, totals } = buildBacklog(stories, {
        savedOrder: priorityState[scopeId],
        selectedKeys: planningState.selectedKeys,
        hoursPerPf,
      });
      res.json({ scopeId, items, totals, hoursPerPf, plannedPoints: planningState.plannedPoints });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro desconhecido ao buscar o backlog no Jira.';
      res.status(502).json({ error: message });
    }
  });

  router.post('/backlog/:scopeId/order', async (req, res) => {
    const { scopeId } = req.params;
    const orderedKeys = req.body?.orderedKeys;
    if (!Array.isArray(orderedKeys) || orderedKeys.some((k) => typeof k !== 'string')) {
      res.status(400).json({ error: 'Informe "orderedKeys" como uma lista de chaves de issue.' });
      return;
    }

    try {
      // Serializado por arquivo: duas reordenações em paralelo liam o mesmo estado e uma sobrescrevia
      // a mudança da outra — no pior caso, colidiam no nome do arquivo temporário da escrita atômica
      // e derrubavam o processo.
      await withFileLock(priorityStatePath, async () => {
        const state = await readPriorityState(priorityStatePath);
        state[scopeId] = orderedKeys;
        await writePriorityState(priorityStatePath, state);
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao salvar a ordem do backlog.' });
    }
  });

  router.post('/backlog/:scopeId/selection', async (req, res) => {
    const { scopeId } = req.params;
    const key = typeof req.body?.key === 'string' ? req.body.key : '';
    const selected = req.body?.selected;
    if (!key || typeof selected !== 'boolean') {
      res.status(400).json({ error: 'Informe "key" e "selected" (booleano).' });
      return;
    }

    try {
      await withFileLock(planningStatePath, async () => {
        const state = await readPlanningState(planningStatePath);
        const scopeState = getScopePlanningState(state, scopeId);
        const withoutKey = scopeState.selectedKeys.filter((k) => k !== key);
        scopeState.selectedKeys = selected ? [...withoutKey, key] : withoutKey;
        state[scopeId] = scopeState;
        await writePlanningState(planningStatePath, state);
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao salvar a seleção.' });
    }
  });

  router.post('/backlog/:scopeId/hours-per-pf', async (req, res) => {
    const { scopeId } = req.params;
    const value = req.body?.hoursPerPf;
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      res.status(400).json({ error: '"hoursPerPf" deve ser um número maior que zero.' });
      return;
    }

    try {
      await withFileLock(planningStatePath, async () => {
        const state = await readPlanningState(planningStatePath);
        const scopeState = getScopePlanningState(state, scopeId);
        scopeState.hoursPerPf = value;
        state[scopeId] = scopeState;
        await writePlanningState(planningStatePath, state);
      });
      res.json({ ok: true, hoursPerPf: value });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao salvar horas por PF.' });
    }
  });

  router.post('/backlog/story/:issueKey/story-points', async (req, res) => {
    const { issueKey } = req.params;
    const storyPoints = req.body?.storyPoints;
    if (typeof storyPoints !== 'number' || !Number.isFinite(storyPoints) || storyPoints < 0) {
      res.status(400).json({ error: '"storyPoints" deve ser um número maior ou igual a zero.' });
      return;
    }

    const config = await readConfig(configPath);
    if (!config.jiraUsername || !config.jiraPassword) {
      res.status(409).json({ error: 'Configuração incompleta. Informe usuário e senha do Jira.' });
      return;
    }

    try {
      await updateStoryPoints(issueKey, storyPoints, { username: config.jiraUsername, password: config.jiraPassword });
      res.json({ ok: true, storyPoints });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Erro ao atualizar o PF no Jira.' });
    }
  });

  router.post('/backlog/:scopeId/planned-points', async (req, res) => {
    const { scopeId } = req.params;
    const value = req.body?.plannedPoints;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      res.status(400).json({ error: '"plannedPoints" deve ser um número maior ou igual a zero.' });
      return;
    }

    try {
      await withFileLock(planningStatePath, async () => {
        const state = await readPlanningState(planningStatePath);
        const scopeState = getScopePlanningState(state, scopeId);
        scopeState.plannedPoints = value;
        state[scopeId] = scopeState;
        await writePlanningState(planningStatePath, state);
      });
      res.json({ ok: true, plannedPoints: value });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao salvar os pontos planejados.' });
    }
  });

  return router;
}
