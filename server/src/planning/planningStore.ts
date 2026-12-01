import { readFile, rename, writeFile } from 'node:fs/promises';

export const DEFAULT_HOURS_PER_PF = 4;

export interface ScopePlanningState {
  /** Horas de trabalho por ponto de função usadas no planejamento deste conjunto de sprints. Null usa o padrão. */
  hoursPerPf: number | null;
  /** Quantidade total de pontos planejada (capacidade), informada manualmente. Null quando ainda não definida. */
  plannedPoints: number | null;
  /** Chaves das issues marcadas pra entrar no plano da sprint. */
  selectedKeys: string[];
}

export type PlanningState = Record<string, ScopePlanningState>;

function emptyScopeState(): ScopePlanningState {
  return { hoursPerPf: null, plannedPoints: null, selectedKeys: [] };
}

export async function readPlanningState(path: string): Promise<PlanningState> {
  try {
    const raw = await readFile(path, 'utf-8');
    return JSON.parse(raw) as PlanningState;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT' || err instanceof SyntaxError) {
      return {};
    }
    throw err;
  }
}

export async function writePlanningState(path: string, state: PlanningState): Promise<void> {
  const tmpPath = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmpPath, JSON.stringify(state, null, 2) + '\n', 'utf-8');
  await rename(tmpPath, path);
}

export function getScopePlanningState(state: PlanningState, scopeId: string): ScopePlanningState {
  return state[scopeId] ?? emptyScopeState();
}
