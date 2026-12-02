# Planejamento de Backlog (Jira)

Painel pra organizar o backlog de uma ou mais sprints de planejamento do
Jira. Separa o que é **exigência legal/regulatória** do que é **melhoria**
(campo "Exigência" do Jira) em 4 colunas — Sprint Backlog e Planejado de cada
grupo — e mostra o total de PF estimado, horas por PF e o quanto já está
planejado frente aos pontos planejados da sprint.

- **Arraste os cards** pra reordenar por prioridade, ou pra mover entre
  Backlog e Planejado (some com o clique e já salva na hora) — a ordem/seleção
  fica só neste painel, sem alterar o rank da issue no Jira.
- A coluna de **Exigência Legal** é sempre ordenada pelo prazo mais próximo
  primeiro (não dá pra reordenar manualmente ali, só mover de coluna).
- Dá pra **selecionar mais de uma sprint** (ex.: uma do Compras e outra da
  Frotas) e unificar o cálculo num backlog só.
- Checkbox + botão **Confirmar** pra marcar várias stories de uma vez e
  confirmar em lote (seleção em massa por coluna também disponível).
- **👥 Capacidade do Time**: tela separada que reproduz o cálculo da planilha
  "Cálculo de tempo nas Sprints" — time de Codificação e Teste, dias
  disponíveis (com férias/ausências marcadas automaticamente a partir do
  calendário do time), feriados nacionais e de Criciúma aplicados na grade, e
  o total de pontos (A+B) calculado. Dá pra **aplicar** esse total como pontos
  planejados da sprint, e/ou **salvar o planejamento** (independente de
  aplicar) pra guardar no **histórico** — veja todos os planejamentos salvos
  dessa sprint, ou de todas, na própria tela.

## Como rodar

Cada pessoa roda o painel na própria máquina, com o próprio usuário/senha do
Jira — não é um servidor compartilhado na rede. O que *pode* ser compartilhado
é o estado do planejamento (prioridade, seleção, capacidade do time) — veja
[Estado compartilhado (Google Drive)](#estado-compartilhado-google-drive).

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
- A ordem de prioridade, a seleção confirmada, os pontos planejados, a
  configuração/overrides de capacidade do time e o histórico de planejamentos
  ficam salvos em `priority-order.json`, `planning-state.json`,
  `team-capacity-config.json`, `team-capacity-overrides.json` e
  `team-capacity-history.json` (por sprint ou conjunto de sprints) — local por
  padrão, ou numa pasta compartilhada do Google Drive, se configurado (veja
  abaixo). Nada disso mexe no Jira, exceto a edição do PF de cada story, que
  grava direto na issue.

## Estado compartilhado (Google Drive)

Por padrão cada instalação tem seu próprio estado (cada um vê só o que
planejou na própria máquina). Pra todo mundo na rede Betha enxergar o mesmo
planejamento — mesmo cada um rodando o painel localmente — dá pra apontar esse
estado pra uma pasta do Google Drive em vez de arquivos locais.

**Como foi montado** (só precisa refazer se for recriar do zero, ou se a chave
vazar/expirar):

1. Crie um projeto no [Google Cloud Console](https://console.cloud.google.com/)
   e ative a **Google Drive API** (APIs e Serviços → Biblioteca).
2. Crie uma **conta de serviço** (IAM e Administrador → Contas de serviço) e
   gere uma **chave JSON** pra ela (aba Chaves → Adicionar chave → Criar nova
   chave → JSON). Guarde esse arquivo com cuidado — ele nunca deve ir pro
   GitHub nem ser compartilhado por canais públicos.
3. Crie uma pasta no Google Drive (de preferência numa conta pessoal, já que
   o Workspace da Betha bloqueia compartilhar com contas externas como a de
   serviço) e compartilhe-a com o e-mail da conta de serviço
   (`...@<projeto>.iam.gserviceaccount.com`) como **Editor**.
4. **Faça upload manual, pra dentro dessa pasta, dos arquivos de estado que já
   existem localmente** (`priority-order.json`, `planning-state.json`,
   `team-capacity-config.json`, `team-capacity-overrides.json`,
   `team-capacity-history.json`, e `absence-events.json` se for usar o
   calendário de ausências). Isso é necessário porque uma conta de serviço não
   tem cota de armazenamento própria e não consegue **criar** arquivo novo
   numa pasta de "Meu Drive" comum — só **atualizar** um que já existe. Se
   faltar algum desses arquivos localmente, suba um arquivo com `{}` (ou `[]`
   no caso do `team-capacity-history.json`, que é uma lista) no lugar dele.
5. No `.env` (de cada instalação que deve usar o estado compartilhado), defina:

   ```
   GOOGLE_SERVICE_ACCOUNT_KEY_PATH=/caminho/para/sua-chave-de-servico.json
   GOOGLE_DRIVE_FOLDER_ID=id-da-pasta-compartilhada-do-drive
   ```

   (o ID da pasta é o trecho da URL depois de `/folders/`). Sem essas duas
   variáveis, o painel volta a usar arquivos locais normalmente.

**Pra uma nova pessoa usar o estado compartilhado**: ela não precisa criar
nada no Google Cloud — só receber, por um canal privado (nunca pelo Git), a
chave JSON da conta de serviço já existente e o ID da pasta, e colocar essas
duas linhas no próprio `.env`.

## Testes

```
npm test
```
