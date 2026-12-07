import { useEffect, useState } from 'react';
import { getSprints, createPlanningRecord, ApiError } from '../api/client.js';
import type { PlanningRecord, SprintOption } from '../types.js';
import type { Theme } from '../App.js';
import TopBar from './TopBar.js';

type LoadState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'loaded'; sprints: SprintOption[] };

const STATE_LABEL: Record<string, string> = {
  ACTIVE: 'Em andamento',
  FUTURE: 'Planejamento/futura',
};

function todayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export default function SprintPicker({
  onPick,
  onBack,
  onOpenSettings,
  theme,
  onToggleTheme,
}: {
  onPick: (sprints: SprintOption[], record: PlanningRecord) => void;
  /** Quando informado, mostra um "← Voltar" (usado quando esta tela abre por cima da lista de
   * planejamentos salvos, em vez de ser a única tela de entrada). */
  onBack?: () => void;
  onOpenSettings: () => void;
  theme: Theme;
  onToggleTheme: () => void;
}) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [name, setName] = useState('');
  const [date, setDate] = useState(todayISO);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    load();
  }, []);

  function load() {
    setState({ status: 'loading' });
    setCheckedIds(new Set());
    getSprints()
      .then((res) => setState({ status: 'loaded', sprints: res.sprints }))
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
    const trimmedName = name.trim();
    if (!trimmedName) {
      setSaveError('Dê um nome pra este planejamento.');
      return;
    }
    if (!date) {
      setSaveError('Informe a data do planejamento.');
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      const created = await createPlanningRecord({ name: trimmedName, date, sprintIds: chosen.map((s) => s.id) });
      onPick(chosen, created);
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Erro ao salvar o planejamento.');
      setSaving(false);
    }
  }

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <TopBar title="Planejamento de backlog" theme={theme} onToggleTheme={onToggleTheme} onOpenSettings={onOpenSettings} />
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <div style={{ width: 480, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {onBack && (
            <button type="button" onClick={onBack} style={backLinkStyle}>
              ← Voltar pros planejamentos salvos
            </button>
          )}

          <div>
            <h2 style={{ fontSize: 16, margin: 0 }}>Novo planejamento</h2>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '6px 0 0' }}>
              Dê um nome e escolha a sprint (ou sprints) — sprints abertas ou futuras (sprints já fechadas ficam de fora).
              Marque mais de uma pra unificar o backlog delas num cálculo só. Depois de salvo, esse planejamento fica
              disponível pra reabrir, mesmo depois de fechar o painel.
            </p>
          </div>

          <label style={fieldLabelStyle}>
            Nome do planejamento
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ex.: Sprint 12 - Contratos"
              style={inputStyle}
            />
          </label>

          <label style={fieldLabelStyle}>
            Data
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inputStyle} />
          </label>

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
              Nenhuma sprint aberta ou futura encontrada para essa vertical.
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
                {saving
                  ? 'Salvando...'
                  : checkedIds.size > 1
                    ? `Salvar e unificar ${checkedIds.size} sprints`
                    : 'Salvar e abrir backlog'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const fieldLabelStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  fontSize: 13,
  color: 'var(--text-secondary)',
};

const inputStyle: React.CSSProperties = {
  padding: '8px 10px',
  borderRadius: 8,
  border: '1px solid var(--baseline)',
  background: 'var(--surface-1)',
  color: 'var(--text-primary)',
  fontSize: 14,
};

const backLinkStyle: React.CSSProperties = {
  alignSelf: 'flex-start',
  padding: 0,
  border: 'none',
  background: 'none',
  color: 'var(--text-secondary)',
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
