import { callJiraTool, type JiraCredentials } from '../mcp/client.js';

/** Campo de Pontos de Função (Story Points) na instância Jira Desenv — conferido via
 * get_edit_issue_meta: customfield_10006, tipo number. */
const STORY_POINTS_FIELD = 'customfield_10006';

/** Atualiza o PF de uma Story diretamente no Jira. */
export async function updateStoryPoints(issueKey: string, storyPoints: number, credentials: JiraCredentials): Promise<void> {
  await callJiraTool(
    'update_issue',
    { issueKey, fields: { [STORY_POINTS_FIELD]: storyPoints }, explicitUserRequest: true },
    credentials,
  );
}
