/** Um conjunto de sprints combinado é identificado por essa chave (ids ordenados e unidos) — usada
 * pra salvar ordem de prioridade, seleção, horas/PF, pontos planejados e extras do backlog do
 * produto daquele conjunto específico, separado do que cada sprint individual tem quando vista
 * sozinha. Compartilhada entre as rotas de backlog e de planejamento (que precisa dela ao mudar o
 * conjunto de sprints de um cadastro já salvo, pra migrar o que tinha no escopo antigo). */
export function buildScopeId(sprintIds: string[]): string {
  return [...sprintIds].sort().join('+');
}
