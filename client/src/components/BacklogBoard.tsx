import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import {
  getBacklog,
  saveBacklogOrder,
  saveSelection,
  saveStoryPoints,
  savePlannedPoints,
  addProductBacklogItem,
  removeProductBacklogItem,
  syncPlanningHistory,
  ApiError,
} from '../api/client.js';
import { reorderByDrop } from '../backlogOrdering.js';
import { computeTotals } from '../totals.js';
import { columnGroup, getColumn, isFixedOrderColumn, isPlannedColumn, sortByLegalDeadline, type BacklogColumn } from '../columns.js';
import { formatPf } from '../format.js';
import type { BacklogItem, PlanningRecord, ProductBacklogItem, SprintOption } from '../types.js';
import type { Theme } from '../App.js';
import TopBar from './TopBar.js';
import BacklogCard from './BacklogCard.js';
import TeamCapacityScreen from './TeamCapacityScreen.js';
import ProductBacklogColumn from './ProductBacklogColumn.js';
import PlanningHistoryScreen from './PlanningHistoryScreen.js';
import AddSprintScreen from './AddSprintScreen.js';
import RemoveSprintScreen from './RemoveSprintScreen.js';

type LoadState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'loaded' };

function selectedKeySet(items: BacklogItem[]): Set<string> {
  return new Set(items.filter((i) => i.selected).map((i) => i.key));
}

const VIEW_PARAM = 'view';
type BoardView = 'capacity' | 'planning-history' | 'add-sprint' | 'remove-sprint';

function readViewFromUrl(): BoardView | null {
  const value = new URLSearchParams(window.location.search).get(VIEW_PARAM);
  return value === 'capacity' || value === 'planning-history' || value === 'add-sprint' || value === 'remove-sprint'
    ? value
    : null;
}

/** Mantém a tela de Capacidade do Time (ou de Planejados) aberta na URL — assim um F5 enquanto ela
 * está aberta permanece nela, em vez de voltar sempre pro quadro de backlog. */
function writeViewToUrl(view: BoardView | null): void {
  const url = new URL(window.location.href);
  if (view) url.searchParams.set(VIEW_PARAM, view);
  else url.searchParams.delete(VIEW_PARAM);
  window.history.replaceState(null, '', url);
}

export default function BacklogBoard({
  sprints,
  plan,
  onChangeSprint,
  onAddSprints,
  onRemoveSprints,
  onOpenSettings,
  theme,
  onToggleTheme,
}: {
  sprints: SprintOption[];
  /** Cadastro de planejamento que abriu este board (null se veio sem um, ex.: link antigo restaurado
   * só pelos ids de sprint) — quando presente, o nome vira o título principal (com a(s) sprint(s)
   * logo abaixo) e libera os botões de adicionar/remover sprint dele. */
  plan: PlanningRecord | null;
  onChangeSprint: () => void;
  /** Adiciona sprint(s) ao cadastro aberto (`plan`) sem precisar criar um planejamento novo. */
  onAddSprints: (sprints: SprintOption[]) => Promise<void>;
  /** Tira sprint(s) do cadastro aberto (`plan`), mantendo pelo menos uma. */
  onRemoveSprints: (sprintIds: string[]) => Promise<void>;
  onOpenSettings: () => void;
  theme: Theme;
  onToggleTheme: () => void;
}) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [scopeId, setScopeId] = useState<string | null>(null);
  const [items, setItems] = useState<BacklogItem[] | null>(null);
  // Marcação ainda não confirmada — só vira `item.selected` (e move a story pra coluna de Exigência
  // legal/Melhoria, ou de volta pro Backlog) ao clicar em "Confirmar".
  const [pendingKeys, setPendingKeys] = useState<Set<string>>(new Set());
  const [hoursPerPf, setHoursPerPf] = useState<number>(4);
  const [plannedPoints, setPlannedPoints] = useState<number | null>(null);
  const [plannedPointsText, setPlannedPointsText] = useState('');
  const draggedKeyRef = useRef<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [productBacklogError, setProductBacklogError] = useState<string | null>(null);
  const [view, setViewState] = useState<BoardView | null>(readViewFromUrl);
  function setView(next: BoardView | null) {
    setViewState(next);
    writeViewToUrl(next);
  }
  const showCapacity = view === 'capacity';
  const showPlanningHistory = view === 'planning-history';
  const showAddSprint = view === 'add-sprint';
  const showRemoveSprint = view === 'remove-sprint';

  const sprintIdsKey = sprints
    .map((s) => s.id)
    .slice()
    .sort()
    .join(',');

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sprintIdsKey]);

  function load() {
    setState({ status: 'loading' });
    getBacklog(sprints.map((s) => s.id))
      .then((data) => {
        setState({ status: 'loaded' });
        setScopeId(data.scopeId);
        setItems(data.items);
        setPendingKeys(selectedKeySet(data.items));
        setHoursPerPf(data.hoursPerPf);
        setPlannedPoints(data.plannedPoints);
        setPlannedPointsText(data.plannedPoints === null ? '' : formatPf(data.plannedPoints));
      })
      .catch((err) => setState({ status: 'error', message: err instanceof ApiError ? err.message : 'Erro ao buscar o backlog.' }));
  }

  /** Nome/data da sprint combinada deste escopo (todas juntas) — só pra quando um item não tem uma
   * sprint própria no Jira pra atribuir (ex.: ainda só neste plano, nunca atribuído lá). */
  function sprintContext(): { sprintNames: string; sprintStartDate: string; planId: string | undefined; planName: string | undefined } {
    const sprintNames = sprints.map((s) => s.name).join(' + ');
    const validDates = sprints.map((s) => s.startDate).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
    return {
      sprintNames,
      sprintStartDate: validDates.length > 0 ? validDates.sort().at(-1)! : '',
      planId: plan?.id,
      planName: plan?.name,
    };
  }

  /** Nome/data da sprint de verdade de uma story específica, mais o cadastro de planejamento que
   * abriu este board (se veio de um) — pro histórico de planejamento conseguir distinguir, dentro de
   * um plano que unifica mais de uma sprint, qual story veio de qual. Cai no nome combinado de todas
   * as sprints deste escopo (`sprintContext`) só quando a story não tem uma sprint própria conhecida
   * (ex.: trazida do Backlog do Produto sem virar sprint de verdade no Jira). */
  function sprintContextFor(
    sprintId: string,
    sprintName: string,
  ): { sprintNames: string; sprintStartDate: string; planId: string | undefined; planName: string | undefined } {
    if (!sprintId || !sprintName) return sprintContext();
    const matched = sprints.find((s) => s.id === sprintId);
    return {
      sprintNames: sprintName,
      sprintStartDate: matched && /^\d{4}-\d{2}-\d{2}$/.test(matched.startDate) ? matched.startDate : '',
      planId: plan?.id,
      planName: plan?.name,
    };
  }

  /** Atualiza o histórico de planejamento pra uma única story — usado tanto no arraste direto entre
   * colunas quanto ao trazer algo do backlog do produto (o Confirmar faz isso em lote, à parte). */
  function syncHistoryForOne(
    scopeId: string,
    item: {
      key: string;
      summary: string;
      status: string;
      statusCategory: string;
      storyPoints: number | null;
      group: 'legislacao' | 'melhoria';
      sprintId: string;
      sprintName: string;
    },
    selected: boolean,
  ) {
    if (selected) {
      // Só os campos que o histórico de verdade usa — passar o `BacklogItem` inteiro aqui (que tem
      // bem mais campos que o exigido por este parâmetro) vazava url/selected/etc. pro histórico
      // salvo, já que o spread copia tudo que o objeto realmente tem, não só o que o tipo exige.
      const { key, summary, status, statusCategory, storyPoints, group, sprintId, sprintName } = item;
      syncPlanningHistory(scopeId, [{ key, summary, status, statusCategory, storyPoints, group, ...sprintContextFor(sprintId, sprintName) }], []).catch(
        () => {
          /* falha ao sincronizar o histórico não impede a seleção em si */
        },
      );
    } else {
      syncPlanningHistory(scopeId, [], [item.key]).catch(() => {
        /* falha ao sincronizar o histórico não impede a seleção em si */
      });
    }
  }

  /** Arrastar um card: dentro da mesma coluna reordena (exceto Exigência legal, sempre por prazo);
   * pra outra coluna do mesmo grupo (backlog <-> planejado), move e já salva na hora, sem precisar de
   * Confirmar. Não dá pra arrastar entre grupos diferentes — isso vem do Jira. */
  function handleDrop(column: BacklogColumn, targetKey: string | null) {

    const draggedKey = draggedKeyRef.current;
    draggedKeyRef.current = null;
    setDragOverKey(null);
    if (!draggedKey || !items || !scopeId) return;

    const dragged = items.find((i) => i.key === draggedKey);
    if (!dragged) return;
    const draggedColumn = getColumn(dragged);

    if (draggedColumn === column) {
      if (!targetKey || targetKey === draggedKey || isFixedOrderColumn(column)) return;
      const next = reorderByDrop(items, draggedKey, targetKey);
      setItems(next);
      saveBacklogOrder(
        scopeId,
        next.map((i) => i.key),
      ).catch(() => {
        /* otimista: uma falha ao salvar não desfaz a reordenação local; a próxima reordenação tenta salvar de novo */
      });
      return;
    }

    if (columnGroup(column) !== dragged.group) return;
    const newSelected = isPlannedColumn(column);
    if (dragged.selected === newSelected) return;
    handleMoveSelection(dragged, newSelected);
  }

  /** Move uma story, na hora, entre Backlog e Planejado do mesmo grupo (sem precisar marcar o
   * checkbox e clicar em Confirmar) — mesmo efeito do arraste entre colunas, só que por um botão no
   * próprio card. Salva e grava no histórico de Planejados imediatamente. */
  function handleMoveSelection(item: BacklogItem, toPlanned: boolean) {
    if (!scopeId || !items || item.selected === toPlanned) return;
    setItems(items.map((i) => (i.key === item.key ? { ...i, selected: toPlanned } : i)));
    setPendingKeys((current) => {
      const next = new Set(current);
      if (toPlanned) next.add(item.key);
      else next.delete(item.key);
      return next;
    });
    saveSelection(scopeId, item.key, toPlanned).catch(() => {
      /* otimista: uma falha ao salvar não desfaz a mudança local */
    });
    syncHistoryForOne(scopeId, item, toPlanned);
  }

  /** Remove do plano desta sprint um item, devolvendo-o pro Backlog do Produto — vale pra qualquer
   * card, não só quem já tinha vindo de lá: pra um item que já estava de fato na sprint no Jira, isso
   * também limpa a sprint real da issue (mesma chamada do servidor), por isso pede confirmação antes
   * nesse caso (pra quem já veio do Backlog do Produto nesta sessão, sem confirmação — ação mais leve,
   * já que foi o próprio usuário que acabou de trazer). */
  function handleRemoveFromScope(item: BacklogItem) {
    if (!scopeId || !items) return;
    if (!item.fromProductBacklog) {
      const ok = window.confirm(
        `"${item.key}" já está de fato nesta sprint no Jira. Remover do plano também vai limpar a sprint dela lá, devolvendo-a pro Backlog do Produto. Confirma?`,
      );
      if (!ok) return;
    }
    setItems(items.filter((i) => i.key !== item.key));
    setPendingKeys((current) => {
      const next = new Set(current);
      next.delete(item.key);
      return next;
    });
    removeProductBacklogItem(scopeId, item.key).catch((err) => {
      // Desfaz a remoção local e mostra o erro — senão o item "some" sem explicação se a chamada falhar.
      setProductBacklogError(err instanceof ApiError ? err.message : 'Erro ao remover essa story do plano.');
      setItems((current) => {
        const restored = current ?? [];
        return restored.some((i) => i.key === item.key) ? restored : [...restored, item];
      });
    });
  }

  /** Quando dá pra saber, sem ambiguidade, qual sprint de verdade no Jira a story deve entrar: a
   * única selecionada, ou a que estiver ativa entre as selecionadas (caso o painel unifique mais de
   * uma). `null` quando não dá — nesse caso o item entra só no plano deste painel, sem ir pro Jira. */
  const targetJiraSprintId = useMemo(() => {
    const active = sprints.find((s) => s.state === 'ACTIVE');
    if (active) return active.id;
    return sprints.length === 1 ? sprints[0]!.id : null;
  }, [sprints]);

  /** Traz uma story do backlog geral do produto (fora de qualquer sprint) pro plano desta sprint —
   * atribui a sprint de verdade no Jira quando dá (ver `targetJiraSprintId`) e recarrega o backlog
   * depois, já que o item ainda não existia em `items`. */
  function handleAddFromProductBacklog(item: ProductBacklogItem, column: BacklogColumn) {
    if (!scopeId || !items) {
      // Não devia acontecer (os botões só aparecem depois do backlog carregar), mas sem isso essa
      // função saía calada — exatamente "clicar e não acontecer nada, nem erro".
      setProductBacklogError('A tela ainda não terminou de carregar — tenta de novo em alguns segundos.');
      return;
    }
    // O grupo (Exigência Legal/Melhoria) vem sempre da própria story, não da coluna onde ela foi
    // solta — soltar uma EL na coluna de Melhoria (ou vice-versa) ainda assim manda ela pro grupo
    // certo; só o lado Backlog/Planejado é que vem de onde foi soltada.
    const group = item.legalRequirement !== null ? 'legislacao' : 'melhoria';
    const selected = isPlannedColumn(column);
    const existing = items.find((i) => i.key === item.key);

    setProductBacklogError(null);

    // Atualiza a tela na hora (otimista), sem esperar um recarregamento completo do backlog no
    // Jira — pedir tudo de novo a cada clique é lento e dava a impressão de "não aconteceu nada".
    // Se a chamada ao servidor falhar, desfaz a mudança local e mostra o erro.
    if (existing) {
      if (existing.selected === selected) {
        // Já está exatamente nesse estado — sem isso, o clique saía calado (nada muda, nenhum
        // aviso), dando a falsa impressão de que o botão não fazia nada.
        setProductBacklogError(`"${item.key}" já está em ${selected ? 'Planejado' : 'Backlog'} nesta sprint.`);
        return;
      }
      setItems(items.map((i) => (i.key === item.key ? { ...i, selected } : i)));
    } else {
      const placeholder: BacklogItem = {
        key: item.key,
        url: `https://desenv.betha.com.br/browse/${item.key}`,
        summary: item.summary,
        status: 'Novo',
        statusCategory: 'Pendências',
        storyPoints: item.storyPoints,
        legalRequirement: item.legalRequirement,
        legalDeadline: null,
        labels: [],
        reporter: null,
        assignee: null,
        group,
        priorityOrder: items.length,
        selected,
        sprintId: '',
        sprintName: '',
        fromProductBacklog: true,
      };
      setItems([...items, placeholder]);
    }
    setPendingKeys((current) => {
      const next = new Set(current);
      if (selected) next.add(item.key);
      else next.delete(item.key);
      return next;
    });

    if (!existing && !targetJiraSprintId) {
      // Não bloqueia o resto da ação, só avisa — item continua entrando no plano deste painel.
      setProductBacklogError(
        `"${item.key}" entrou só neste plano — pra também virar sprint de verdade no Jira, selecione uma única sprint (ou garanta que só uma das selecionadas esteja ativa).`,
      );
    }

    const ensureInScope = existing ? Promise.resolve() : addProductBacklogItem(scopeId, item.key, targetJiraSprintId ?? undefined);
    ensureInScope
      .then(() => saveSelection(scopeId, item.key, selected))
      .then(() => {
        // Busca os dados reais (status, PF certo, etc.) em segundo plano, sem travar a tela —
        // só pra substituir o retrato otimista acima pelo que o Jira realmente tem.
        if (!existing) load();
      })
      .catch((err) => {
        // Antes isso falhava em silêncio — "clicar e não acontecer nada" pro usuário. Desfaz a
        // mudança local e mostra o erro de verdade (ex.: Drive, sessão expirada, Jira fora do ar).
        setProductBacklogError(err instanceof ApiError ? err.message : 'Erro ao trazer essa story pro plano.');
        if (existing) {
          setItems((current) => (current ?? []).map((i) => (i.key === item.key ? { ...i, selected: existing.selected } : i)));
        } else {
          setItems((current) => (current ?? []).filter((i) => i.key !== item.key));
        }
      });

    if (selected && (!existing || !existing.selected)) {
      const sprintId = existing?.sprintId ?? targetJiraSprintId ?? '';
      const sprintName = existing?.sprintName || sprints.find((s) => s.id === sprintId)?.name || '';
      syncHistoryForOne(
        scopeId,
        {
          key: item.key,
          summary: item.summary,
          status: existing?.status ?? '',
          statusCategory: existing?.statusCategory ?? '',
          storyPoints: item.storyPoints,
          group,
          sprintId,
          sprintName,
        },
        true,
      );
    }
  }

  function handleTogglePending(key: string) {
    setPendingKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  /** Marca ou desmarca de uma vez todas as stories de uma coluna — seleção em massa. */
  function handleToggleAllPending(keys: string[], select: boolean) {
    setPendingKeys((current) => {
      const next = new Set(current);
      for (const key of keys) {
        if (select) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }

  /** Edita o PF de uma story: atualiza na tela na hora e grava direto no Jira (campo Story Points
   * da issue) — sem passar pelo estado local de planejamento, já que PF é um dado do próprio Jira. */
  function handleEditStoryPoints(key: string, storyPoints: number) {
    if (!items) return;
    setItems(items.map((i) => (i.key === key ? { ...i, storyPoints } : i)));
    saveStoryPoints(key, storyPoints).catch(() => {
      /* otimista: uma falha ao salvar não desfaz o valor local; o Atualizar traz o valor real do Jira de novo */
    });
  }

  function handleConfirm() {
    if (!items || !scopeId) return;
    const confirmedBefore = selectedKeySet(items);
    const changedKeys = items
      .map((i) => i.key)
      .filter((key) => confirmedBefore.has(key) !== pendingKeys.has(key));
    if (changedKeys.length === 0) return;

    setItems(items.map((i) => (pendingKeys.has(i.key) !== i.selected ? { ...i, selected: pendingKeys.has(i.key) } : i)));
    for (const key of changedKeys) {
      saveSelection(scopeId, key, pendingKeys.has(key)).catch(() => {
        /* otimista: uma falha ao salvar não desfaz a confirmação local */
      });
    }

    // Guarda (ou tira) do histórico de planejamento as stories que entraram/saíram do plano —
    // é o único jeito de ainda enxergar o que foi planejado depois que a sprint fechar no Jira.
    const itemByKey = new Map(items.map((i) => [i.key, i]));
    const upsert = changedKeys
      .filter((key) => pendingKeys.has(key))
      .map((key) => itemByKey.get(key))
      .filter((item): item is NonNullable<typeof item> => item !== undefined)
      .map((item) => {
        const { sprintNames, sprintStartDate, planId, planName } = sprintContextFor(item.sprintId, item.sprintName);
        return {
          key: item.key,
          sprintNames,
          sprintStartDate,
          planId,
          planName,
          summary: item.summary,
          status: item.status,
          statusCategory: item.statusCategory,
          storyPoints: item.storyPoints,
          group: item.group,
        };
      });
    const remove = changedKeys.filter((key) => !pendingKeys.has(key));
    if (upsert.length > 0 || remove.length > 0) {
      syncPlanningHistory(scopeId, upsert, remove).catch(() => {
        /* falha ao sincronizar o histórico não impede a confirmação em si */
      });
    }
  }

  function commitPlannedPoints() {
    if (!scopeId) return;
    const trimmed = plannedPointsText.trim();
    if (trimmed === '') {
      setPlannedPoints(null);
      return;
    }
    const parsed = Number(trimmed.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 0) {
      setPlannedPointsText(plannedPoints === null ? '' : formatPf(plannedPoints));
      return;
    }
    setPlannedPoints(parsed);
    setPlannedPointsText(formatPf(parsed));
    savePlannedPoints(scopeId, parsed).catch(() => {
      /* otimista: uma falha ao salvar não desfaz o valor local */
    });
  }

  // Os KPIs e o plano calculam ao vivo a partir do que está marcado agora (pendingKeys), mesmo antes
  // de confirmar — só o lugar de cada card na tela (Backlog vs Exigência legal/Melhoria) espera o Confirmar.
  const itemsForTotals = useMemo(
    () => (items ?? []).map((i) => ({ ...i, selected: pendingKeys.has(i.key) })),
    [items, pendingKeys],
  );
  const totals = useMemo(() => computeTotals(itemsForTotals, hoursPerPf), [itemsForTotals, hoursPerPf]);
  const sprintNames = sprints.map((s) => s.name);
  const showSprintTag = sprints.length > 1;
  const title = plan ? (
    <>
      <h1 style={{ fontSize: 18, margin: 0, fontWeight: 700 }}>{plan.name}</h1>
      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
        {showSprintTag ? `${sprintNames.length} sprints · ` : ''}
        {sprintNames.join(' + ')}
      </span>
    </>
  ) : (
    sprintNames.join(' + ')
  );

  // Quantas marcações (checkbox) ainda não foram aplicadas — só essas é que o botão "Confirmar
  // seleção em massa" afeta; mover ou remover um card pelos botões próprios já salva na hora, sem
  // depender desse contador.
  const pendingChangeCount = useMemo(() => {
    if (!items) return 0;
    const confirmed = selectedKeySet(items);
    return items.filter((i) => confirmed.has(i.key) !== pendingKeys.has(i.key)).length;
  }, [items, pendingKeys]);
  const hasPendingChanges = pendingChangeCount > 0;

  // Precisa vir antes dos retornos condicionais abaixo (loading/erro) — um Hook chamado depois de
  // um "return" condicional quebra a ordem dos Hooks entre renders e derruba o componente inteiro
  // (tela em branco) assim que o estado muda de "loading" pra "loaded".
  const scopeKeys = useMemo(() => new Set((items ?? []).map((i) => i.key)), [items]);

  if (state.status === 'loading') {
    return <CenteredMessage text="Buscando o backlog no Jira..." />;
  }

  if (state.status === 'error') {
    return (
      <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
        <TopBar title={title} theme={theme} onToggleTheme={onToggleTheme} onOpenSettings={onOpenSettings} />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <p style={{ color: 'var(--status-critical)', fontSize: 14 }}>{state.message}</p>
          <button type="button" onClick={load} style={retryButtonStyle}>
            Tentar de novo
          </button>
        </div>
      </div>
    );
  }

  const columns: Record<BacklogColumn, BacklogItem[]> = {
    'backlog-legislacao': [],
    'planejado-legislacao': [],
    'backlog-melhoria': [],
    'planejado-melhoria': [],
  };
  for (const item of items ?? []) columns[getColumn(item)].push(item);
  columns['backlog-legislacao'] = sortByLegalDeadline(columns['backlog-legislacao']);
  columns['planejado-legislacao'] = sortByLegalDeadline(columns['planejado-legislacao']);

  const plannedDiff = plannedPoints === null ? null : totals.plan.totalPf - plannedPoints;

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <TopBar
        title={title}
        theme={theme}
        onToggleTheme={onToggleTheme}
        onOpenSettings={onOpenSettings}
        right={
          <>
            <button type="button" className="btn-ghost" onClick={onChangeSprint} style={textButtonStyle}>
              Trocar planejamento
            </button>
            {plan && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setView('add-sprint')}
                title="Unifica mais uma sprint a este planejamento, sem precisar criar um cadastro novo"
                style={textButtonStyle}
              >
                ➕ Sprint
              </button>
            )}
            {plan && sprints.length > 1 && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setView('remove-sprint')}
                title="Tira uma ou mais sprints deste planejamento, mantendo o cadastro"
                style={textButtonStyle}
              >
                ➖ Sprint
              </button>
            )}
            <button type="button" className="btn-ghost" onClick={load} style={textButtonStyle}>
              Atualizar
            </button>
            <button type="button" className="btn-ghost" onClick={() => setView('capacity')} style={textButtonStyle}>
              👥 Capacidade do Time
            </button>
            <button type="button" className="btn-ghost" onClick={() => setView('planning-history')} style={textButtonStyle}>
              ✅ Planejados
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!hasPendingChanges}
              title="Aplica de uma vez todas as marcações (checkbox) pendentes nos cards e grava no histórico de Planejados — mover ou remover um card pelos botões dele já salva na hora, sem precisar deste botão"
              style={confirmButtonStyle(hasPendingChanges)}
            >
              ✅ Confirmar seleção em massa{pendingChangeCount > 0 ? ` (${pendingChangeCount})` : ''}
            </button>
          </>
        }
      />

      <div
        style={{
          display: 'flex',
          gap: 12,
          padding: '14px 24px',
          borderBottom: '1px solid var(--border)',
          flexWrap: 'wrap',
          alignItems: 'stretch',
        }}
      >
        <Kpi label="Total de stories" value={String(totals.totalStories)} />
        <Kpi
          label="PF estimado (total, do Jira)"
          value={formatPf(totals.totalPf)}
          hint={
            totals.estimatedStories < totals.totalStories
              ? `${totals.totalStories - totals.estimatedStories} sem estimativa`
              : undefined
          }
        />
        <Kpi
          label="⚖️ Exigência legal"
          value={`${totals.byGroup.legislacao.count} stories · ${formatPf(totals.byGroup.legislacao.totalPf)} PF`}
        />
        <Kpi
          label="🔧 Melhoria"
          value={`${totals.byGroup.melhoria.count} stories · ${formatPf(totals.byGroup.melhoria.totalPf)} PF`}
        />

        <LabeledInput
          label="Pontos planejados"
          value={plannedPointsText}
          onChange={setPlannedPointsText}
          onCommit={commitPlannedPoints}
          placeholder="definir"
        />

        <div style={{ ...statCardStyle, minWidth: 260, border: '1px solid var(--series-impl)' }}>
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            ✅ Plano da sprint (marcadas){hasPendingChanges ? ' · não confirmado' : ''}
          </span>
          <span className="tabular-nums" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2 }}>
            {totals.plan.count} stories · {formatPf(totals.plan.totalPf)} PF
          </span>
          {plannedPoints !== null && (
            <PlannedProgress selectedPf={totals.plan.totalPf} plannedPoints={plannedPoints} diff={plannedDiff!} />
          )}
        </div>
      </div>

      <div style={{ flex: 1, overflow: 'auto', padding: 24, display: 'flex', gap: 24 }}>
        <ProductBacklogColumn
          onAdd={(item, toPlanned) => handleAddFromProductBacklog(item, toPlanned ? 'planejado-legislacao' : 'backlog-legislacao')}
          error={productBacklogError}
          scopeKeys={scopeKeys}
        />
        <CategorySection icon="⚖️" name="Exigência Legal" accent="var(--cat-legal)">
          <Column
            column="backlog-legislacao"
            title="Backlog"
            subtitle='Ordenadas pelo prazo mais próximo primeiro — clique em "✅ Planejar" no card, arraste, ou marque vários e confirme'
            items={columns['backlog-legislacao']}
            pendingKeys={pendingKeys}
            showSprintTag={showSprintTag}
            draggedKeyRef={draggedKeyRef}
            dragOverKey={dragOverKey}
            setDragOverKey={setDragOverKey}
            onDrop={handleDrop}
            onTogglePending={handleTogglePending}
            onToggleAllPending={handleToggleAllPending}
            onEditStoryPoints={handleEditStoryPoints}
            onMoveSelection={handleMoveSelection}
            onRemoveFromScope={handleRemoveFromScope}
          />
          <Column
            column="planejado-legislacao"
            title="Planejado"
            subtitle='Ordenadas pelo prazo mais próximo primeiro — clique em "↩️ Voltar pro Backlog" no card, arraste, ou desmarque e confirme'
            items={columns['planejado-legislacao']}
            pendingKeys={pendingKeys}
            showSprintTag={showSprintTag}
            draggedKeyRef={draggedKeyRef}
            dragOverKey={dragOverKey}
            setDragOverKey={setDragOverKey}
            onDrop={handleDrop}
            onTogglePending={handleTogglePending}
            onToggleAllPending={handleToggleAllPending}
            onEditStoryPoints={handleEditStoryPoints}
            onMoveSelection={handleMoveSelection}
            onRemoveFromScope={handleRemoveFromScope}
          />
        </CategorySection>
        <CategorySection icon="🔧" name="Melhoria" accent="var(--cat-melhoria)">
          <Column
            column="backlog-melhoria"
            title="Backlog"
            subtitle='Arraste pra reordenar, clique em "✅ Planejar" no card, ou marque vários e confirme'
            items={columns['backlog-melhoria']}
            pendingKeys={pendingKeys}
            showSprintTag={showSprintTag}
            draggedKeyRef={draggedKeyRef}
            dragOverKey={dragOverKey}
            setDragOverKey={setDragOverKey}
            onDrop={handleDrop}
            onTogglePending={handleTogglePending}
            onToggleAllPending={handleToggleAllPending}
            onEditStoryPoints={handleEditStoryPoints}
            onMoveSelection={handleMoveSelection}
            onRemoveFromScope={handleRemoveFromScope}
          />
          <Column
            column="planejado-melhoria"
            title="Planejado"
            subtitle='Arraste pra reordenar, clique em "↩️ Voltar pro Backlog" no card, ou desmarque e confirme'
            items={columns['planejado-melhoria']}
            pendingKeys={pendingKeys}
            showSprintTag={showSprintTag}
            draggedKeyRef={draggedKeyRef}
            dragOverKey={dragOverKey}
            setDragOverKey={setDragOverKey}
            onDrop={handleDrop}
            onTogglePending={handleTogglePending}
            onToggleAllPending={handleToggleAllPending}
            onEditStoryPoints={handleEditStoryPoints}
            onMoveSelection={handleMoveSelection}
            onRemoveFromScope={handleRemoveFromScope}
          />
        </CategorySection>
      </div>

      {showCapacity && scopeId && (
        <TeamCapacityScreen
          scopeId={scopeId}
          sprints={sprints}
          plan={plan}
          onClose={() => setView(null)}
          onApplyPlannedPoints={(points) => {
            setPlannedPoints(points);
            setPlannedPointsText(formatPf(points));
            setView(null);
          }}
        />
      )}

      {showPlanningHistory && <PlanningHistoryScreen onClose={() => setView(null)} />}

      {showAddSprint && plan && (
        <AddSprintScreen currentSprintIds={sprints.map((s) => s.id)} onClose={() => setView(null)} onAdd={onAddSprints} />
      )}

      {showRemoveSprint && plan && (
        <RemoveSprintScreen currentSprints={sprints} onClose={() => setView(null)} onRemove={onRemoveSprints} />
      )}
    </div>
  );
}

function PlannedProgress({ selectedPf, plannedPoints, diff }: { selectedPf: number; plannedPoints: number; diff: number }) {
  const percent = plannedPoints > 0 ? Math.min(100, (selectedPf / plannedPoints) * 100) : selectedPf > 0 ? 100 : 0;
  const over = diff > 0;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ height: 8, borderRadius: 999, background: 'var(--baseline)', overflow: 'hidden' }}>
        <div
          style={{
            height: '100%',
            width: `${percent}%`,
            background: over ? 'var(--status-critical)' : 'var(--status-good)',
          }}
        />
      </div>
      <span className="tabular-nums" style={{ fontSize: 11.5, color: over ? 'var(--status-critical)' : 'var(--text-muted)' }}>
        {formatPf(selectedPf)} / {formatPf(plannedPoints)} PF planejados
        {diff !== 0 ? ` (${over ? '+' : ''}${formatPf(diff)})` : ''}
      </span>
    </div>
  );
}

function LabeledInput({
  label,
  value,
  onChange,
  onCommit,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onCommit: () => void;
  placeholder?: string;
}) {
  return (
    <div style={statCardStyle}>
      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{label}</span>
      <input
        className="tabular-nums"
        type="text"
        inputMode="decimal"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onCommit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
        style={{
          width: 90,
          padding: 0,
          border: 'none',
          background: 'transparent',
          color: 'var(--text-primary)',
          fontSize: 22,
          fontWeight: 700,
        }}
      />
    </div>
  );
}

/** Agrupa o par Backlog+Planejado de uma categoria (Exigência Legal ou Melhoria) empilhado numa só
 * coluna, em vez de cada um ser uma coluna horizontal própria — eram 4 colunas largas lado a lado
 * (+ a do Backlog do Produto), estourando a largura da tela; empilhando, viram 2, e ainda dá pra
 * comparar Backlog e Planejado da mesma categoria sem perder a visão de conjunto. */
function CategorySection({ icon, name, accent, children }: { icon: string; name: string; accent: string; children: React.ReactNode }) {
  return (
    <div style={{ flex: 1, minWidth: 320, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h2 style={{ fontSize: 14, margin: 0, color: accent, display: 'flex', alignItems: 'center', gap: 6 }}>
        <span aria-hidden>{icon}</span> {name}
      </h2>
      <div className="category-section" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 16, minHeight: 0 }}>
        {children}
      </div>
    </div>
  );
}

function Column({
  column,
  title,
  subtitle,
  items,
  pendingKeys,
  showSprintTag,
  draggedKeyRef,
  dragOverKey,
  setDragOverKey,
  onDrop,
  onTogglePending,
  onToggleAllPending,
  onEditStoryPoints,
  onMoveSelection,
  onRemoveFromScope,
}: {
  column: BacklogColumn;
  title: string;
  subtitle: string;
  items: BacklogItem[];
  pendingKeys: Set<string>;
  showSprintTag: boolean;
  draggedKeyRef: React.MutableRefObject<string | null>;
  dragOverKey: string | null;
  setDragOverKey: Dispatch<SetStateAction<string | null>>;
  onDrop: (column: BacklogColumn, targetKey: string | null) => void;
  onTogglePending: (key: string) => void;
  onToggleAllPending: (keys: string[], select: boolean) => void;
  onEditStoryPoints: (key: string, storyPoints: number) => void;
  /** Move na hora pra Planejado (deste grupo) ou de volta pro Backlog — botão do próprio card, sem
   * precisar marcar o checkbox e confirmar. */
  onMoveSelection: (item: BacklogItem, toPlanned: boolean) => void;
  /** Remove do plano um item trazido do backlog do produto, devolvendo-o pra lá. */
  onRemoveFromScope: (item: BacklogItem) => void;
}) {
  const allChecked = items.length > 0 && items.every((i) => pendingKeys.has(i.key));
  const fixedOrder = isFixedOrderColumn(column);
  const isPlanned = isPlannedColumn(column);

  return (
    <div style={{ flex: 1, minWidth: 300, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <h2 style={{ fontSize: 15, margin: 0 }}>{title}</h2>
          {items.length > 0 && (
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11.5,
                color: 'var(--text-muted)',
                cursor: 'pointer',
              }}
              title="Marcar/desmarcar todas as stories desta coluna"
            >
              <input
                type="checkbox"
                checked={allChecked}
                onChange={() => {
                  // Itens já confirmados como planejados ficam de fora — desmarcar "Selecionar
                  // todos" não deve gerar pedido de remoção pra eles (só o botão "Voltar pro
                  // Backlog" do card faz isso); afeta só quem ainda não está travado.
                  const affectedKeys = items.filter((i) => !(i.selected && pendingKeys.has(i.key))).map((i) => i.key);
                  onToggleAllPending(affectedKeys, !allChecked);
                }}
                style={{ cursor: 'pointer' }}
              />
              Selecionar todos
            </label>
          )}
        </div>
        <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '4px 0 0' }}>{subtitle}</p>
      </div>
      <div
        style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8, minHeight: 60 }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          onDrop(column, null);
        }}
      >
        {items.length === 0 && <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Nenhuma story aqui.</p>}
        {items.map((item, index) => (
          <BacklogCard
            key={item.key}
            item={item}
            rank={index + 1}
            checked={pendingKeys.has(item.key)}
            // Já confirmada como planejada (nada pendente) — desmarcar pelo checkbox não deve ser
            // possível, senão um clique sem querer vira um pedido de remoção escondido atrás de um
            // simples toggle. Desfazer o plano é só pelo botão "Voltar pro Backlog" do card.
            locked={item.selected && pendingKeys.has(item.key)}
            showSprintTag={showSprintTag}
            fixedOrder={fixedOrder}
            isDragOver={dragOverKey === item.key}
            onDragStart={() => {
              draggedKeyRef.current = item.key;
            }}
            onDragEnter={() => setDragOverKey(item.key)}
            onDragLeave={() => setDragOverKey((current) => (current === item.key ? null : current))}
            onDragEnd={() => setDragOverKey(null)}
            onDrop={() => onDrop(column, item.key)}
            onToggleSelected={() => onTogglePending(item.key)}
            onEditStoryPoints={(storyPoints) => onEditStoryPoints(item.key, storyPoints)}
            isPlanned={isPlanned}
            onMove={() => onMoveSelection(item, !isPlanned)}
            onRemoveFromScope={() => onRemoveFromScope(item)}
          />
        ))}
      </div>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div style={statCardStyle}>
      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{label}</span>
      <span className="tabular-nums" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2 }}>
        {value}
      </span>
      {hint && <span style={{ fontSize: 11, color: 'var(--status-warning)' }}>{hint}</span>}
    </div>
  );
}

/** Base visual comum a todo bloco da faixa de métricas (KPI, "Pontos planejados", "Plano da
 * sprint") — mesma superfície/borda/raio em todos, pra lerem como um conjunto só de stat cards em
 * vez de textos soltos lado a lado. */
const statCardStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  minWidth: 140,
  padding: '10px 16px',
  borderRadius: 10,
  background: 'var(--surface-2)',
  border: '1px solid var(--border)',
};

function CenteredMessage({ text }: { text: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: 'var(--text-secondary)', fontSize: 14 }}>
      {text}
    </div>
  );
}

// Ação secundária — discreta de propósito, pra não competir com a ação primária da tela
// (`confirmButtonStyle`). O contorno/fundo só aparece no hover, via classe ".btn-ghost" (precisa de
// CSS de verdade, não dá pra fazer hover com style inline).
const textButtonStyle: React.CSSProperties = {
  padding: '7px 12px',
  borderRadius: 8,
  color: 'var(--text-secondary)',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
};

function confirmButtonStyle(enabled: boolean): React.CSSProperties {
  return {
    padding: '8px 16px',
    borderRadius: 8,
    border: 'none',
    background: 'var(--series-impl)',
    color: '#fff',
    fontSize: 13.5,
    fontWeight: 700,
    cursor: enabled ? 'pointer' : 'default',
    opacity: enabled ? 1 : 0.5,
  };
}

const retryButtonStyle: React.CSSProperties = {
  padding: '8px 14px',
  borderRadius: 8,
  border: '1px solid var(--baseline)',
  background: 'var(--surface-1)',
  color: 'var(--text-primary)',
  fontSize: 13,
  cursor: 'pointer',
};
