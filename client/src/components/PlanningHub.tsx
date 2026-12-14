import { useEffect, useState } from 'react';
import { getPlanningRecords, deletePlanningRecord, renamePlanningRecord, getSprints, ApiError } from '../api/client.js';
import { formatDateBr } from '../format.js';
import type { PlanningRecord, SprintOption } from '../types.js';
import type { Theme } from '../App.js';
import TopBar from './TopBar.js';
import SprintPicker from './SprintPicker.js';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'loaded'; records: PlanningRecord[]; sprints: SprintOption[] };

/**
 * Tela de entrada do painel: lista os planejamentos já cadastrados (nome + data + sprints
 * escolhidas, sobrevive a F5/fechar e abrir de novo) e dá acesso ao histórico global de Planejados
 * sem precisar escolher sprint nenhuma antes — e à criação de um planejamento novo (SprintPicker).
 */
export default function PlanningHub({
  onPick,
  onOpenSettings,
  onOpenHistory,
  onOpenCapacity,
  theme,
  onToggleTheme,
}: {
  onPick: (sprints: SprintOption[], record: PlanningRecord) => void;
  onOpenSettings: () => void;
  onOpenHistory: () => void;
  onOpenCapacity: () => void;
  theme: Theme;
  onToggleTheme: () => void;
}) {
  const [view, setView] = useState<'list' | 'new'>('list');
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  useEffect(() => {
    if (view === 'list') load();
  }, [view]);

  function load() {
    setState({ status: 'loading' });
    Promise.all([getPlanningRecords(), getSprints()])
      .then(([records, sprints]) => setState({ status: 'loaded', records: records.items, sprints: sprints.sprints }))
      .catch((err) =>
        setState({ status: 'error', message: err instanceof ApiError ? err.message : 'Erro ao buscar os planejamentos salvos.' }),
      );
  }

  function openRecord(record: PlanningRecord) {
    if (state.status !== 'loaded') return;
    setActionError(null);
    const matched = state.sprints.filter((s) => record.sprintIds.includes(s.id));
    if (matched.length === 0) {
      setActionError(
        `As sprints de "${record.name}" já fecharam (ou não existem mais) — não dá pra reabrir este planejamento. Remova-o ou crie um novo.`,
      );
      return;
    }
    onPick(matched, record);
  }

  function startEditing(record: PlanningRecord) {
    setActionError(null);
    setEditingId(record.id);
    setEditingName(record.name);
  }

  async function saveEditing(id: string) {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setActionError('Dê um nome pro planejamento.');
      return;
    }
    setBusyId(id);
    setActionError(null);
    try {
      const updated = await renamePlanningRecord(id, trimmed);
      setState((current) =>
        current.status === 'loaded' ? { ...current, records: current.records.map((r) => (r.id === id ? updated : r)) } : current,
      );
      setEditingId(null);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Erro ao renomear o planejamento.');
    } finally {
      setBusyId(null);
    }
  }

  async function removeRecord(record: PlanningRecord) {
    if (
      !window.confirm(
        `Remover o cadastro "${record.name}" da lista? Isso só tira este atalho — não mexe nas sprints nem no backlog delas.`,
      )
    ) {
      return;
    }
    setBusyId(record.id);
    setActionError(null);
    try {
      await deletePlanningRecord(record.id);
      setState((current) => (current.status === 'loaded' ? { ...current, records: current.records.filter((r) => r.id !== record.id) } : current));
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Erro ao remover o planejamento.');
    } finally {
      setBusyId(null);
    }
  }

  if (view === 'new') {
    return (
      <SprintPicker
        onPick={onPick}
        onBack={() => setView('list')}
        onOpenSettings={onOpenSettings}
        theme={theme}
        onToggleTheme={onToggleTheme}
      />
    );
  }

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <TopBar
        title="Planejamento de backlog"
        theme={theme}
        onToggleTheme={onToggleTheme}
        onOpenSettings={onOpenSettings}
        right={
          <>
            <button type="button" onClick={onOpenCapacity} style={textButtonStyle}>
              👥 Capacidade do Time
            </button>
            <button type="button" onClick={onOpenHistory} style={textButtonStyle}>
              ✅ Planejados
            </button>
          </>
        }
      />
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <div style={{ width: 520, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <h2 style={{ fontSize: 16, margin: 0 }}>Meus planejamentos</h2>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '6px 0 0' }}>
                Escolha um planejamento já cadastrado pra reabrir, ou crie um novo.
              </p>
            </div>
            <button type="button" onClick={() => setView('new')} style={newButtonStyle}>
              ➕ Novo planejamento
            </button>
          </div>

          {state.status === 'loading' && <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>Carregando...</p>}

          {state.status === 'error' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p style={{ color: 'var(--status-critical)', fontSize: 13, margin: 0 }}>{state.message}</p>
              <button type="button" onClick={load} style={retryButtonStyle}>
                Tentar de novo
              </button>
            </div>
          )}

          {actionError && <p style={{ color: 'var(--status-critical)', fontSize: 13, margin: 0 }}>⚠️ {actionError}</p>}

          {state.status === 'loaded' && state.records.length === 0 && (
            <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
              Nenhum planejamento salvo ainda — clique em "➕ Novo planejamento" pra criar o primeiro.
            </p>
          )}

          {state.status === 'loaded' &&
            state.records.map((record) => {
              const sprintNames = record.sprintIds
                .map((id) => state.sprints.find((s) => s.id === id)?.name ?? null)
                .filter((n): n is string => n !== null);
              const isEditing = editingId === record.id;
              return (
                <div key={record.id} style={recordRowStyle}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, flex: 1 }}>
                    {isEditing ? (
                      <input
                        autoFocus
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveEditing(record.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        style={editInputStyle}
                      />
                    ) : (
                      <span style={{ fontWeight: 600 }}>{record.name}</span>
                    )}
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {formatDateBr(record.date) ?? record.date} ·{' '}
                      {sprintNames.length > 0 ? sprintNames.join(', ') : `${record.sprintIds.length} sprint(s) não encontrada(s) — já fechou?`}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    {isEditing ? (
                      <>
                        <button type="button" onClick={() => saveEditing(record.id)} disabled={busyId === record.id} style={openButtonStyle}>
                          Salvar
                        </button>
                        <button type="button" onClick={() => setEditingId(null)} disabled={busyId === record.id} style={retryButtonStyle}>
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" onClick={() => openRecord(record)} style={openButtonStyle}>
                          Abrir
                        </button>
                        <button type="button" onClick={() => startEditing(record)} title="Renomear este planejamento" style={editButtonStyle}>
                          ✏️
                        </button>
                        <button
                          type="button"
                          onClick={() => removeRecord(record)}
                          disabled={busyId === record.id}
                          title="Remover este cadastro da lista"
                          style={removeButtonStyle}
                        >
                          🗑️
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
      </div>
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

const newButtonStyle: React.CSSProperties = {
  padding: '9px 14px',
  borderRadius: 8,
  border: 'none',
  background: 'var(--series-impl)',
  color: '#fff',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  flexShrink: 0,
};

const retryButtonStyle: React.CSSProperties = {
  alignSelf: 'flex-start',
  padding: '8px 14px',
  borderRadius: 8,
  border: '1px solid var(--baseline)',
  background: 'var(--surface-1)',
  color: 'var(--text-primary)',
  fontSize: 13,
  cursor: 'pointer',
};

const recordRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 10,
  padding: '12px 16px',
  borderRadius: 10,
  border: '1px solid var(--baseline)',
  background: 'var(--surface-1)',
  fontSize: 14,
};

const openButtonStyle: React.CSSProperties = {
  padding: '6px 12px',
  borderRadius: 8,
  border: 'none',
  background: 'var(--series-impl)',
  color: '#fff',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
};

const editButtonStyle: React.CSSProperties = {
  padding: '6px 10px',
  borderRadius: 8,
  border: '1px solid var(--baseline)',
  background: 'var(--surface-2)',
  color: 'var(--text-primary)',
  fontSize: 13,
  cursor: 'pointer',
};

const editInputStyle: React.CSSProperties = {
  padding: '5px 8px',
  borderRadius: 6,
  border: '1px solid var(--baseline)',
  background: 'var(--page-plane)',
  color: 'var(--text-primary)',
  fontSize: 14,
  fontWeight: 600,
  width: '100%',
};

const removeButtonStyle: React.CSSProperties = {
  padding: '6px 10px',
  borderRadius: 8,
  border: '1px solid var(--status-critical)',
  background: 'var(--surface-2)',
  color: 'var(--status-critical)',
  fontSize: 13,
  cursor: 'pointer',
};
