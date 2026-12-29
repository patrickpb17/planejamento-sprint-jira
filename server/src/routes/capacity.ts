import { Router } from 'express';
import { readCapacityConfig, updateCapacityConfig, type CapacityConfig } from '../capacity/capacityConfigStore.js';
import { readCapacityOverrides, updateCapacityOverrides, overrideKey } from '../capacity/capacityOverridesStore.js';
import { readAbsenceSnapshot } from '../capacity/absenceSnapshotStore.js';
import {
  appendCapacityHistoryEntry,
  deleteCapacityHistoryEntry,
  readCapacityHistory,
  updateCapacityHistoryEntry,
  type CapacityHistoryEntryPatch,
} from '../capacity/teamCapacityHistoryStore.js';
import { buildRoster, findAmbiguousAbsenceMatches } from '../capacity/buildRoster.js';
import { workingDaysInRange } from '../compute/workingDays.js';
import { computeTeamCapacity } from '../compute/teamCapacity.js';
import type { JsonFileStore } from '../storage/jsonFileStore.js';

const isIsoDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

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

async function computeCapacityForScope(store: JsonFileStore, scopeId: string, startDate: string, endDate: string) {
  const config = await readCapacityConfig(store);
  const dates = workingDaysInRange(startDate, endDate);
  const [absenceEvents, allOverrides] = await Promise.all([
    readAbsenceSnapshot(store),
    readCapacityOverrides(store),
  ]);
  const overrides = allOverrides[scopeId] ?? {};

  // O %Testes só desconta os dias finais do Time de Codificação (reserva o fim da sprint pra fase
  // de testes) — o Time de Teste em si não perde dias por causa dele.
  const codingMembers = buildRoster('coding', config.codingMembers, dates, absenceEvents, overrides, config.reworkPercent);
  const testingMembers = buildRoster('testing', config.testingMembers, dates, absenceEvents, overrides);
  const result = computeTeamCapacity(config, codingMembers, testingMembers);

  return {
    workingDays: dates,
    config,
    coding: { ...result.coding, members: codingMembers },
    testing: { ...result.testing, members: testingMembers },
    testHoursSurplus: result.testHoursSurplus,
    testPointsConverted: result.testPointsConverted,
    totalPoints: result.totalPoints,
  };
}

/** Mesma conta de `computeCapacityForScope`, mas com config/time/período informados na hora —
 * usada pra editar um planejamento já salvo no histórico (mesmas opções de quando se cadastra uma
 * capacidade, só que operando num retrato antigo em vez da configuração/overrides ao vivo). Usa o
 * calendário de ausências de hoje como ponto de partida — como é um retrato velho sendo corrigido,
 * não dá pra saber os ajustes manuais (overrides) daquela época, então começa sem nenhum e a pessoa
 * ajusta a grade de novo se precisar. */
async function computeCapacityPreview(
  store: JsonFileStore,
  config: CapacityConfig,
  codingMemberNames: string[],
  testingMemberNames: string[],
  startDate: string,
  endDate: string,
) {
  const dates = workingDaysInRange(startDate, endDate);
  const absenceEvents = await readAbsenceSnapshot(store);

  const codingMembers = buildRoster('coding', codingMemberNames, dates, absenceEvents, {}, config.reworkPercent);
  const testingMembers = buildRoster('testing', testingMemberNames, dates, absenceEvents, {});
  const result = computeTeamCapacity(config, codingMembers, testingMembers);

  return {
    workingDays: dates,
    config,
    coding: { ...result.coding, members: codingMembers },
    testing: { ...result.testing, members: testingMembers },
    testHoursSurplus: result.testHoursSurplus,
    testPointsConverted: result.testPointsConverted,
    totalPoints: result.totalPoints,
  };
}

function parseCapacityConfigBody(body: Record<string, unknown>): CapacityConfig | null {
  const hoursPerDay = parsePositiveNumber(body.hoursPerDay);
  const hoursPerPointCoding = parsePositiveNumber(body.hoursPerPointCoding);
  const hoursPerPointTest = parsePositiveNumber(body.hoursPerPointTest);
  const incidentsPercent = parsePercent(body.incidentsPercent);
  const reworkPercent = parsePercent(body.reworkPercent);
  const codingMembers = parseMemberList(body.codingMembers);
  const testingMembers = parseMemberList(body.testingMembers);
  if (
    hoursPerDay === undefined ||
    hoursPerPointCoding === undefined ||
    hoursPerPointTest === undefined ||
    incidentsPercent === undefined ||
    reworkPercent === undefined ||
    codingMembers === undefined ||
    testingMembers === undefined
  ) {
    return null;
  }
  return { hoursPerDay, hoursPerPointCoding, hoursPerPointTest, incidentsPercent, reworkPercent, codingMembers, testingMembers };
}

export function capacityRouter(store: JsonFileStore): Router {
  const router = Router();

  router.get('/team-capacity/config', async (_req, res) => {
    res.json(await readCapacityConfig(store));
  });

  router.post('/team-capacity/config', async (req, res) => {
    const body = req.body ?? {};

    try {
      const next = await updateCapacityConfig(store, (current): CapacityConfig => ({
        hoursPerDay: parsePositiveNumber(body.hoursPerDay) ?? current.hoursPerDay,
        hoursPerPointCoding: parsePositiveNumber(body.hoursPerPointCoding) ?? current.hoursPerPointCoding,
        hoursPerPointTest: parsePositiveNumber(body.hoursPerPointTest) ?? current.hoursPerPointTest,
        incidentsPercent: parsePercent(body.incidentsPercent) ?? current.incidentsPercent,
        reworkPercent: parsePercent(body.reworkPercent) ?? current.reworkPercent,
        codingMembers: parseMemberList(body.codingMembers) ?? current.codingMembers,
        testingMembers: parseMemberList(body.testingMembers) ?? current.testingMembers,
      }));
      res.json(next);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao salvar a configuração de capacidade.' });
    }
  });

  router.post('/team-capacity/:scopeId/compute', async (req, res) => {
    const { scopeId } = req.params;
    const startDate = typeof req.body?.startDate === 'string' ? req.body.startDate : '';
    const endDate = typeof req.body?.endDate === 'string' ? req.body.endDate : '';
    if (!isIsoDate(startDate) || !isIsoDate(endDate) || endDate < startDate) {
      res.status(400).json({ error: 'Informe "startDate" e "endDate" (AAAA-MM-DD), com a data fim igual ou depois da data início.' });
      return;
    }

    try {
      const result = await computeCapacityForScope(store, scopeId, startDate, endDate);
      const absenceEvents = await readAbsenceSnapshot(store);
      const members = [...new Set([...result.config.codingMembers, ...result.config.testingMembers])];
      res.json({ ...result, absenceWarnings: findAmbiguousAbsenceMatches(members, absenceEvents) });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Erro ao calcular a capacidade do time.' });
    }
  });

  router.post('/team-capacity/preview', async (req, res) => {
    const body = req.body ?? {};
    const startDate = typeof body.startDate === 'string' ? body.startDate : '';
    const endDate = typeof body.endDate === 'string' ? body.endDate : '';
    if (!isIsoDate(startDate) || !isIsoDate(endDate) || endDate < startDate) {
      res.status(400).json({ error: 'Informe "startDate" e "endDate" (AAAA-MM-DD), com a data fim igual ou depois da data início.' });
      return;
    }
    const config = parseCapacityConfigBody(body);
    if (!config) {
      res.status(400).json({ error: 'Informe horas por dia, H/PT codificação, H/PT teste, % incidentes, % retrabalho e os times.' });
      return;
    }

    try {
      const result = await computeCapacityPreview(store, config, config.codingMembers, config.testingMembers, startDate, endDate);
      const absenceEvents = await readAbsenceSnapshot(store);
      const members = [...new Set([...config.codingMembers, ...config.testingMembers])];
      res.json({ ...result, absenceWarnings: findAmbiguousAbsenceMatches(members, absenceEvents) });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Erro ao calcular a prévia de capacidade.' });
    }
  });

  router.get('/team-capacity/history', async (_req, res) => {
    res.json(await readCapacityHistory(store));
  });

  router.get('/team-capacity/:scopeId/history', async (req, res) => {
    const { scopeId } = req.params;
    const history = await readCapacityHistory(store);
    res.json(history.filter((entry) => entry.scopeId === scopeId));
  });

  router.post('/team-capacity/:scopeId/history', async (req, res) => {
    const { scopeId } = req.params;
    const body = req.body ?? {};
    const startDate = typeof body.startDate === 'string' ? body.startDate : '';
    const endDate = typeof body.endDate === 'string' ? body.endDate : '';
    if (!isIsoDate(startDate) || !isIsoDate(endDate) || endDate < startDate) {
      res.status(400).json({ error: 'Informe "startDate" e "endDate" (AAAA-MM-DD), com a data fim igual ou depois da data início.' });
      return;
    }
    // Opcionais — quem está calculando sabe o nome das sprints e o planejamento aberto, o servidor
    // não (só tem o `scopeId`, ids crus). Sem eles, a entrada fica só com o `scopeId` pra exibição.
    const sprintNames = typeof body.sprintNames === 'string' ? body.sprintNames : undefined;
    const planId = typeof body.planId === 'string' ? body.planId : undefined;
    const planName = typeof body.planName === 'string' ? body.planName : undefined;

    try {
      let snapshot: Omit<Awaited<ReturnType<typeof computeCapacityForScope>>, 'workingDays'>;
      // Retrato completo (vindo da tela de editar um planejamento salvo, que recalcula com
      // config/times próprios em vez da config/overrides ao vivo do `scopeId`) — grava como entrada
      // nova sem recalcular ao vivo, senão perderia os ajustes feitos na edição.
      if (body.config !== undefined || body.coding !== undefined || body.testing !== undefined) {
        const config = parseCapacityConfigBody(body.config ?? {});
        if (
          !config ||
          !body.coding ||
          !body.testing ||
          typeof body.testHoursSurplus !== 'number' ||
          typeof body.testPointsConverted !== 'number' ||
          typeof body.totalPoints !== 'number'
        ) {
          res.status(400).json({
            error: 'Retrato completo inválido — informe config, coding, testing, testHoursSurplus, testPointsConverted e totalPoints.',
          });
          return;
        }
        snapshot = {
          config,
          coding: body.coding,
          testing: body.testing,
          testHoursSurplus: body.testHoursSurplus,
          testPointsConverted: body.testPointsConverted,
          totalPoints: body.totalPoints,
        };
      } else {
        const { workingDays: _workingDays, ...computed } = await computeCapacityForScope(store, scopeId, startDate, endDate);
        snapshot = computed;
      }
      const entry = await appendCapacityHistoryEntry(store, { scopeId, startDate, endDate, ...snapshot, sprintNames, planId, planName });
      res.json(entry);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Erro ao salvar o planejamento de capacidade.' });
    }
  });

  router.post('/team-capacity/history/:id', async (req, res) => {
    const { id } = req.params;
    const body = req.body ?? {};
    const patch: CapacityHistoryEntryPatch = {};

    if (body.startDate !== undefined) {
      if (!isIsoDate(body.startDate)) {
        res.status(400).json({ error: '"startDate" deve estar no formato AAAA-MM-DD.' });
        return;
      }
      patch.startDate = body.startDate;
    }
    if (body.endDate !== undefined) {
      if (!isIsoDate(body.endDate)) {
        res.status(400).json({ error: '"endDate" deve estar no formato AAAA-MM-DD.' });
        return;
      }
      patch.endDate = body.endDate;
    }
    if (body.totalPoints !== undefined) {
      if (typeof body.totalPoints !== 'number' || !Number.isFinite(body.totalPoints) || body.totalPoints < 0) {
        res.status(400).json({ error: '"totalPoints" deve ser um número maior ou igual a zero.' });
        return;
      }
      patch.totalPoints = body.totalPoints;
    }
    if (patch.startDate && patch.endDate && patch.endDate < patch.startDate) {
      res.status(400).json({ error: 'A data fim deve ser igual ou depois da data início.' });
      return;
    }

    // Edição completa (vinda da tela de editar planejamento, que recalcula com as mesmas opções de
    // cadastrar uma capacidade) — substitui config/time/breakdown inteiros, não só período/total.
    if (body.config !== undefined || body.coding !== undefined || body.testing !== undefined) {
      const config = parseCapacityConfigBody(body.config ?? {});
      if (!config || !body.coding || !body.testing || typeof body.testHoursSurplus !== 'number' || typeof body.testPointsConverted !== 'number') {
        res.status(400).json({ error: 'Retrato completo inválido — informe config, coding, testing, testHoursSurplus e testPointsConverted.' });
        return;
      }
      patch.config = config;
      patch.coding = body.coding;
      patch.testing = body.testing;
      patch.testHoursSurplus = body.testHoursSurplus;
      patch.testPointsConverted = body.testPointsConverted;
    }

    try {
      const updated = await updateCapacityHistoryEntry(store, id, patch);
      if (!updated) {
        res.status(404).json({ error: 'Planejamento não encontrado no histórico.' });
        return;
      }
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao editar o planejamento salvo.' });
    }
  });

  router.delete('/team-capacity/history/:id', async (req, res) => {
    const { id } = req.params;
    try {
      const found = await deleteCapacityHistoryEntry(store, id);
      if (!found) {
        res.status(404).json({ error: 'Planejamento não encontrado no histórico.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao excluir o planejamento salvo.' });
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
      await updateCapacityOverrides(store, (state) => {
        const scopeState = { ...(state[scopeId] ?? {}) };
        scopeState[overrideKey(role, member, date)] = available;
        return { ...state, [scopeId]: scopeState };
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao salvar o ajuste manual.' });
    }
  });

  return router;
}
