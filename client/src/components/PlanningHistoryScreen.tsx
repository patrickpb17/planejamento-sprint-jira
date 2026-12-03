import { useEffect, useMemo, useState } from 'react';
import { getPlanningHistory, removePlanningHistoryEntries, ApiError } from '../api/client.js';
import { formatPf, formatDateBr } from '../format.js';
import type { PlanningHistoryEntry } from '../types.js';

type LoadState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'loaded' };

const STATUS_CATEGORY_COLOR: Record<string, string> = {
  Pendências: 'var(--text-muted)',
  'Em Progresso': 'var(--series-impl)',
  EmProgresso: 'var(--series-impl)',
  Concluído: 'var(--status-good)',
};

function entryId(entry: Pick<PlanningHistoryEntry, 'scopeId' | 'key'>): string {
  return `${entry.scopeId}::${entry.key}`;
}

interface SprintGroup {
  groupKey: string;
  sprintNames: string;
  sprintStartDate: string;
  entries: PlanningHistoryEntry[];
}

/**
 * Histórico de tudo que já foi confirmado como planejado, nesta sprint ou em qualquer outra já
 * trabalhada no painel — agrupado por sprint, mais recente primeiro. Existe porque, uma vez que uma
 * sprint fecha, o Jira para de devolvê-la (`GET /sprints` só lista abertas/futuras) e não dá mais pra
 * ver o que foi planejado nela por ali; aqui fica o retrato congelado da última confirmação.
 */
export default function PlanningHistoryScreen({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [entries, setEntries] = useState<PlanningHistoryEntry[]>([]);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  useEffect(() => {
    getPlanningHistory()
      .then((res) => {
        setEntries(res.items);
        setState({ status: 'loaded' });
      })
      .catch((err) => setState({ status: 'error', message: err instanceof ApiError ? err.message : 'Erro ao buscar o histórico.' }));
  }, []);

  const sorted = useMemo(
    () =>
      [...entries].sort((a, b) => {
        if (a.sprintStartDate !== b.sprintStartDate) return b.sprintStartDate.localeCompare(a.sprintStartDate);
        return b.confirmedAt.localeCompare(a.confirmedAt);
      }),
    [entries],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return sorted;
    return sorted.filter(
      (e) => e.key.toLowerCase().includes(term) || e.summary.toLowerCase().includes(term) || e.sprintNames.toLowerCase().includes(term),
    );
  }, [sorted, search]);

  // Agrupado por sprint (nome + data) — a ordem de `filtered` já é por sprint mais recente primeiro,
  // então cada grupo sai junto, sem precisar reordenar de novo aqui.
  const groups = useMemo(() => {
    const map = new Map<string, SprintGroup>();
    for (const entry of filtered) {
      const groupKey = `${entry.sprintStartDate}::${entry.sprintNames}`;
      let group = map.get(groupKey);
      if (!group) {
        group = { groupKey, sprintNames: entry.sprintNames, sprintStartDate: entry.sprintStartDate, entries: [] };
        map.set(groupKey, group);
      }
      group.entries.push(entry);
    }
    return [...map.values()];
  }, [filtered]);

  const searching = search.trim() !== '';

  function toggleExpanded(groupKey: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  }

  async function handleRemove(ids: string[]) {
    setBusy(true);
    setRemoveError(null);
    try {
      await removePlanningHistoryEntries(ids);
      const idSet = new Set(ids);
      setEntries((current) => current.filter((e) => !idSet.has(entryId(e))));
    } catch (err) {
      setRemoveError(err instanceof ApiError ? err.message : 'Erro ao remover do histórico.');
    } finally {
      setBusy(false);
    }
  }

  function handleRemoveOne(entry: PlanningHistoryEntry) {
    if (!window.confirm(`Remover "${entry.key}" do histórico de planejados?`)) return;
    void handleRemove([entryId(entry)]);
  }

  function handleRemoveGroup(group: SprintGroup) {
    if (!window.confirm(`Remover as ${group.entries.length} stories de "${group.sprintNames}" do histórico de planejados?`)) return;
    void handleRemove(group.entries.map(entryId));
  }

  function handleClearAll() {
    if (!window.confirm(`Limpar TODO o histórico de planejados (${entries.length} stories, todas as sprints)? Não dá pra desfazer.`)) return;
    void handleRemove(entries.map(entryId));
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'var(--page-plane)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'auto',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 24px', borderBottom: '1px solid var(--border)' }}>
        <h1 style={{ fontSize: 18, margin: 0 }}>✅ Planejados</h1>
        <button type="button" onClick={onClose} style={textButtonStyle}>
          Fechar
        </button>
      </div>

      {state.status === 'loading' && <p style={{ padding: 24 }}>Carregando...</p>}
      {state.status === 'error' && <p style={{ padding: 24, color: 'var(--status-critical)' }}>{state.message}</p>}

      {state.status === 'loaded' && (
        <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 1000 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por chave, resumo ou sprint..."
              style={searchInputStyle}
            />
            <button
              type="button"
              onClick={handleClearAll}
              disabled={busy || entries.length === 0}
              title="Remove tudo que está no histórico de planejados, de todas as sprints"
              style={dangerButtonStyle(!busy && entries.length > 0)}
            >
              🗑️ Limpar tudo
            </button>
          </div>
          {removeError && <p style={{ fontSize: 12.5, color: 'var(--status-critical)', margin: 0 }}>⚠️ {removeError}</p>}

          {groups.length === 0 && (
            <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {entries.length === 0 ? 'Nada confirmado como planejado ainda.' : 'Nenhum resultado pra essa busca.'}
            </p>
          )}

          {groups.map((group) => {
            const isOpen = searching || expanded.has(group.groupKey);
            const totalPf = group.entries.reduce((sum, e) => sum + (e.storyPoints ?? 0), 0);
            return (
              <div key={group.groupKey} style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 14px',
                    background: 'var(--surface-1)',
                    cursor: searching ? 'default' : 'pointer',
                  }}
                  onClick={searching ? undefined : () => toggleExpanded(group.groupKey)}
                >
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', width: 14, textAlign: 'center' }}>{isOpen ? '▾' : '▸'}</span>
                  <span style={{ fontWeight: 700, fontSize: 13.5 }} title={formatDateBr(group.sprintStartDate) ?? group.sprintStartDate}>
                    {group.sprintNames}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {group.entries.length} {group.entries.length === 1 ? 'story' : 'stories'} · {formatPf(totalPf)} PF
                  </span>
                  <span style={{ flex: 1 }} />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveGroup(group);
                    }}
                    disabled={busy}
                    title="Remove todas as stories desta sprint do histórico de planejados"
                    style={dangerButtonStyle(!busy)}
                  >
                    🗑️ Remover sprint
                  </button>
                </div>

                {isOpen && (
                  <table style={{ borderCollapse: 'collapse', fontSize: 12.5, width: '100%' }}>
                    <thead>
                      <tr>
                        <th style={headerCellStyle}>Story</th>
                        <th style={headerCellStyle}>Status</th>
                        <th style={headerCellStyle}>PF</th>
                        <th style={{ ...headerCellStyle, width: 1 }} />
                      </tr>
                    </thead>
                    <tbody>
                      {group.entries.map((entry) => (
                        <tr key={entryId(entry)}>
                          <td style={{ ...cellStyle, maxWidth: 460 }}>
                            <span style={{ fontWeight: 700 }}>{entry.key}</span> — {entry.summary}
                          </td>
                          <td style={{ ...cellStyle, color: STATUS_CATEGORY_COLOR[entry.statusCategory] ?? 'var(--text-muted)' }}>
                            {entry.status}
                          </td>
                          <td style={cellStyle} className="tabular-nums">
                            {entry.storyPoints !== null ? formatPf(entry.storyPoints) : '—'}
                          </td>
                          <td style={cellStyle}>
                            <button
                              type="button"
                              onClick={() => handleRemoveOne(entry)}
                              disabled={busy}
                              title="Remove esta story do histórico de planejados"
                              style={dangerButtonStyle(!busy)}
                            >
                              🗑️
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const textButtonStyle: React.CSSProperties = {
  padding: '7px 12px',
  borderRadius: 8,
  border: '1px solid var(--baseline)',
  background: 'var(--surface-1)',
  color: 'var(--text-primary)',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
};

function dangerButtonStyle(enabled: boolean): React.CSSProperties {
  return {
    padding: '4px 9px',
    borderRadius: 6,
    border: '1px solid var(--status-critical)',
    background: 'var(--surface-2)',
    color: 'var(--status-critical)',
    fontSize: 11.5,
    fontWeight: 600,
    cursor: enabled ? 'pointer' : 'default',
    opacity: enabled ? 1 : 0.5,
    flexShrink: 0,
  };
}

const searchInputStyle: React.CSSProperties = {
  padding: '8px 12px',
  borderRadius: 8,
  border: '1px solid var(--baseline)',
  background: 'var(--surface-1)',
  color: 'var(--text-primary)',
  fontSize: 13,
  maxWidth: 360,
  flex: 1,
};

const headerCellStyle: React.CSSProperties = {
  padding: '6px 10px',
  color: 'var(--text-muted)',
  fontWeight: 600,
  textAlign: 'left',
  borderBottom: '1px solid var(--border)',
};

const cellStyle: React.CSSProperties = {
  padding: '6px 10px',
  textAlign: 'left',
  borderBottom: '1px solid var(--border)',
};
