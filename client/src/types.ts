export interface SprintOption {
  id: string;
  name: string;
  state: string;
  startDate: string;
  endDate: string;
}

export type BacklogGroup = 'legislacao' | 'melhoria';

export interface BacklogItem {
  key: string;
  url: string;
  summary: string;
  status: string;
  statusCategory: string;
  storyPoints: number | null;
  legalRequirement: string | null;
  legalDeadline: string | null;
  labels: string[];
  reporter: string | null;
  assignee: string | null;
  group: BacklogGroup;
  priorityOrder: number;
  selected: boolean;
  sprintId: string;
  sprintName: string;
  /** Se foi trazida pro plano desta sprint pelo Backlog do Produto (em vez de já estar na sprint no
   * Jira) — controla o botão "Remover do plano", que só faz sentido pra essas. */
  fromProductBacklog: boolean;
}

export interface GroupTotals {
  count: number;
  estimatedCount: number;
  totalPf: number;
}

export interface PlanTotals {
  count: number;
  totalPf: number;
  totalHours: number;
}

export interface BacklogTotals {
  totalStories: number;
  estimatedStories: number;
  totalPf: number;
  byGroup: Record<BacklogGroup, GroupTotals>;
  plan: PlanTotals;
}

export interface BacklogResponse {
  scopeId: string;
  items: BacklogItem[];
  totals: BacklogTotals;
  hoursPerPf: number;
  plannedPoints: number | null;
}

/** Item leve do backlog geral do produto (fora de qualquer sprint) — usado só na coluna de
 * consulta/arrastar, não tem todos os campos de `BacklogItem`. */
export interface ProductBacklogItem {
  key: string;
  summary: string;
  storyPoints: number | null;
  legalRequirement: string | null;
}

/** Um retrato de "isso foi confirmado como planejado" — guardado à parte do backlog ao vivo porque,
 * uma vez que a sprint fecha, o Jira para de devolvê-la e o painel perde acesso a ela. */
export interface PlanningHistoryEntry {
  key: string;
  scopeId: string;
  sprintNames: string;
  sprintStartDate: string;
  summary: string;
  status: string;
  statusCategory: string;
  storyPoints: number | null;
  group: BacklogGroup;
  confirmedAt: string;
  /** Cadastro de planejamento de onde isso foi confirmado — ausente em entradas de antes dessa
   * ligação existir, que continuam aparecendo soltas por sprint. */
  planId?: string;
  /** Retrato do nome do cadastro no momento da confirmação — sobrevive a ele ser renomeado ou
   * apagado depois. */
  planName?: string;
}

export interface CapacityConfig {
  hoursPerDay: number;
  hoursPerPointCoding: number;
  hoursPerPointTest: number;
  /** Fração (0 a 1). */
  incidentsPercent: number;
  /** Fração (0 a 1). */
  reworkPercent: number;
  codingMembers: string[];
  testingMembers: string[];
}

export interface CapacityMember {
  name: string;
  /** Um valor por dia de `TeamCapacityResponse.workingDays`. */
  days: boolean[];
}

export interface RoleCapacity {
  daysAllocated: number;
  hours: number;
  planningHours: number;
  reviewHours: number;
  retroHours: number;
  availableHours: number;
  points: number;
  adjustedPoints: number;
  members: CapacityMember[];
}

/** Um nome cadastrado (geralmente só o primeiro nome) que bateu com mais de uma pessoa diferente
 * no calendário de ausências sincronizado — sinal de que a marcação automática de férias pode
 * estar pegando a ausência de outra pessoa de mesmo nome. */
export interface AbsenceAmbiguityWarning {
  member: string;
  matchedNames: string[];
}

export interface TeamCapacityResponse {
  workingDays: string[];
  config: CapacityConfig;
  coding: RoleCapacity;
  testing: RoleCapacity;
  testHoursSurplus: number;
  testPointsConverted: number;
  totalPoints: number;
  absenceWarnings: AbsenceAmbiguityWarning[];
}

/** Cadastro nomeado de "quais sprints eu uso pra planejar" — pra reabrir o mesmo conjunto depois
 * sem precisar marcar os checkboxes de novo (sobrevive a F5, fechar e abrir o painel). */
export interface PlanningRecord {
  id: string;
  name: string;
  date: string;
  sprintIds: string[];
  createdAt: string;
}

export interface CapacityHistoryEntry {
  id: string;
  scopeId: string;
  savedAt: string;
  startDate: string;
  endDate: string;
  config: CapacityConfig;
  coding: RoleCapacity;
  testing: RoleCapacity;
  testHoursSurplus: number;
  testPointsConverted: number;
  totalPoints: number;
  /** Nome(s) da(s) sprint(s) deste escopo, pra exibição — ausente em entradas de antes dessa
   * ligação existir, que continuam mostrando só o `scopeId` cru. */
  sprintNames?: string;
  /** Cadastro de planejamento de onde isso foi calculado, e um retrato do nome dele (sobrevive a
   * ele ser renomeado ou apagado depois) — também ausente em entradas antigas. */
  planId?: string;
  planName?: string;
}
