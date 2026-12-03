import { callJiraTool, type JiraCredentials } from '../mcp/client.js';
import { searchAllIssues } from './searchAllIssues.js';
import { mapWithConcurrency } from './mapWithConcurrency.js';
import { parseAllSprintFields } from './parseSprintField.js';
import { quoteJql } from './quoteJql.js';

const GET_ISSUE_CONCURRENCY = 6;

interface StorySearchHit {
  key: string;
  /** Campo "Exigência": nome da exigência legal/regulatória atendida, quando a story é uma. */
  customfield_10212?: { value: string } | null;
  /** Campo "Data final": data-limite (YYYY-MM-DD) de entrega da exigência. */
  customfield_21800?: string | null;
  /** Campo "Sprint", usado pra identificar de qual das sprints pedidas cada story veio (quando o
   * painel unifica mais de uma). */
  customfield_10001?: string[];
}

interface StoryDetail {
  key: string;
  summary: string;
  status: string;
  statusCategory: string;
  storyPoints: number | null;
  assignee: string | null;
  reporter: string | null;
  labels?: string[];
}

export interface RawBacklogStory {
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
  sprintId: string;
  sprintName: string;
  /** Data de início da sprint de origem (YYYY-MM-DD) — usada só pra ordenar o histórico de
   * planejamento ("mais recente primeiro"), não aparece na tela de backlog em si. */
  sprintStartDate: string;
}

/** Entre as sprints do campo "Sprint" de uma issue, acha a que bate com alguma das sprints pedidas
 * (`requestedIds`) — necessário pq uma issue carrega todas as sprints por onde já passou, não só a
 * atual. Cai na última do campo se nenhuma bater (não deveria ocorrer dada a JQL `sprint in (...)`). */
function resolveRequestedSprint(
  raw: string[] | undefined,
  requestedIds: Set<string>,
): { id: string; name: string; startDate: string } {
  const parsed = parseAllSprintFields(raw);
  const match = parsed.find((s) => requestedIds.has(s.id));
  const chosen = match ?? parsed[parsed.length - 1];
  return chosen ? { id: chosen.id, name: chosen.name, startDate: chosen.startDate } : { id: '', name: '', startDate: '' };
}

/** Busca as Stories de uma ou mais sprints (pelos ids do Jira) de uma vertical, com PF, exigência
 * legal e labels — mesmos campos/estratégia (2 buscas: search_issues leve pra exigência + get_issue
 * por story pra PF/labels/solicitante) usados no painel de acompanhamento de sprint. */
export async function fetchBacklogStories(
  vertical: string,
  sprintIds: string[],
  credentials: JiraCredentials,
): Promise<RawBacklogStory[]> {
  const baseUrl = requireEnv('JIRA_BASE_URL').replace(/\/$/, '');
  const requestedIds = new Set(sprintIds);

  const storyHits = await searchAllIssues<StorySearchHit>(
    `vertical = ${quoteJql(vertical)} AND issuetype = Story AND sprint in (${sprintIds.join(',')})`,
    ['customfield_10212', 'customfield_21800', 'customfield_10001'],
    credentials,
  );

  const extraInfoByKey = new Map(
    storyHits.map((hit) => [
      hit.key,
      {
        legalRequirement: hit.customfield_10212?.value ?? null,
        legalDeadline: hit.customfield_21800 ?? null,
        sprint: resolveRequestedSprint(hit.customfield_10001, requestedIds),
      },
    ]),
  );

  return fetchStoryDetails(storyHits, extraInfoByKey, baseUrl, credentials);
}

const EMPTY_SPRINT = { id: '', name: '', startDate: '' };

/** Busca Stories por chave explícita (não por sprint) — usado pra trazer pro backlog de uma sprint
 * itens puxados do backlog geral do produto (que não estão em nenhuma sprint no Jira), mantendo o
 * mesmo formato/estratégia de busca das demais. `sprintId`/`sprintName` sempre vêm vazios, já que
 * essas Stories não pertencem de fato a nenhuma das sprints escolhidas. */
export async function fetchStoriesByKeys(keys: string[], credentials: JiraCredentials): Promise<RawBacklogStory[]> {
  if (keys.length === 0) return [];
  const baseUrl = requireEnv('JIRA_BASE_URL').replace(/\/$/, '');

  const storyHits = await searchAllIssues<StorySearchHit>(
    `key in (${keys.join(',')})`,
    ['customfield_10212', 'customfield_21800'],
    credentials,
  );
  const extraInfoByKey = new Map(
    storyHits.map((hit) => [
      hit.key,
      {
        legalRequirement: hit.customfield_10212?.value ?? null,
        legalDeadline: hit.customfield_21800 ?? null,
        sprint: EMPTY_SPRINT,
      },
    ]),
  );

  return fetchStoryDetails(storyHits, extraInfoByKey, baseUrl, credentials);
}

async function fetchStoryDetails(
  storyHits: StorySearchHit[],
  extraInfoByKey: Map<
    string,
    { legalRequirement: string | null; legalDeadline: string | null; sprint: { id: string; name: string; startDate: string } }
  >,
  baseUrl: string,
  credentials: JiraCredentials,
): Promise<RawBacklogStory[]> {
  const storyDetails = await mapWithConcurrency(storyHits, GET_ISSUE_CONCURRENCY, async (hit) => {
    try {
      return await callJiraTool<StoryDetail>('get_issue', { issueKey: hit.key, response_format: 'detailed' }, credentials);
    } catch (err) {
      console.error(`[fetchBacklog] Falha ao buscar ${hit.key}, ignorando:`, err instanceof Error ? err.message : err);
      return null;
    }
  });

  const result: RawBacklogStory[] = [];
  for (const story of storyDetails) {
    if (!story) continue;
    const extra = extraInfoByKey.get(story.key);
    result.push({
      key: story.key,
      url: `${baseUrl}/browse/${story.key}`,
      summary: story.summary,
      status: story.status,
      statusCategory: story.statusCategory,
      storyPoints: story.storyPoints ?? null,
      legalRequirement: extra?.legalRequirement ?? null,
      legalDeadline: extra?.legalDeadline ?? null,
      labels: story.labels ?? [],
      reporter: story.reporter ?? null,
      assignee: story.assignee ?? null,
      sprintId: extra?.sprint.id ?? '',
      sprintName: extra?.sprint.name ?? '',
      sprintStartDate: extra?.sprint.startDate ?? '',
    });
  }
  return result;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Variável de ambiente ${name} não definida. Configure o arquivo .env (veja .env.example).`);
  }
  return value;
}
