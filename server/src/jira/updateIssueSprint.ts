import { callJiraTool, type JiraCredentials } from '../mcp/client.js';

/** Campo "Sprint" na instância Jira Desenv — conferido via get_edit_issue_meta: customfield_10001,
 * array de strings (ids de sprint), operação "set". */
const SPRINT_FIELD = 'customfield_10001';

/** Atribui uma Story a uma sprint de verdade no Jira — usado ao trazer um item do backlog geral do
 * produto pro plano de uma sprint específica (o Jira precisa saber disso, não só o painel). */
export async function assignIssueToSprint(issueKey: string, sprintId: string, credentials: JiraCredentials): Promise<void> {
  await callJiraTool(
    'update_issue',
    { issueKey, fields: { [SPRINT_FIELD]: [sprintId] }, explicitUserRequest: true },
    credentials,
  );
}

/** Desfaz `assignIssueToSprint` — tira a Story de qualquer sprint no Jira, usado ao remover do plano
 * um item que tinha sido trazido do backlog geral do produto. */
export async function unassignIssueFromSprint(issueKey: string, credentials: JiraCredentials): Promise<void> {
  await callJiraTool('update_issue', { issueKey, fields: { [SPRINT_FIELD]: [] }, explicitUserRequest: true }, credentials);
}
