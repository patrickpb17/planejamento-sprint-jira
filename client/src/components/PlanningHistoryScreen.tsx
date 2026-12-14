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

interface SprintSubGroup {
  groupKey: string;
  sprintNames: string;
  sprintStartDate: string;
  entries: PlanningHistoryEntry[];
}

/** Uma linha de topo na lista: ou um cadastro de planejamento (com as sprints que ele unifica
 * aninhadas dentro), ou — pra entradas de antes dessa ligação existir — uma sprint solta, exibida
 * exatamente como antes. */
interface TopGroup {
  groupKey: string;
  kind: 'plan' | 'legacy';
  title: string;
  /** Mais recente entre as sub-sprints, só pra ordenar a lista. */
  sortDate: string;
  subGroups: SprintSubGroup[];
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
      (e) =>
        e.key.toLowerCase().includes(term) ||
        e.summary.toLowerCase().includes(term) ||
        e.sprintNames.toLowerCase().includes(term) ||
        (e.planName ?? '').toLowerCase().includes(term),
    );
  }, [sorted, search]);

  // Agrupa primeiro por cadastro de planejamento (plan.id), com cada sprint que ele unifica aninhada
  // dentro — entradas sem planId (de antes dessa ligação existir) continuam soltas por sprint, como
  // sempre foram. A ordem de `filtered` já é por data mais recente primeiro, então cada (sub)grupo
  // sai junto, sem precisar reordenar de novo aqui.
  const groups = useMemo(() => {
    const planSubGroups = new Map<string, Map<string, SprintSubGroup>>();
    const planLatestName = new Map<string, { name: string; confirmedAt: string }>();
    const legacySubGroups = new Map<string, SprintSubGroup>();

    for (const entry of filtered) {
      const subKey = `${entry.sprintStartDate}::${entry.sprintNames}`;
      if (entry.planId) {
        let subMap = planSubGroups.get(entry.planId);
        if (!subMap) {
          subMap = new Map();
          planSubGroups.set(entry.planId, subMap);
        }
        let sub = subMap.get(subKey);
        if (!sub) {
          sub = { groupKey: `${entry.planId}::${subKey}`, sprintNames: entry.sprintNames, sprintStartDate: entry.sprintStartDate, entries: [] };
          subMap.set(subKey, sub);
        }
        sub.entries.push(entry);

        const best = planLatestName.get(entry.planId);
        if ((!best || entry.confirmedAt > best.confirmedAt) && entry.planName) {
          planLatestName.set(entry.planId, { name: entry.planName, confirmedAt: entry.confirmedAt });
        }
      } else {
        let sub = legacySubGroups.get(subKey);
        if (!sub) {
          sub = { groupKey: `legacy::${subKey}`, sprintNames: entry.sprintNames, sprintStartDate: entry.sprintStartDate, entries: [] };
          legacySubGroups.set(subKey, sub);
        }
        sub.entries.push(entry);
      }
    }

    const top: TopGroup[] = [];
    for (const [planId, subMap] of planSubGroups) {
      const subGroups = [...subMap.values()].sort((a, b) => b.sprintStartDate.localeCompare(a.sprintStartDate));
      const sortDate = subGroups.reduce((max, s) => (s.sprintStartDate > max ? s.sprintStartDate : max), '');
      top.push({
        groupKey: planId,
        kind: 'plan',
        title: planLatestName.get(planId)?.name ?? '(planejamento sem nome)',
        sortDate,
        subGroups,
      });
    }
    for (const sub of legacySubGroups.values()) {
      top.push({ groupKey: sub.groupKey, kind: 'legacy', title: sub.sprintNames, sortDate: sub.sprintStartDate, subGroups: [sub] });
    }
    return top.sort((a, b) => b.sortDate.localeCompare(a.sortDate));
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

  function handleRemoveEntries(entriesToRemove: PlanningHistoryEntry[], label: string) {
    if (!window.confirm(`Remover as ${entriesToRemove.length} stories de "${label}" do histórico de planejados?`)) return;
    void handleRemove(entriesToRemove.map(entryId));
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

          {groups.map((topGroup) => {
            const isOpen = searching || expanded.has(topGroup.groupKey);
            const allEntries = topGroup.subGroups.flatMap((s) => s.entries);
            const totalPf = allEntries.reduce((sum, e) => sum + (e.storyPoints ?? 0), 0);
            return (
              <div key={topGroup.groupKey} style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 14px',
                    background: 'var(--surface-1)',
                    cursor: searching ? 'default' : 'pointer',
                  }}
                  onClick={searching ? undefined : () => toggleExpanded(topGroup.groupKey)}
                >
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', width: 14, textAlign: 'center' }}>{isOpen ? '▾' : '▸'}</span>
                  {topGroup.kind === 'plan' && <span title="Cadastro de planejamento">🗂️</span>}
                  <span style={{ fontWeight: 700, fontSize: 13.5 }} title={formatDateBr(topGroup.sortDate) ?? topGroup.sortDate}>
                    {topGroup.title}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {topGroup.kind === 'plan' && `${topGroup.subGroups.length} ${topGroup.subGroups.length === 1 ? 'sprint' : 'sprints'} · `}
                    {allEntries.length} {allEntries.length === 1 ? 'story' : 'stories'} · {formatPf(totalPf)} PF
                  </span>
                  <span style={{ flex: 1 }} />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveEntries(allEntries, topGroup.title);
                    }}
                    disabled={busy}
                    title={topGroup.kind === 'plan' ? 'Remove todas as stories deste planejamento do histórico de planejados' : 'Remove todas as stories desta sprint do histórico de planejados'}
                    style={dangerButtonStyle(!busy)}
                  >
                    {topGroup.kind === 'plan' ? '🗑️ Remover planejamento' : '🗑️ Remover sprint'}
                  </button>
                </div>

                {isOpen &&
                  topGroup.subGroups.map((sub) => {
                    const subTotalPf = sub.entries.reduce((sum, e) => sum + (e.storyPoints ?? 0), 0);
                    return (
                      <div key={sub.groupKey}>
                        {topGroup.kind === 'plan' && (
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 10,
                              padding: '7px 14px 7px 32px',
                              background: 'var(--surface-2)',
                              borderTop: '1px solid var(--border)',
                            }}
                          >
                            <span style={{ fontWeight: 600, fontSize: 12.5 }} title={formatDateBr(sub.sprintStartDate) ?? sub.sprintStartDate}>
                              {sub.sprintNames}
                            </span>
                            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              {sub.entries.length} {sub.entries.length === 1 ? 'story' : 'stories'} · {formatPf(subTotalPf)} PF
                            </span>
                            <span style={{ flex: 1 }} />
                            <button
                              type="button"
                              onClick={() => handleRemoveEntries(sub.entries, sub.sprintNames)}
                              disabled={busy}
                              title="Remove todas as stories desta sprint do histórico de planejados"
                              style={dangerButtonStyle(!busy)}
                            >
                              🗑️ Remover sprint
                            </button>
                          </div>
                        )}
                        <table style={{ borderCollapse: 'collapse', fontSize: 12.5, width: '100%' }}>
                          <thead>
                            <tr>
                              <th style={headerCellStyle}>Story</th>
                              <th style={headerCellStyle}>Status</th>
                              <th style={headerCellStyle}>PF</th>
                            </tr>
                          </thead>
                          <tbody>
                            {sub.entries.map((entry) => (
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
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  })}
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
