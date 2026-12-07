import { callJiraTool, type JiraCredentials } from '../mcp/client.js';
import { searchAllIssues } from './searchAllIssues.js';
import { quoteJql } from './quoteJql.js';

const STORY_POINTS_FIELD = 'customfield_10006';
const LEGAL_REQUIREMENT_FIELD = 'customfield_10212';
const PRIORITIZED_FIELD = '"Priorizado"';

interface ProductBacklogHit {
  key: string;
  summary: string;
  [STORY_POINTS_FIELD]?: number | null;
  [LEGAL_REQUIREMENT_FIELD]?: { value: string } | null;
}

export interface ProductBacklogItem {
  key: string;
  summary: string;
  storyPoints: number | null;
  /** Nome da exigência legal/regulatória (campo "Exigência") — decide o grupo (legislacao/melhoria)
   * quando o item é puxado pra dentro do plano. */
  legalRequirement: string | null;
}

function mapHit(hit: ProductBacklogHit): ProductBacklogItem {
  return {
    key: hit.key,
    summary: hit.summary,
    storyPoints: hit[STORY_POINTS_FIELD] ?? null,
    legalRequirement: hit[LEGAL_REQUIREMENT_FIELD]?.value ?? null,
  };
}

/** Base da JQL do backlog geral do produto: Stories que não estão em nenhuma sprint e não estão
 * concluídas, filtradas pela mesma Vertical (campo customizado) usada no resto do painel — não o
 * campo nativo de projeto do Jira. Uma Vertical pode abranger mais de um projeto/"sistema" (ex.:
 * Compras e Frotas), e é assim que o backlog do produto fica unificado entre eles, igual já
 * acontece pro board ao vivo e pro seletor de sprints (`fetchBacklog.ts`/`discoverSprints.ts`). */
function baseJql(vertical: string): string {
  return `vertical = ${quoteJql(vertical)} AND issuetype = Story AND sprint is EMPTY AND statusCategory != Done`;
}

/**
 * As Stories já marcadas como "Priorizado = Sim" no Jira, na ordem em que aparecem em "Solicitações
 * priorizadas" — confirmado na prática que essa ordem é o Rank nativo do Jira (LexoRank), e que
 * clicar "Adicionar na priorização" nessa tela é o que marca `Priorizado = Sim` (sem mexer no Rank).
 * Lista tipicamente pequena (curada à mão), então busca tudo de uma vez.
 */
export async function fetchPrioritizedProductBacklog(
  vertical: string,
  credentials: JiraCredentials,
): Promise<ProductBacklogItem[]> {
  const hits = await searchAllIssues<ProductBacklogHit>(
    `${baseJql(vertical)} AND ${PRIORITIZED_FIELD} = Sim ORDER BY Rank ASC`,
    [STORY_POINTS_FIELD, LEGAL_REQUIREMENT_FIELD],
    credentials,
  );
  return hits.map(mapHit);
}

export interface AvailableProductBacklogPage {
  items: ProductBacklogItem[];
  total: number;
  hasMore: boolean;
}

const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9]*-\d+$/;

/**
 * O restante do backlog do projeto (ainda não priorizado) — pode ter centenas/milhares de itens,
 * então pagina e aceita um texto de busca (por chave exata, ex. "COM-62958", ou por palavras do
 * resumo).
 */
export async function searchAvailableProductBacklog(
  vertical: string,
  search: string,
  startAt: number,
  maxResults: number,
  credentials: JiraCredentials,
): Promise<AvailableProductBacklogPage> {
  const trimmed = search.trim();
  let jql = `${baseJql(vertical)} AND (${PRIORITIZED_FIELD} is EMPTY OR ${PRIORITIZED_FIELD} != Sim)`;
  if (trimmed) {
    jql += ISSUE_KEY_PATTERN.test(trimmed)
      ? ` AND key = ${quoteJql(trimmed)}`
      : ` AND summary ~ ${quoteJql(`${trimmed}*`)}`;
  }
  jql += ' ORDER BY Rank ASC';

  const page = await callJiraTool<{ issues: ProductBacklogHit[]; total: number; hasMore: boolean }>(
    'search_issues',
    { jql, maxResults, startAt, extraFields: [STORY_POINTS_FIELD, LEGAL_REQUIREMENT_FIELD], response_format: 'detailed' },
    credentials,
  );
  return { items: page.issues.map(mapHit), total: page.total, hasMore: page.hasMore };
}
