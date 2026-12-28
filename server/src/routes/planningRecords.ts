import { Router } from 'express';
import type { JsonFileStore } from '../storage/jsonFileStore.js';
import {
  readPlanningRecords,
  createPlanningRecord,
  updatePlanningRecord,
  deletePlanningRecord,
} from '../planning/planningRecordsStore.js';
import { migrateScopeData } from '../planning/migrateScopeData.js';
import { buildScopeId } from '../scopeId.js';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function planningRecordsRouter(store: JsonFileStore): Router {
  const router = Router();

  router.get('/planning-records', async (_req, res) => {
    const records = await readPlanningRecords(store);
    res.json({ items: Object.values(records).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
  });

  router.post('/planning-records', async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const date = typeof req.body?.date === 'string' ? req.body.date.trim() : '';
    const sprintIds = Array.isArray(req.body?.sprintIds)
      ? req.body.sprintIds.filter((id: unknown): id is string => typeof id === 'string')
      : [];

    if (!name) {
      res.status(400).json({ error: 'Informe um nome para o planejamento.' });
      return;
    }
    if (!DATE_PATTERN.test(date)) {
      res.status(400).json({ error: 'Informe uma data válida (AAAA-MM-DD).' });
      return;
    }
    if (sprintIds.length === 0) {
      res.status(400).json({ error: 'Selecione ao menos uma sprint.' });
      return;
    }

    try {
      const record = await createPlanningRecord(store, { name, date, sprintIds });
      res.json(record);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao salvar o planejamento.' });
    }
  });

  router.patch('/planning-records/:id', async (req, res) => {
    const patch: { name?: string; sprintIds?: string[] } = {};

    if (req.body?.name !== undefined) {
      const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
      if (!name) {
        res.status(400).json({ error: 'Informe um nome para o planejamento.' });
        return;
      }
      patch.name = name;
    }

    if (req.body?.sprintIds !== undefined) {
      const sprintIds = Array.isArray(req.body.sprintIds)
        ? req.body.sprintIds.filter((id: unknown): id is string => typeof id === 'string')
        : [];
      if (sprintIds.length === 0) {
        res.status(400).json({ error: 'Selecione ao menos uma sprint.' });
        return;
      }
      patch.sprintIds = sprintIds;
    }

    if (patch.name === undefined && patch.sprintIds === undefined) {
      res.status(400).json({ error: 'Nada para atualizar.' });
      return;
    }

    try {
      const existing = (await readPlanningRecords(store))[req.params.id];
      const record = await updatePlanningRecord(store, req.params.id, patch);
      if (!record) {
        res.status(404).json({ error: 'Planejamento não encontrado.' });
        return;
      }
      // O scopeId (ids de sprint ordenados e unidos) muda junto com sprintIds — migra o que estava
      // salvo pro escopo antigo (seleção, prioridade, capacidade...) pro novo, senão fica órfão.
      if (existing && patch.sprintIds !== undefined) {
        const oldScopeId = buildScopeId(existing.sprintIds);
        const newScopeId = buildScopeId(patch.sprintIds);
        await migrateScopeData(store, oldScopeId, newScopeId);
      }
      res.json(record);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao atualizar o planejamento.' });
    }
  });

  router.delete('/planning-records/:id', async (req, res) => {
    try {
      await deletePlanningRecord(store, req.params.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao remover o planejamento.' });
    }
  });

  return router;
}
