import { useEffect, useRef, useState } from 'react';
import { getPrioritizedProductBacklog, searchAvailableProductBacklog, ApiError } from '../api/client.js';
import { formatPf } from '../format.js';
import type { ProductBacklogItem } from '../types.js';

const PAGE_SIZE = 30;
const SEARCH_DEBOUNCE_MS = 350;

/**
 * Coluna de consulta do backlog geral do produto — todas as Stories do mesmo projeto do Jira que
 * ainda não estão em nenhuma sprint, replicando a tela "Priorização de backlog" do Jira
 * (`secure/SprintAction.jspa`): as já priorizadas (`Priorizado = Sim`) primeiro, na mesma ordem de
 * lá (Rank nativo do Jira), e o restante buscável/paginado abaixo. Arraste um card pra uma das
 * colunas de planejamento pra trazê-lo pro plano desta sprint.
 */
export default function ProductBacklogColumn({
  projectKey,
  onDragItem,
  onDragEnd,
  onAdd,
  error,
  scopeKeys,
}: {
  projectKey: string | null;
  onDragItem: (item: ProductBacklogItem) => void;
  onDragEnd: () => void;
  /** Alternativa ao arraste (que depende do navegador suportar drag-and-drop nativo direito) —
   * `toPlanned` decide se entra direto no Planejado ou só no Backlog da sprint. */
  onAdd: (item: ProductBacklogItem, toPlanned: boolean) => void;
  /** Erro da última tentativa de trazer um item pro plano (arraste ou botão) — antes isso falhava
   * em silêncio. */
  error: string | null;
  /** Chaves das stories já trazidas pra este escopo (Backlog ou Planejado) — o Jira não sabe disso
   * (elas continuam sem sprint real atribuída), então sem isso elas nunca saem desta lista mesmo
   * depois de trazidas, dando a impressão de que o clique/arraste não fez nada. */
  scopeKeys: Set<string>;
}) {
  const [prioritized, setPrioritized] = useState<ProductBacklogItem[] | null>(null);
  const [prioritizedError, setPrioritizedError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [available, setAvailable] = useState<ProductBacklogItem[]>([]);
  const [availableTotal, setAvailableTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingAvailable, setLoadingAvailable] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [availableError, setAvailableError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (!projectKey) return;
    setPrioritized(null);
    setPrioritizedError(null);
    getPrioritizedProductBacklog(projectKey)
      .then((res) => setPrioritized(res.items))
      .catch((err) => setPrioritizedError(err instanceof ApiError ? err.message : 'Erro ao buscar as priorizadas.'));
  }, [projectKey]);

  useEffect(() => {
    if (!projectKey) return;
    const requestId = ++requestIdRef.current;
    setLoadingAvailable(true);
    setAvailableError(null);
    const timer = setTimeout(() => {
      searchAvailableProductBacklog(projectKey, search, 0, PAGE_SIZE)
        .then((page) => {
          if (requestIdRef.current !== requestId) return;
          setAvailable(page.items);
          setAvailableTotal(page.total);
          setHasMore(page.hasMore);
        })
        .catch((err) => {
          if (requestIdRef.current !== requestId) return;
          setAvailableError(err instanceof ApiError ? err.message : 'Erro ao buscar as disponíveis.');
        })
        .finally(() => {
          if (requestIdRef.current === requestId) setLoadingAvailable(false);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [projectKey, search]);

  function loadMore() {
    if (!projectKey) return;
    setLoadingMore(true);
    searchAvailableProductBacklog(projectKey, search, available.length, PAGE_SIZE)
      .then((page) => {
        setAvailable((current) => [...current, ...page.items]);
        setHasMore(page.hasMore);
      })
      .catch((err) => setAvailableError(err instanceof ApiError ? err.message : 'Erro ao buscar mais itens.'))
      .finally(() => setLoadingMore(false));
  }

  if (!projectKey) return null;

  const visiblePrioritized = prioritized?.filter((item) => !scopeKeys.has(item.key)) ?? null;
  const visibleAvailable = available.filter((item) => !scopeKeys.has(item.key));

  return (
    <div style={{ flex: 1, minWidth: 300, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div>
        <h2 style={{ fontSize: 15, margin: 0 }}>📋 Backlog do Produto</h2>
        <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '4px 0 0' }}>
          Stories fora de qualquer sprint — arraste um card até uma coluna de planejamento, ou use os botões "+ Backlog"/"+ Planejado" em cada card
        </p>
        {error && <p style={{ fontSize: 12.5, color: 'var(--status-critical)', margin: '6px 0 0', fontWeight: 600 }}>⚠️ {error}</p>}
      </div>

      {/* Sem scroll interno próprio (ao contrário do resto do layout de board) — um scroll aninhado
          aqui competia com o gesto nativo de arrastar, e o navegador não chegava a iniciar o drag
          (nenhum feedback visual, nem o cursor mudava). Cresce junto com o scroll geral da tela,
          igual as outras colunas. */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <section style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <h3 style={{ fontSize: 12.5, margin: 0, color: 'var(--text-secondary)' }}>📌 Priorizadas (ordem do Jira)</h3>
          {prioritizedError && <p style={{ fontSize: 12, color: 'var(--status-critical)', margin: 0 }}>{prioritizedError}</p>}
          {visiblePrioritized === null && !prioritizedError && <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Carregando...</p>}
          {visiblePrioritized?.length === 0 && <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Nenhuma story priorizada.</p>}
          {visiblePrioritized?.map((item) => (
            <ProductBacklogCard key={item.key} item={item} onDragItem={onDragItem} onDragEnd={onDragEnd} onAdd={onAdd} />
          ))}
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <h3 style={{ fontSize: 12.5, margin: 0, color: 'var(--text-secondary)' }}>
            📂 Disponíveis {availableTotal > 0 ? `(${availableTotal})` : ''}
          </h3>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por chave (COM-1234) ou texto do resumo..."
            style={searchInputStyle}
          />
          {availableError && <p style={{ fontSize: 12, color: 'var(--status-critical)', margin: 0 }}>{availableError}</p>}
          {loadingAvailable && <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Buscando...</p>}
          {!loadingAvailable && visibleAvailable.length === 0 && !availableError && (
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Nenhuma story encontrada.</p>
          )}
          {visibleAvailable.map((item) => (
            <ProductBacklogCard key={item.key} item={item} onDragItem={onDragItem} onDragEnd={onDragEnd} onAdd={onAdd} />
          ))}
          {hasMore && (
            <button type="button" onClick={loadMore} disabled={loadingMore} style={loadMoreButtonStyle}>
              {loadingMore ? 'Carregando...' : 'Carregar mais'}
            </button>
          )}
        </section>
      </div>
    </div>
  );
}

function ProductBacklogCard({
  item,
  onDragItem,
  onDragEnd,
  onAdd,
}: {
  item: ProductBacklogItem;
  onDragItem: (item: ProductBacklogItem) => void;
  onDragEnd: () => void;
  onAdd: (item: ProductBacklogItem, toPlanned: boolean) => void;
}) {
  return (
    <div
      className="backlog-card"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        onDragItem(item);
      }}
      onDragEnd={onDragEnd}
      title={`Arraste "${item.key}" pra uma coluna de planejamento`}
      style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}
    >
      <span style={{ flexShrink: 0, color: 'var(--text-muted)', fontSize: 14, lineHeight: 1, marginTop: 2, cursor: 'grab' }} aria-hidden="true">
        ⠿
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12.5 }}>
          <span style={{ fontWeight: 700 }}>{item.key}</span>
          {item.storyPoints !== null && <span className="tabular-nums">{formatPf(item.storyPoints)} PF</span>}
        </div>
        <p style={{ fontSize: 12.5, margin: '4px 0 0', lineHeight: 1.35 }}>{item.summary}</p>
        {item.legalRequirement && (
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>⚖️ {item.legalRequirement}</span>
        )}
        <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
          <button type="button" onClick={() => onAdd(item, false)} title="Traz pro Backlog desta sprint (sem confirmar o plano)" style={addButtonStyle}>
            + Backlog
          </button>
          <button type="button" onClick={() => onAdd(item, true)} title="Traz direto pro Planejado desta sprint" style={addButtonStyle}>
            + Planejado
          </button>
        </div>
      </div>
    </div>
  );
}

const searchInputStyle: React.CSSProperties = {
  padding: '6px 10px',
  borderRadius: 8,
  border: '1px solid var(--baseline)',
  background: 'var(--surface-1)',
  color: 'var(--text-primary)',
  fontSize: 12.5,
};

const addButtonStyle: React.CSSProperties = {
  padding: '3px 8px',
  borderRadius: 6,
  border: '1px solid var(--baseline)',
  background: 'var(--surface-2)',
  color: 'var(--text-secondary)',
  fontSize: 11,
  cursor: 'pointer',
};

const loadMoreButtonStyle: React.CSSProperties = {
  padding: '6px 10px',
  borderRadius: 8,
  border: '1px solid var(--baseline)',
  background: 'var(--surface-1)',
  color: 'var(--text-primary)',
  fontSize: 12.5,
  cursor: 'pointer',
};
