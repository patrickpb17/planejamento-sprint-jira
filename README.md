# Planejamento de Backlog (Jira)

Painel pra organizar o backlog de uma ou mais sprints de planejamento do
Jira. Separa o que é **exigência legal/regulatória** do que é **melhoria**
(campo "Exigência" do Jira) em 4 colunas — Sprint Backlog e Planejado de cada
grupo — e mostra o total de PF estimado, horas por PF e o quanto já está
planejado frente aos pontos planejados da sprint.

- **📋 Backlog do Produto**: consulta as Stories da Vertical configurada
  (unifica todos os projetos/sistemas dela, não só um) que ainda não estão em
  nenhuma sprint (priorizadas e disponíveis) — botões "+ Backlog"/
  "+ Planejado" em cada card trazem a story pro plano desta sprint, e também
  atribuem a sprint de verdade no Jira quando dá pra saber qual (sprint única
  selecionada, ou uma delas ativa). "🗑️ Remover do plano" desfaz isso.
- Cada card tem botões **✅ Planejar / ↩️ Voltar pro Backlog** pra mover na
  hora entre Backlog e Planejado (sem precisar de checkbox + Confirmar) —
  arraste também funciona pra reordenar por prioridade dentro da mesma coluna.
- A coluna de **Exigência Legal** é sempre ordenada pelo prazo mais próximo
  primeiro (não dá pra reordenar manualmente ali, só mover de coluna).
- Dá pra **selecionar mais de uma sprint** (ex.: uma do Compras e outra da
  Frotas) e unificar o cálculo num backlog só — e dá pra ir **adicionando mais
  sprints depois** a um planejamento já aberto ("➕ Sprint" no board), sem
  precisar criar um cadastro novo só pra isso.
- **🗂️ Meus planejamentos**: a tela de entrada lista os planejamentos já
  cadastrados (nome, data e sprint(s) escolhidas) pra reabrir com um clique —
  sobrevive a F5 e a fechar/abrir o painel de novo. "➕ Novo planejamento"
  cria um novo cadastro (nome + data + sprint(s)).
- Checkbox + botão **✅ Confirmar seleção em massa** pra marcar várias
  stories de uma vez e confirmar em lote (seleção em massa por coluna também
  disponível) — uma story já confirmada como planejada trava o checkbox
  (desfazer o plano dela é só pelo botão "Voltar pro Backlog").
- **✅ Planejados**: histórico de tudo que já foi planejado, agrupado por
  sprint (clique pra abrir a lista de stories dela) — continua acessível
  mesmo depois que a sprint fecha no Jira. Dá pra remover uma sprint inteira
  do histórico, ou limpar tudo. Acessível direto da tela de entrada (sem
  precisar escolher sprint antes), já que é um histórico global, e também de
  dentro do board de qualquer planejamento aberto.
- **👥 Capacidade do Time**: tela separada que reproduz o cálculo da planilha
  "Cálculo de tempo nas Sprints" — time de Codificação e Teste, dias
  disponíveis (com férias/ausências marcadas automaticamente a partir do
  calendário do time), feriados nacionais e de Criciúma aplicados na grade, e
  o total de pontos (A+B) calculado. Dá pra **aplicar** esse total como pontos
  planejados da sprint, e/ou **salvar o planejamento** (independente de
  aplicar) pra guardar no histórico — veja todos os planejamentos salvos
  dessa sprint, ou de todas, na própria tela (dá pra editar ou excluir cada
  um).

## Como configurar

Cada pessoa roda o painel na própria máquina, com o próprio usuário/senha do
Jira — não é um servidor compartilhado na rede.

1. Instale as dependências (na raiz do projeto): `npm install`
2. Renomeie o arquivo `.env.example` para `.env`
3. Suba o backend e o frontend juntos: `npm run dev`
4. Abra `http://localhost:5173` (ou a porta que o Vite indicar, se a 5173
   estiver ocupada por outro painel). Na primeira execução, selecione a
   **vertical** do Jira e informe seu usuário e senha/token (as mesmas
   credenciais do MCP `jira-desenv`) — fica salvo em `config.json` (não
   versionado, local só nesta máquina). Em seguida, escolha a sprint (ou
   sprints) de planejamento (sprints abertas ou futuras da vertical; sprints
   fechadas não aparecem).

> **Precisa estar na rede/VPN da Betha**: o backend baixa o `@betha/jira-mcp`
> do registro npm interno (`nexus3.betha.com.br`) na primeira execução.

### Pra ver o mesmo planejamento do time (opcional)

Por padrão cada instalação tem seu próprio estado (prioridade, seleção,
planejados, capacidade do time) — cada um vê só o que planejou na própria
máquina. Pra enxergar o mesmo planejamento de quem mais usa o painel, peça a
quem administra o compartilhamento a **chave JSON da conta de serviço** e o
**ID da pasta** do Drive (sempre por canal privado, nunca pelo Git), e
coloque no seu `.env`:

```
GOOGLE_SERVICE_ACCOUNT_KEY_PATH=/caminho/para/sua-chave-de-servico.json
GOOGLE_DRIVE_FOLDER_ID=id-da-pasta-compartilhada-do-drive
```

Sem essas duas variáveis, o painel volta a usar arquivos locais normalmente.

<details>
<summary>Detalhes técnicos e administração (não precisa pra configurar)</summary>

## Como funciona

- `server/`: API Express que atua como cliente MCP do `@betha/jira-mcp` (via
  stdio), buscando as Stories da(s) sprint(s) escolhida(s), o PF (Story
  Points), o campo "Exigência" e o prazo legal de cada uma.
- `client/`: aplicação React (Vite) com o seletor de sprint(s) e o quadro de
  backlog (4 colunas + Backlog do Produto), com arrastar-e-soltar pra
  reordenar e botões pra mover entre Backlog/Planejado.
- A ordem de prioridade, a seleção confirmada, os pontos planejados, a
  configuração/overrides de capacidade do time, o histórico de planejamentos
  e os cadastros de "Meus planejamentos" ficam salvos em
  `priority-order.json`, `planning-state.json`, `team-capacity-config.json`,
  `team-capacity-overrides.json`, `team-capacity-history.json`,
  `planning-history.json` e `planning-records.json` (por sprint ou
  conjunto de sprints) — local por padrão, ou numa pasta compartilhada do
  Google Drive, se configurado. Nada disso mexe no Jira, exceto a edição do
  PF de cada story e a atribuição/remoção de sprint ao trazer/remover um item
  do Backlog do Produto, que gravam direto na issue.

## Montando o estado compartilhado do zero

Só precisa refazer se for recriar do zero, ou se a chave vazar/expirar:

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
   `team-capacity-history.json`, `planning-history.json`,
   `planning-records.json`, e `absence-events.json` se for usar o calendário
   de ausências). Isso é
   necessário porque uma conta de serviço não tem cota de armazenamento
   própria e não consegue **criar** arquivo novo numa pasta de "Meu Drive"
   comum — só **atualizar** um que já existe. Se faltar algum desses arquivos
   localmente, suba um arquivo com `{}` (ou `[]` no caso do
   `team-capacity-history.json`, que é uma lista) no lugar dele.
5. No `.env` de cada instalação que deve usar o estado compartilhado, defina
   `GOOGLE_SERVICE_ACCOUNT_KEY_PATH`/`GOOGLE_DRIVE_FOLDER_ID` (o ID da pasta é
   o trecho da URL depois de `/folders/`).

## Testes

```
npm test
```

</details>
