import type { JiraCredentials } from '../mcp/client.js';
import { searchAllIssues } from './searchAllIssues.js';
import { parseAllSprintFields } from './parseSprintField.js';
import { quoteJql } from './quoteJql.js';
import type { SprintOption } from '../domain/types.js';

interface SprintSearchHit {
  customfield_10001?: string[];
}

/** Extrai e deduplica as sprints ABERTAS ou FUTURAS referenciadas nas issues — sprints fechadas já
 * rodaram e não fazem sentido pra planejamento/priorização de backlog. Ordenado da mais recente pra
 * mais antiga (pela data de início). */
export function extractPlanningSprints(issues: SprintSearchHit[]): SprintOption[] {
  const map = new Map<string, SprintOption>();
  for (const issue of issues) {
    for (const sprint of parseAllSprintFields(issue.customfield_10001)) {
      if (sprint.state === 'CLOSED') continue;
      if (map.has(sprint.id)) continue;
      map.set(sprint.id, {
        id: sprint.id,
        name: sprint.name,
        state: sprint.state,
        startDate: sprint.startDate,
        endDate: sprint.endDate,
      });
    }
  }
  return [...map.values()].sort((a, b) => b.startDate.localeCompare(a.startDate));
}

/** Busca leve (só o campo de sprint) pra listar as sprints abertas/futuras disponíveis pra uma
 * vertical — usada pra popular o seletor do painel de planejamento antes de carregar o backlog de
 * alguma sprint escolhida. */
export async function discoverSprints(vertical: string, credentials: JiraCredentials): Promise<SprintOption[]> {
  const issues = await searchAllIssues<SprintSearchHit>(
    `vertical = ${quoteJql(vertical)} AND issuetype = Story AND (sprint in openSprints() OR sprint in futureSprints())`,
    ['customfield_10001'],
    credentials,
  );
  return extractPlanningSprints(issues);
}
