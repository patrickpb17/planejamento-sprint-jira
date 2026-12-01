# Planejamento de Backlog (Jira)

Painel pra organizar o backlog de uma sprint de planejamento do Jira: lista as
Stories, separa o que é **exigência legal/regulatória** do que é **melhoria
normal** (mesmo campo "Exigência" já usado no painel de acompanhamento de
sprint) e mostra o total de PF estimado e o total de stories de cada grupo.
Arraste os cards pra reordenar por prioridade — a ordem fica salva só neste
painel (arquivo local), sem alterar o rank da issue no Jira.

## Como rodar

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
   versionado). Em seguida, escolha a sprint de planejamento (sprints abertas
   ou futuras da vertical, sprints fechadas não aparecem).

> **Precisa estar na rede/VPN da Betha**: o backend baixa o `@betha/jira-mcp`
> do registro npm interno (`nexus3.betha.com.br`) na primeira execução.

## Como funciona

- `server/`: API Express que atua como cliente MCP do `@betha/jira-mcp` (via
  stdio), buscando as Stories da sprint escolhida, o PF (Story Points) e o
  campo "Exigência" de cada uma.
- `client/`: aplicação React (Vite) com o seletor de sprint e o quadro de
  backlog, com arrastar-e-soltar para reordenar por prioridade dentro de cada
  grupo.
- A ordem de prioridade arrastada no painel é salva em `priority-order.json`
  (local, por sprint) — não mexe no rank da issue no Jira.

## Testes

```
npm test
```
