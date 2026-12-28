import { useState } from 'react';
import { ApiError } from '../api/client.js';
import type { SprintOption } from '../types.js';

/** Tela pra tirar uma ou mais sprints de um planejamento já aberto, sem apagar o cadastro inteiro —
 * o que estava salvo pro conjunto de sprints atual (seleção, ordem, horas/PF, pontos planejados)
 * migra pro novo conjunto no servidor, então nada se perde ao reduzir a combinação. */
export default function RemoveSprintScreen({
  currentSprints,
  onClose,
  onRemove,
}: {
  currentSprints: SprintOption[];
  onClose: () => void;
  onRemove: (sprintIds: string[]) => Promise<void>;
}) {
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  function toggle(id: string) {
    setCheckedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const wouldRemoveAll = checkedIds.size > 0 && checkedIds.size === currentSprints.length;

  async function confirm() {
    if (checkedIds.size === 0 || wouldRemoveAll) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onRemove([...checkedIds]);
      onClose();
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Erro ao remover a(s) sprint(s).');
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
        <h1 style={{ fontSize: 18, margin: 0 }}>➖ Remover sprint do planejamento</h1>
        <button type="button" onClick={onClose} style={textButtonStyle}>
          Fechar
        </button>
      </div>

      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <div style={{ width: 480, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
            Escolha a sprint (ou sprints) pra tirar deste planejamento — pelo menos uma precisa continuar marcada.
            O backlog volta a mostrar só as sprints restantes, sem apagar o cadastro.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {currentSprints.map((sprint) => (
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
                    início {sprint.startDate} · fim {sprint.endDate}
                  </span>
                </span>
              </label>
            ))}
          </div>

          {wouldRemoveAll && (
            <p style={{ color: 'var(--status-critical)', fontSize: 13, margin: 0 }}>
              ⚠️ Não dá pra remover todas — pelo menos uma sprint precisa continuar no planejamento.
            </p>
          )}
          {saveError && <p style={{ color: 'var(--status-critical)', fontSize: 13, margin: 0 }}>⚠️ {saveError}</p>}

          <button
            type="button"
            onClick={confirm}
            disabled={checkedIds.size === 0 || wouldRemoveAll || saving}
            style={confirmButtonStyle(checkedIds.size > 0 && !wouldRemoveAll && !saving)}
          >
            {saving ? 'Removendo...' : checkedIds.size > 1 ? `Remover ${checkedIds.size} sprints` : 'Remover sprint'}
          </button>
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
    border: '1px solid var(--status-critical)',
    background: 'var(--surface-2)',
    color: 'var(--status-critical)',
    fontSize: 14,
    fontWeight: 600,
    cursor: enabled ? 'pointer' : 'default',
    opacity: enabled ? 1 : 0.5,
  };
}
