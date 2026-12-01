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
