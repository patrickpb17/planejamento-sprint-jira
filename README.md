# Planejamento de Backlog (Jira)

Painel pra organizar o backlog de uma ou mais sprints de planejamento do
Jira. Separa o que é **exigência legal/regulatória** do que é **melhoria**
(campo "Exigência" do Jira) em 4 colunas — Sprint Backlog e Planejado de cada
grupo — e mostra o total de PF estimado, horas por PF e o quanto já está
planejado frente aos pontos planejados da sprint.

- **Arraste os cards** pra reordenar por prioridade, ou pra mover entre
  Backlog e Planejado (some com o clique e já salva na hora) — a ordem/seleção
  fica só neste painel (arquivos locais), sem alterar o rank da issue no Jira.
- A coluna de **Exigência Legal** é sempre ordenada pelo prazo mais próximo
  primeiro (não dá pra reordenar manualmente ali, só mover de coluna).
- Dá pra **selecionar mais de uma sprint** (ex.: uma do Compras e outra da
  Frotas) e unificar o cálculo num backlog só.
- Checkbox + botão **Confirmar** pra marcar várias stories de uma vez e
  confirmar em lote (seleção em massa por coluna também disponível).

## Como rodar

Cada pessoa roda o painel na própria máquina, com o próprio usuário/senha do
Jira — não é um servidor compartilhado na rede.

1. Instale as dependências (na raiz do projeto):

   ```
   npm install
   ```

2. Renomeie o arquivo `.env.example` para `.env`

3. Suba o backend e o frontend juntos:

   ```
   npm run dev
   ```

4. Abra `http://localhost:5173` (ou a porta que o Vite indicar, se a 5173
   estiver ocupada por outro painel). Na primeira execução, selecione a
   **vertical** do Jira e informe seu usuário e senha/token (as mesmas
   credenciais do MCP `jira-desenv`) — fica salvo em `config.json` (não
   versionado, local só nesta máquina). Em seguida, escolha a sprint (ou
   sprints) de planejamento (sprints abertas ou futuras da vertical; sprints
   fechadas não aparecem).

> **Precisa estar na rede/VPN da Betha**: o backend baixa o `@betha/jira-mcp`
> do registro npm interno (`nexus3.betha.com.br`) na primeira execução.

## Como funciona

- `server/`: API Express que atua como cliente MCP do `@betha/jira-mcp` (via
  stdio), buscando as Stories da(s) sprint(s) escolhida(s), o PF (Story
  Points), o campo "Exigência" e o prazo legal de cada uma.
- `client/`: aplicação React (Vite) com o seletor de sprint(s) e o quadro de
  backlog (4 colunas), com arrastar-e-soltar para reordenar e mover entre
  Backlog/Planejado.
- A ordem de prioridade, a seleção confirmada, as horas por PF e os pontos
  planejados ficam salvos localmente (`priority-order.json` e
  `planning-state.json`, por sprint ou conjunto de sprints) — nada disso mexe
  no Jira.

## Testes

```
npm test
```
