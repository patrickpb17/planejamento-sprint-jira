import type {
  BacklogResponse,
  CapacityConfig,
  CapacityHistoryEntry,
  PlanningHistoryEntry,
  PlanningRecord,
  ProductBacklogItem,
  RoleCapacity,
  SprintOption,
  TeamCapacityResponse,
} from '../types.js';

export class ApiError extends Error {}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(body?.error ?? `Erro ${res.status} ao chamar ${path}`);
  }
  return body as T;
}

export interface AppConfig {
  vertical: string | null;
  jiraUsername: string | null;
  jiraPasswordSet: boolean;
}

export interface SaveConfigInput {
  vertical: string;
  jiraUsername: string;
  /** Em branco na edição mantém a senha já salva. */
  jiraPassword: string;
}

export function getConfig(): Promise<AppConfig> {
  return request<AppConfig>('/config');
}

export function saveConfig(input: SaveConfigInput): Promise<AppConfig> {
  return request<AppConfig>('/config', { method: 'POST', body: JSON.stringify(input) });
}

export function getSprints(): Promise<{ sprints: SprintOption[] }> {
  return request<{ sprints: SprintOption[] }>('/sprints');
}

export function getPlanningRecords(): Promise<{ items: PlanningRecord[] }> {
  return request<{ items: PlanningRecord[] }>('/planning-records');
}

export function createPlanningRecord(input: { name: string; date: string; sprintIds: string[] }): Promise<PlanningRecord> {
  return request<PlanningRecord>('/planning-records', { method: 'POST', body: JSON.stringify(input) });
}

export function deletePlanningRecord(id: string): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/planning-records/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function renamePlanningRecord(id: string, name: string): Promise<PlanningRecord> {
  return request<PlanningRecord>(`/planning-records/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ name }),
  });
}

/** Substitui a lista de sprints de um cadastro já salvo — usado pra adicionar mais uma sprint a um
 * planejamento existente sem precisar criar um cadastro novo (`ids` deve vir com as sprints
 * atuais + as novas, já sem duplicar). */
export function updatePlanningRecordSprintIds(id: string, sprintIds: string[]): Promise<PlanningRecord> {
  return request<PlanningRecord>(`/planning-records/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ sprintIds }),
  });
}

/** `sprintIds` com mais de um id unifica várias sprints num backlog só. */
export function getBacklog(sprintIds: string[]): Promise<BacklogResponse> {
  const params = new URLSearchParams();
  for (const id of sprintIds) params.append('sprintId', id);
  return request<BacklogResponse>(`/backlog?${params.toString()}`);
}

export function saveBacklogOrder(scopeId: string, orderedKeys: string[]): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/backlog/${encodeURIComponent(scopeId)}/order`, {
    method: 'POST',
    body: JSON.stringify({ orderedKeys }),
  });
}

export function saveSelection(scopeId: string, key: string, selected: boolean): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/backlog/${encodeURIComponent(scopeId)}/selection`, {
    method: 'POST',
    body: JSON.stringify({ key, selected }),
  });
}

export function saveHoursPerPf(scopeId: string, hoursPerPf: number): Promise<{ ok: true; hoursPerPf: number }> {
  return request<{ ok: true; hoursPerPf: number }>(`/backlog/${encodeURIComponent(scopeId)}/hours-per-pf`, {
    method: 'POST',
    body: JSON.stringify({ hoursPerPf }),
  });
}

export function savePlannedPoints(scopeId: string, plannedPoints: number): Promise<{ ok: true; plannedPoints: number }> {
  return request<{ ok: true; plannedPoints: number }>(`/backlog/${encodeURIComponent(scopeId)}/planned-points`, {
    method: 'POST',
    body: JSON.stringify({ plannedPoints }),
  });
}

export function getCapacityConfig(): Promise<CapacityConfig> {
  return request<CapacityConfig>('/team-capacity/config');
}

export function saveCapacityConfig(input: Partial<CapacityConfig>): Promise<CapacityConfig> {
  return request<CapacityConfig>('/team-capacity/config', { method: 'POST', body: JSON.stringify(input) });
}

export function computeTeamCapacity(scopeId: string, startDate: string, endDate: string): Promise<TeamCapacityResponse> {
  return request<TeamCapacityResponse>(`/team-capacity/${encodeURIComponent(scopeId)}/compute`, {
    method: 'POST',
    body: JSON.stringify({ startDate, endDate }),
  });
}

/** Mesmo cálculo de `computeTeamCapacity`, mas com config/time/período informados na hora, sem
 * depender da configuração ao vivo — usado pra editar um planejamento já salvo no histórico. */
export function previewTeamCapacity(
  config: CapacityConfig,
  startDate: string,
  endDate: string,
): Promise<TeamCapacityResponse> {
  return request<TeamCapacityResponse>('/team-capacity/preview', {
    method: 'POST',
    body: JSON.stringify({ ...config, startDate, endDate }),
  });
}

export function saveStoryPoints(issueKey: string, storyPoints: number): Promise<{ ok: true; storyPoints: number }> {
  return request<{ ok: true; storyPoints: number }>(`/backlog/story/${encodeURIComponent(issueKey)}/story-points`, {
    method: 'POST',
    body: JSON.stringify({ storyPoints }),
  });
}

export function getCapacityHistory(scopeId: string): Promise<CapacityHistoryEntry[]> {
  return request<CapacityHistoryEntry[]>(`/team-capacity/${encodeURIComponent(scopeId)}/history`);
}

export function getAllCapacityHistory(): Promise<CapacityHistoryEntry[]> {
  return request<CapacityHistoryEntry[]>('/team-capacity/history');
}

export function saveCapacityHistoryEntry(
  scopeId: string,
  startDate: string,
  endDate: string,
  context?: {
    sprintNames?: string;
    planId?: string;
    planName?: string;
    /** Retrato completo já calculado (ex.: vindo da tela de editar um planejamento salvo, com
     * config/times próprios) — quando informado, o servidor grava esse retrato como entrada nova em
     * vez de recalcular ao vivo a partir do `scopeId`. */
    config?: CapacityConfig;
    coding?: RoleCapacity;
    testing?: RoleCapacity;
    testHoursSurplus?: number;
    testPointsConverted?: number;
    totalPoints?: number;
  },
): Promise<CapacityHistoryEntry> {
  return request<CapacityHistoryEntry>(`/team-capacity/${encodeURIComponent(scopeId)}/history`, {
    method: 'POST',
    body: JSON.stringify({ startDate, endDate, ...context }),
  });
}

export function updateCapacityHistoryEntry(
  id: string,
  patch: Partial<Omit<CapacityHistoryEntry, 'id' | 'savedAt' | 'scopeId'>>,
): Promise<CapacityHistoryEntry> {
  return request<CapacityHistoryEntry>(`/team-capacity/history/${encodeURIComponent(id)}`, {
    method: 'POST',
    body: JSON.stringify(patch),
  });
}

export function deleteCapacityHistoryEntry(id: string): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/team-capacity/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function getPrioritizedProductBacklog(): Promise<{ items: ProductBacklogItem[] }> {
  return request<{ items: ProductBacklogItem[] }>('/product-backlog/prioritized');
}

export interface AvailableProductBacklogPage {
  items: ProductBacklogItem[];
  total: number;
  hasMore: boolean;
}

export function searchAvailableProductBacklog(search: string, startAt: number, maxResults: number): Promise<AvailableProductBacklogPage> {
  const params = new URLSearchParams({
    search,
    startAt: String(startAt),
    maxResults: String(maxResults),
  });
  return request<AvailableProductBacklogPage>(`/product-backlog/available?${params.toString()}`);
}

export function getPlanningHistory(): Promise<{ items: PlanningHistoryEntry[] }> {
  return request<{ items: PlanningHistoryEntry[] }>('/planning-history');
}

/** `ids` no formato `${scopeId}::${key}` — o mesmo usado como `key` de cada linha na tela de
 * Planejados. Remove do histórico; se a sprint ainda estiver aberta e a story ainda marcada no plano
 * dela, a entrada pode voltar sozinha na próxima vez que o backlog dessa sprint for consultado. */
export function removePlanningHistoryEntries(ids: string[]): Promise<{ ok: true }> {
  return request<{ ok: true }>('/planning-history/remove', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  });
}

export function syncPlanningHistory(
  scopeId: string,
  upsert: Omit<PlanningHistoryEntry, 'scopeId' | 'confirmedAt'>[],
  remove: string[],
): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/backlog/${encodeURIComponent(scopeId)}/planning-history/sync`, {
    method: 'POST',
    body: JSON.stringify({ upsert, remove }),
  });
}

/** `sprintId`, quando informado, também atribui a story a essa sprint de verdade no Jira (não só
 * neste painel) — omitido quando não dá pra saber qual sprint real usar (ex.: mais de uma sprint
 * selecionada, nenhuma delas ativa). */
export function addProductBacklogItem(scopeId: string, key: string, sprintId?: string): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/backlog/${encodeURIComponent(scopeId)}/product-backlog`, {
    method: 'POST',
    body: JSON.stringify({ key, sprintId }),
  });
}

/** Remove do plano um item que tinha sido trazido do backlog geral do produto, devolvendo-o pra lá
 * (só faz sentido pra itens sem sprint própria no Jira — `item.sprintId === ''`). */
export function removeProductBacklogItem(scopeId: string, key: string): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/backlog/${encodeURIComponent(scopeId)}/product-backlog/remove`, {
    method: 'POST',
    body: JSON.stringify({ key }),
  });
}

export function saveCapacityOverride(
  scopeId: string,
  role: 'coding' | 'testing',
  member: string,
  date: string,
  available: boolean,
): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/team-capacity/${encodeURIComponent(scopeId)}/override`, {
    method: 'POST',
    body: JSON.stringify({ role, member, date, available }),
  });
}
