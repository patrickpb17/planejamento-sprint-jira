import { Router } from 'express';
import { readCapacityConfig, writeCapacityConfig, type CapacityConfig } from '../capacity/capacityConfigStore.js';
import { readCapacityOverrides, writeCapacityOverrides, overrideKey } from '../capacity/capacityOverridesStore.js';
import { readAbsenceSnapshot } from '../capacity/absenceSnapshotStore.js';
import { buildRoster } from '../capacity/buildRoster.js';
import { workingDaysInRange } from '../compute/workingDays.js';
import { computeTeamCapacity } from '../compute/teamCapacity.js';
import { withFileLock } from '../util/fileLock.js';

function parsePercent(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) return undefined;
  return value;
}

function parsePositiveNumber(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  return value;
}

function parseMemberList(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) return undefined;
  return value.map((item) => (item as string).trim()).filter(Boolean);
}

export function capacityRouter(configPath: string, overridesPath: string, absenceSnapshotPath: string): Router {
  const router = Router();

  router.get('/team-capacity/config', async (_req, res) => {
    res.json(await readCapacityConfig(configPath));
  });

  router.post('/team-capacity/config', async (req, res) => {
    const body = req.body ?? {};

    try {
      // Serializado por arquivo: dois "Adicionar" em sequência rápida (ex.: uma pessoa em cada
      // time) liam o mesmo estado antes do outro salvar, e o segundo write apagava o primeiro.
      const next = await withFileLock(configPath, async () => {
        const current = await readCapacityConfig(configPath);
        const merged: CapacityConfig = {
          hoursPerDay: parsePositiveNumber(body.hoursPerDay) ?? current.hoursPerDay,
          hoursPerPointCoding: parsePositiveNumber(body.hoursPerPointCoding) ?? current.hoursPerPointCoding,
          hoursPerPointTest: parsePositiveNumber(body.hoursPerPointTest) ?? current.hoursPerPointTest,
          incidentsPercent: parsePercent(body.incidentsPercent) ?? current.incidentsPercent,
          reworkPercent: parsePercent(body.reworkPercent) ?? current.reworkPercent,
          codingMembers: parseMemberList(body.codingMembers) ?? current.codingMembers,
          testingMembers: parseMemberList(body.testingMembers) ?? current.testingMembers,
        };
        await writeCapacityConfig(configPath, merged);
        return merged;
      });
      res.json(next);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao salvar a configuração de capacidade.' });
    }
  });

  router.post('/team-capacity/:scopeId/compute', async (req, res) => {
    const { scopeId } = req.params;
    const startDate = typeof req.body?.startDate === 'string' ? req.body.startDate : '';
    const endDate = typeof req.body?.endDate === 'string' ? req.body.endDate : '';
    const isIsoDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
    if (!isIsoDate(startDate) || !isIsoDate(endDate) || endDate < startDate) {
      res.status(400).json({ error: 'Informe "startDate" e "endDate" (AAAA-MM-DD), com a data fim igual ou depois da data início.' });
      return;
    }

    try {
      const config = await readCapacityConfig(configPath);
      const dates = workingDaysInRange(startDate, endDate);
      const [absenceEvents, allOverrides] = await Promise.all([
        readAbsenceSnapshot(absenceSnapshotPath),
        readCapacityOverrides(overridesPath),
      ]);
      const overrides = allOverrides[scopeId] ?? {};

      const codingMembers = buildRoster('coding', config.codingMembers, dates, absenceEvents, overrides);
      const testingMembers = buildRoster('testing', config.testingMembers, dates, absenceEvents, overrides);
      const result = computeTeamCapacity(config, codingMembers, testingMembers);

      res.json({
        workingDays: dates,
        config,
        coding: { ...result.coding, members: codingMembers },
        testing: { ...result.testing, members: testingMembers },
        testHoursSurplus: result.testHoursSurplus,
        testPointsConverted: result.testPointsConverted,
        totalPoints: result.totalPoints,
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Erro ao calcular a capacidade do time.' });
    }
  });

  router.post('/team-capacity/:scopeId/override', async (req, res) => {
    const { scopeId } = req.params;
    const role = req.body?.role;
    const member = typeof req.body?.member === 'string' ? req.body.member : '';
    const date = typeof req.body?.date === 'string' ? req.body.date : '';
    const available = req.body?.available;
    if ((role !== 'coding' && role !== 'testing') || !member || !date || typeof available !== 'boolean') {
      res.status(400).json({ error: 'Informe "role" ("coding"/"testing"), "member", "date" e "available" (booleano).' });
      return;
    }

    try {
      await withFileLock(overridesPath, async () => {
        const state = await readCapacityOverrides(overridesPath);
        const scopeState = { ...(state[scopeId] ?? {}) };
        scopeState[overrideKey(role, member, date)] = available;
        state[scopeId] = scopeState;
        await writeCapacityOverrides(overridesPath, state);
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao salvar o ajuste manual.' });
    }
  });

  return router;
}
