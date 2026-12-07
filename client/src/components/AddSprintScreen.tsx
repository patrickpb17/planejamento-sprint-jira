import { useEffect, useState } from 'react';
import { getSprints, ApiError } from '../api/client.js';
import type { SprintOption } from '../types.js';

type LoadState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'loaded'; sprints: SprintOption[] };

const STATE_LABEL: Record<string, string> = {
  ACTIVE: 'Em andamento',
  FUTURE: 'Planejamento/futura',
};

/** Tela pra unificar mais uma sprint a um planejamento já aberto, sem precisar criar um cadastro
 * novo só pra marcar mais de uma sprint — abre por cima do board, como as de Capacidade/Planejados. */
export default function AddSprintScreen({
  currentSprintIds,
  onClose,
  onAdd,
}: {
  currentSprintIds: string[];
  onClose: () => void;
  onAdd: (sprints: SprintOption[]) => Promise<void>;
}) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function load() {
    setState({ status: 'loading' });
    setCheckedIds(new Set());
    getSprints()
      .then((res) => setState({ status: 'loaded', sprints: res.sprints.filter((s) => !currentSprintIds.includes(s.id)) }))
      .catch((err) => setState({ status: 'error', message: err instanceof ApiError ? err.message : 'Erro ao buscar sprints.' }));
  }

  function toggle(id: string) {
    setCheckedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function confirm() {
    if (state.status !== 'loaded') return;
    const chosen = state.sprints.filter((s) => checkedIds.has(s.id));
    if (chosen.length === 0) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onAdd(chosen);
      onClose();
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Erro ao adicionar a(s) sprint(s).');
      setSaving(false);
    }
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
        <h1 style={{ fontSize: 18, margin: 0 }}>➕ Adicionar sprint ao planejamento</h1>
        <button type="button" onClick={onClose} style={textButtonStyle}>
          Fechar
        </button>
      </div>

      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <div style={{ width: 480, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
            Escolha a sprint (ou sprints) pra unificar com este planejamento — o backlog de todas elas passa a aparecer junto,
            sem precisar criar um cadastro novo.
          </p>

          {state.status === 'loading' && <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>Buscando sprints...</p>}

          {state.status === 'error' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p style={{ color: 'var(--status-critical)', fontSize: 13, margin: 0 }}>{state.message}</p>
              <button type="button" onClick={load} style={retryButtonStyle}>
                Tentar de novo
              </button>
            </div>
          )}

          {state.status === 'loaded' && state.sprints.length === 0 && (
            <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
              Não há outras sprints abertas ou futuras pra adicionar.
            </p>
          )}

          {state.status === 'loaded' && state.sprints.length > 0 && (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {state.sprints.map((sprint) => (
                  <label key={sprint.id} style={sprintOptionStyle}>
                    <input
                      type="checkbox"
                      checked={checkedIds.has(sprint.id)}
                      onChange={() => toggle(sprint.id)}
                      style={{ cursor: 'pointer', marginTop: 3, flexShrink: 0 }}
                    />
                    <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ fontWeight: 600 }}>{sprint.name}</span>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {STATE_LABEL[sprint.state] ?? sprint.state} · início {sprint.startDate} · fim {sprint.endDate}
                      </span>
                    </span>
                  </label>
                ))}
              </div>

              {saveError && <p style={{ color: 'var(--status-critical)', fontSize: 13, margin: 0 }}>⚠️ {saveError}</p>}

              <button
                type="button"
                onClick={confirm}
                disabled={checkedIds.size === 0 || saving}
                style={confirmButtonStyle(checkedIds.size > 0 && !saving)}
              >
                {saving ? 'Adicionando...' : checkedIds.size > 1 ? `Adicionar ${checkedIds.size} sprints` : 'Adicionar sprint'}
              </button>
            </>
          )}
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

const sprintOptionStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: 10,
  padding: '12px 16px',
  borderRadius: 10,
  border: '1px solid var(--baseline)',
  background: 'var(--surface-1)',
  color: 'var(--text-primary)',
  fontSize: 14,
  cursor: 'pointer',
};

function confirmButtonStyle(enabled: boolean): React.CSSProperties {
  return {
    padding: '10px 16px',
    borderRadius: 8,
    border: 'none',
    background: 'var(--series-impl)',
    color: '#fff',
    fontSize: 14,
    fontWeight: 600,
    cursor: enabled ? 'pointer' : 'default',
    opacity: enabled ? 1 : 0.5,
  };
}
