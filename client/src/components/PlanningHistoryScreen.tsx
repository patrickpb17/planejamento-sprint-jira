import { useEffect, useMemo, useState } from 'react';
import { getPlanningHistory, ApiError } from '../api/client.js';
import { formatPf, formatDateBr } from '../format.js';
import type { PlanningHistoryEntry } from '../types.js';

type LoadState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'loaded' };

const STATUS_CATEGORY_COLOR: Record<string, string> = {
  Pendências: 'var(--text-muted)',
  'Em Progresso': 'var(--series-impl)',
  EmProgresso: 'var(--series-impl)',
  Concluído: 'var(--status-good)',
};

/**
 * Histórico de tudo que já foi confirmado como planejado, nesta sprint ou em qualquer outra já
 * trabalhada no painel — mais recente primeiro. Existe porque, uma vez que uma sprint fecha, o
 * Jira para de devolvê-la (`GET /sprints` só lista abertas/futuras) e não dá mais pra ver o que foi
 * planejado nela por ali; aqui fica o retrato congelado da última confirmação.
 */
export default function PlanningHistoryScreen({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [entries, setEntries] = useState<PlanningHistoryEntry[]>([]);
  const [search, setSearch] = useState('');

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
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por chave, resumo ou sprint..."
            style={searchInputStyle}
          />

          {filtered.length === 0 && (
            <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {entries.length === 0 ? 'Nada confirmado como planejado ainda.' : 'Nenhum resultado pra essa busca.'}
            </p>
          )}

          {filtered.length > 0 && (
            <div style={{ overflow: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', fontSize: 12.5, width: '100%' }}>
                <thead>
                  <tr>
                    <th style={headerCellStyle}>Sprint</th>
                    <th style={headerCellStyle}>Story</th>
                    <th style={headerCellStyle}>Status</th>
                    <th style={headerCellStyle}>PF</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((entry) => (
                    <tr key={`${entry.scopeId}::${entry.key}`}>
                      <td style={cellStyle} title={formatDateBr(entry.sprintStartDate) ?? entry.sprintStartDate}>
                        {entry.sprintNames}
                      </td>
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
          )}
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

const searchInputStyle: React.CSSProperties = {
  padding: '8px 12px',
  borderRadius: 8,
  border: '1px solid var(--baseline)',
  background: 'var(--surface-1)',
  color: 'var(--text-primary)',
  fontSize: 13,
  maxWidth: 360,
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
