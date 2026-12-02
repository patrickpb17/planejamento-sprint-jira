import { Router } from 'express';
import { readConfig } from '../config/configStore.js';
import { fetchBacklogStories, fetchStoriesByKeys } from '../jira/fetchBacklog.js';
import { buildBacklog } from '../compute/backlogTotals.js';
import { readPriorityState, updatePriorityState } from '../priority/priorityStore.js';
import { readProductBacklogExtras, addProductBacklogExtra } from '../backlog/productBacklogExtrasStore.js';
import {
  readPlanningState,
  updatePlanningState,
  getScopePlanningState,
  DEFAULT_HOURS_PER_PF,
} from '../planning/planningStore.js';
import { updateStoryPoints } from '../jira/updateStoryPoints.js';
import { readPlanningHistory, syncPlanningHistory, type PlanningHistoryEntry } from '../planning/planningHistoryStore.js';
import type { JsonFileStore } from '../storage/jsonFileStore.js';

function isValidHistoryEntry(value: unknown): value is Omit<PlanningHistoryEntry, 'scopeId' | 'confirmedAt'> {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.key === 'string' &&
    typeof v.sprintNames === 'string' &&
    typeof v.sprintStartDate === 'string' &&
    typeof v.summary === 'string' &&
    typeof v.status === 'string' &&
    typeof v.statusCategory === 'string' &&
    (v.storyPoints === null || typeof v.storyPoints === 'number') &&
    (v.group === 'legislacao' || v.group === 'melhoria')
  );
}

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

export function backlogRouter(configPath: string, store: JsonFileStore): Router {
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
      const credentials = { username: config.jiraUsername, password: config.jiraPassword };
      const stories = await fetchBacklogStories(config.vertical, sprintIds, credentials);

      // Itens puxados do backlog geral do produto (fora de qualquer sprint no Jira) pra este
      // conjunto de sprints — o Jira não os devolve na busca por sprint acima, então entram à parte.
      const extras = (await readProductBacklogExtras(store))[scopeId] ?? [];
      const knownKeys = new Set(stories.map((s) => s.key));
      const missingExtraKeys = extras.filter((key) => !knownKeys.has(key));
      if (missingExtraKeys.length > 0) {
        stories.push(...(await fetchStoriesByKeys(missingExtraKeys, credentials)));
      }

      const priorityState = await readPriorityState(store);
      const planningState = getScopePlanningState(await readPlanningState(store), scopeId);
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
      await updatePriorityState(store, (state) => ({ ...state, [scopeId]: orderedKeys }));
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
      await updatePlanningState(store, (state) => {
        const scopeState = getScopePlanningState(state, scopeId);
        const withoutKey = scopeState.selectedKeys.filter((k) => k !== key);
        return {
          ...state,
          [scopeId]: { ...scopeState, selectedKeys: selected ? [...withoutKey, key] : withoutKey },
        };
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
      await updatePlanningState(store, (state) => {
        const scopeState = getScopePlanningState(state, scopeId);
        return { ...state, [scopeId]: { ...scopeState, hoursPerPf: value } };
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
      await updatePlanningState(store, (state) => {
        const scopeState = getScopePlanningState(state, scopeId);
        return { ...state, [scopeId]: { ...scopeState, plannedPoints: value } };
      });
      res.json({ ok: true, plannedPoints: value });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao salvar os pontos planejados.' });
    }
  });

  router.post('/backlog/:scopeId/product-backlog', async (req, res) => {
    const { scopeId } = req.params;
    const key = typeof req.body?.key === 'string' ? req.body.key.trim() : '';
    if (!key) {
      res.status(400).json({ error: 'Informe "key" (chave da issue).' });
      return;
    }

    try {
      await addProductBacklogExtra(store, scopeId, key);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao trazer o item do backlog do produto.' });
    }
  });

  router.get('/planning-history', async (_req, res) => {
    const history = await readPlanningHistory(store);
    res.json({ items: Object.values(history) });
  });

  router.post('/backlog/:scopeId/planning-history/sync', async (req, res) => {
    const { scopeId } = req.params;
    const upsertRaw = Array.isArray(req.body?.upsert) ? req.body.upsert : [];
    const remove = Array.isArray(req.body?.remove) ? req.body.remove.filter((k: unknown) => typeof k === 'string') : [];
    if (!upsertRaw.every(isValidHistoryEntry)) {
      res.status(400).json({ error: 'Itens de "upsert" inválidos.' });
      return;
    }

    try {
      await syncPlanningHistory(store, scopeId, upsertRaw, remove);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao sincronizar o histórico de planejamento.' });
    }
  });

  return router;
}
