import { useState } from 'react';
import type { BacklogItem } from '../types.js';
import { formatPf, formatDateBr } from '../format.js';

const STATUS_CATEGORY_COLOR: Record<string, string> = {
  Pendências: 'var(--text-muted)',
  'Em Progresso': 'var(--series-impl)',
  EmProgresso: 'var(--series-impl)',
  Concluído: 'var(--status-good)',
};

/** Mesma cor usada pra agrupar as colunas (`--cat-legal`/`--cat-melhoria`) — repetida aqui como uma
 * faixa na lateral do card, pra dar pra reconhecer a categoria mesmo sem ler o texto. */
const GROUP_ACCENT_COLOR: Record<BacklogItem['group'], string> = {
  legislacao: 'var(--cat-legal)',
  melhoria: 'var(--cat-melhoria)',
};

export default function BacklogCard({
  item,
  rank,
  checked,
  showSprintTag,
  fixedOrder,
  isDragOver,
  onDragStart,
  onDragEnter,
  onDragLeave,
  onDragEnd,
  onDrop,
  onToggleSelected,
  onEditStoryPoints,
  isPlanned,
  onMove,
  onRemoveFromScope,
  locked,
}: {
  item: BacklogItem;
  rank: number;
  /** Marcação ainda não confirmada — só vira `item.selected` (e move a story de coluna) ao clicar em
   * "Confirmar seleção em massa". */
  checked: boolean;
  /** true quando o checkbox já reflete o estado confirmado (já está planejada, sem nada pendente) —
   * fica desabilitado, pra não virar sem querer um pedido de remoção escondido atrás de um toggle.
   * Desfazer o plano é só pelo botão "Voltar pro Backlog". */
  locked: boolean;
  /** Mostra de qual sprint a story veio — só faz sentido quando o painel unifica mais de uma. */
  showSprintTag: boolean;
  /** true na coluna de Exigência legal: a ordem dentro dela é sempre pelo prazo, então arrastar pra
   * dentro da mesma coluna não reordena — só arrastar pra outra coluna tem efeito. */
  fixedOrder: boolean;
  isDragOver: boolean;
  onDragStart: () => void;
  onDragEnter: () => void;
  onDragLeave: () => void;
  onDragEnd: () => void;
  onDrop: () => void;
  onToggleSelected: () => void;
  /** Edita o PF direto no Jira (campo Story Points da issue). */
  onEditStoryPoints: (storyPoints: number) => void;
  /** true se o card está numa coluna "Planejado" — decide o rótulo/direção do botão `onMove`. */
  isPlanned: boolean;
  /** Move na hora pra Planejado, ou de volta pro Backlog (mesmo grupo) — sem precisar marcar o
   * checkbox e confirmar. */
  onMove: () => void;
  /** Remove do plano desta sprint e devolve pro Backlog do Produto — vale pra qualquer card; pra um
   * item que já estava de fato na sprint no Jira, isso também limpa a sprint real da issue. */
  onRemoveFromScope: () => void;
}) {
  const statusColor = STATUS_CATEGORY_COLOR[item.statusCategory] ?? 'var(--text-muted)';

  return (
    <div
      className={`backlog-card${isDragOver ? ' drag-over' : ''}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        onDragStart();
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragEnd={onDragEnd}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onDrop();
      }}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: 14,
        borderRadius: 10,
        border: checked ? '1px solid var(--series-impl)' : '1px solid var(--baseline)',
        borderLeft: `4px solid ${GROUP_ACCENT_COLOR[item.group]}`,
        background: 'var(--surface-1)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
        <input
          type="checkbox"
          checked={checked}
          disabled={locked}
          onChange={onToggleSelected}
          title={
            locked
              ? 'Já confirmada como planejada — use "↩️ Voltar pro Backlog" no card pra desfazer'
              : 'Marcar pra incluir em seleção em massa (clique em "Confirmar seleção em massa" pra aplicar todas de uma vez)'
          }
          style={{ marginTop: 3, cursor: locked ? 'default' : 'pointer', flexShrink: 0 }}
        />
        <span
          className="tabular-nums"
          style={{
            flexShrink: 0,
            width: 22,
            height: 22,
            borderRadius: 6,
            background: 'var(--surface-2)',
            color: 'var(--text-secondary)',
            fontSize: 11,
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          title={
            fixedOrder
              ? 'Ordem pelo prazo da exigência legal (arraste só pra mover de coluna)'
              : 'Prioridade dentro do grupo (arraste pra reordenar ou mudar de coluna)'
          }
        >
          {rank}
        </span>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <a
              href={item.url}
              target="_blank"
              rel="noreferrer"
              style={{ color: 'var(--series-impl)', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}
            >
              {item.key}
            </a>
            <span style={{ fontSize: 11.5, color: statusColor }}>{item.status}</span>
            {showSprintTag && item.sprintName && (
              <span
                style={{
                  fontSize: 10.5,
                  padding: '1px 7px',
                  borderRadius: 999,
                  background: 'var(--surface-2)',
                  color: 'var(--text-secondary)',
                }}
              >
                {item.sprintName}
              </span>
            )}
          </div>
          <span style={{ fontSize: 13.5, color: 'var(--text-primary)', overflowWrap: 'anywhere' }}>{item.summary}</span>
        </div>
        <StoryPointsBadge value={item.storyPoints} onSave={onEditStoryPoints} />
      </div>

      {item.legalRequirement && (
        <span style={{ fontSize: 12, color: 'var(--cat-legal)', overflowWrap: 'anywhere' }}>
          ⚖️ {item.legalRequirement}
          {item.legalDeadline ? ` · prazo ${formatDateBr(item.legalDeadline)}` : ''}
        </span>
      )}

      {(item.labels.length > 0 || item.reporter) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {item.reporter && <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>PO: {item.reporter}</span>}
          {item.labels.map((label) => (
            <span
              key={label}
              style={{
                fontSize: 11,
                padding: '2px 7px',
                borderRadius: 999,
                border: '1px solid var(--border)',
                color: 'var(--text-muted)',
              }}
            >
              {label}
            </span>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: 6 }}>
        <button
          type="button"
          onClick={onMove}
          title={isPlanned ? 'Volta pro Backlog desta sprint (sai do planejado)' : 'Move direto pro Planejado desta sprint'}
          style={moveButtonStyle}
        >
          {isPlanned ? '↩️ Voltar pro Backlog' : '✅ Planejar'}
        </button>
        <button
          type="button"
          onClick={onRemoveFromScope}
          title="Remove do plano desta sprint e devolve pro Backlog do Produto"
          style={removeButtonStyle}
        >
          🗑️ Remover do plano
        </button>
      </div>
    </div>
  );
}

/** PF clicável: um clique troca pra um campo numérico; Enter/perder o foco salva (e grava o PF
 * direto no Jira, via `onSave`) — Esc cancela sem salvar. */
function StoryPointsBadge({ value, onSave }: { value: number | null; onSave: (value: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value === null ? '' : formatPf(value));

  function commit() {
    setEditing(false);
    const parsed = Number(draft.trim().replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 0) {
      setDraft(value === null ? '' : formatPf(value));
      return;
    }
    if (value !== null && parsed === value) return;
    onSave(parsed);
  }

  if (editing) {
    return (
      <input
        autoFocus
        type="text"
        inputMode="decimal"
        className="tabular-nums"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setDraft(value === null ? '' : formatPf(value));
            setEditing(false);
          }
        }}
        style={{
          flexShrink: 0,
          width: 56,
          padding: '2px 6px',
          borderRadius: 999,
          border: '1px solid var(--series-impl)',
          background: 'var(--surface-1)',
          color: 'var(--text-primary)',
          fontSize: 12,
          fontWeight: 700,
          textAlign: 'center',
        }}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      title="Clique pra editar o PF — grava direto no Jira"
      className="tabular-nums"
      style={{
        flexShrink: 0,
        padding: '3px 8px',
        borderRadius: 999,
        border: 'none',
        background: value === null ? 'var(--surface-2)' : 'var(--series-impl)',
        color: value === null ? 'var(--text-muted)' : '#fff',
        fontSize: 12,
        fontWeight: 700,
        cursor: 'pointer',
      }}
    >
      {value === null ? 'sem PF' : `${formatPf(value)} PF`}
    </button>
  );
}

const moveButtonStyle: React.CSSProperties = {
  padding: '3px 8px',
  borderRadius: 6,
  border: '1px solid var(--baseline)',
  background: 'var(--surface-2)',
  color: 'var(--text-secondary)',
  fontSize: 11,
  cursor: 'pointer',
};

const removeButtonStyle: React.CSSProperties = {
  padding: '3px 8px',
  borderRadius: 6,
  border: '1px solid var(--status-critical)',
  background: 'var(--surface-2)',
  color: 'var(--status-critical)',
  fontSize: 11,
  cursor: 'pointer',
};
