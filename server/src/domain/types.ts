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
  /** Pontos de função (PF) estimados — campo "Story Points" do Jira. Null quando ainda não estimada. */
  storyPoints: number | null;
  /** Nome da exigência legal/regulatória que esta story atende (campo "Exigência" do Jira). Null quando não é. */
  legalRequirement: string | null;
  /** Data-limite (YYYY-MM-DD) de entrega da exigência. Pode ser null mesmo com legalRequirement preenchido. */
  legalDeadline: string | null;
  labels: string[];
  /** Solicitante (reporter/PO) da story no Jira. */
  reporter: string | null;
  assignee: string | null;
  group: BacklogGroup;
  /** Posição de prioridade dentro do backlog unificado (0 = mais prioritária) — ordem local salva no painel. */
  priorityOrder: number;
  /** Se a story está marcada pra entrar no plano da sprint (local, salvo no painel). */
  selected: boolean;
  /** Sprint de origem da story — relevante quando o painel unifica mais de uma sprint. */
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
  /** Totais das stories marcadas (selecionadas) pro plano da sprint — PF × horas/PF. */
  plan: PlanTotals;
}

export interface BacklogResponse {
  /** Identifica o conjunto de sprints combinado nesta consulta — usado pra salvar ordem/seleção/config. */
  scopeId: string;
  items: BacklogItem[];
  totals: BacklogTotals;
  /** Horas de trabalho por ponto de função configuradas pro planejamento deste conjunto de sprints. */
  hoursPerPf: number;
  /** Quantidade total de pontos planejada (capacidade), informada manualmente. Null quando ainda não definida. */
  plannedPoints: number | null;
}
