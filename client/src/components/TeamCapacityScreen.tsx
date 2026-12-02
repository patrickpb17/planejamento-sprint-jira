import { useEffect, useState } from 'react';
import {
  getCapacityConfig,
  saveCapacityConfig,
  computeTeamCapacity as fetchTeamCapacity,
  saveCapacityOverride,
  savePlannedPoints,
  getCapacityHistory,
  getAllCapacityHistory,
  saveCapacityHistoryEntry,
  updateCapacityHistoryEntry,
  deleteCapacityHistoryEntry,
  ApiError,
} from '../api/client.js';
import { computeTeamCapacityTotals } from '../teamCapacity.js';
import { formatPf, formatDateBr } from '../format.js';
import type { CapacityConfig, CapacityHistoryEntry, CapacityMember, SprintOption, TeamCapacityResponse } from '../types.js';

type LoadState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'loaded' };

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/** A data de início padrão: a da primeira sprint selecionada, quando o Jira já tem uma data real
 * pra ela (sprints futuras sem data definida ainda vêm como "<null>") — senão, hoje. */
function defaultStartDate(sprints: SprintOption[]): string {
  const withDate = sprints.find((s) => ISO_DATE_PATTERN.test(s.startDate));
  return withDate?.startDate ?? todayIso();
}

/** A data fim padrão: a da sprint selecionada, quando o Jira já tem uma — senão, 4 semanas depois
 * do início. Só serve de ponto de partida; o campo é livre pra editar depois, já que a sprint nem
 * sempre dura um número exato de semanas. */
function defaultEndDate(sprints: SprintOption[], startDateIso: string): string {
  const withDate = sprints.find((s) => ISO_DATE_PATTERN.test(s.endDate));
  if (withDate) return withDate.endDate;

  const [year, month, day] = startDateIso.split('-').map(Number);
  const end = new Date(Date.UTC(year!, month! - 1, day! + 4 * 7 - 1));
  while (end.getUTCDay() === 0 || end.getUTCDay() === 6) {
    end.setUTCDate(end.getUTCDate() - 1);
  }
  return end.toISOString().slice(0, 10);
}

export default function TeamCapacityScreen({
  scopeId,
  sprints,
  onClose,
  onApplyPlannedPoints,
}: {
  scopeId: string;
  sprints: SprintOption[];
  onClose: () => void;
  onApplyPlannedPoints: (points: number) => void;
}) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [config, setConfig] = useState<CapacityConfig | null>(null);
  const [configText, setConfigText] = useState({
    hoursPerDay: '',
    hoursPerPointCoding: '',
    hoursPerPointTest: '',
    incidentsPercent: '',
    reworkPercent: '',
  });
  const [startDate, setStartDate] = useState(() => defaultStartDate(sprints));
  const [endDate, setEndDate] = useState(() => defaultEndDate(sprints, defaultStartDate(sprints)));
  const [capacity, setCapacity] = useState<TeamCapacityResponse | null>(null);
  const [computing, setComputing] = useState(false);
  const [computeError, setComputeError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  const [history, setHistory] = useState<CapacityHistoryEntry[]>([]);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);
  const [savedPlan, setSavedPlan] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    const fetchHistory = showAllHistory ? getAllCapacityHistory() : getCapacityHistory(scopeId);
    fetchHistory.then(setHistory).catch(() => {
      /* histórico é só consulta — uma falha aqui não impede o resto da tela de funcionar */
    });
  }, [scopeId, showAllHistory]);

  useEffect(() => {
    getCapacityConfig()
      .then((loaded) => {
        setConfig(loaded);
        setConfigText({
          hoursPerDay: formatPf(loaded.hoursPerDay),
          hoursPerPointCoding: formatPf(loaded.hoursPerPointCoding),
          hoursPerPointTest: formatPf(loaded.hoursPerPointTest),
          incidentsPercent: formatPf(loaded.incidentsPercent * 100),
          reworkPercent: formatPf(loaded.reworkPercent * 100),
        });
        setState({ status: 'loaded' });
      })
      .catch((err) => setState({ status: 'error', message: err instanceof ApiError ? err.message : 'Erro ao carregar a configuração.' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function parseLocaleNumber(text: string): number | null {
    const parsed = Number(text.trim().replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : null;
  }

  async function commitConfig(patch: Partial<CapacityConfig>) {
    if (!config) return;
    const next = { ...config, ...patch };
    setConfig(next);
    try {
      await saveCapacityConfig(patch);
    } catch {
      /* otimista: uma falha ao salvar não desfaz o valor local */
    }
  }

  function commitNumberField(field: keyof typeof configText, configField: keyof CapacityConfig, divideBy100 = false) {
    const parsed = parseLocaleNumber(configText[field]);
    if (parsed === null || parsed < 0) {
      if (config) setConfigText((t) => ({ ...t, [field]: formatPf(divideBy100 ? (config[configField] as number) * 100 : (config[configField] as number)) }));
      return;
    }
    commitConfig({ [configField]: divideBy100 ? parsed / 100 : parsed } as Partial<CapacityConfig>);
  }

  function addMember(role: 'codingMembers' | 'testingMembers', name: string) {
    if (!config) return;
    const trimmed = name.trim();
    if (!trimmed || config[role].includes(trimmed)) return;
    commitConfig({ [role]: [...config[role], trimmed] } as Partial<CapacityConfig>);
  }

  function removeMember(role: 'codingMembers' | 'testingMembers', name: string) {
    if (!config) return;
    commitConfig({ [role]: config[role].filter((m) => m !== name) } as Partial<CapacityConfig>);
  }

  async function handleCompute() {
    if (!startDate || !endDate || endDate < startDate) {
      setComputeError('Informe uma data de início e uma data fim (igual ou depois do início).');
      return;
    }
    setComputing(true);
    setComputeError(null);
    setApplied(false);
    try {
      const result = await fetchTeamCapacity(scopeId, startDate, endDate);
      setCapacity(result);
    } catch (err) {
      setComputeError(err instanceof ApiError ? err.message : 'Erro ao calcular a capacidade do time.');
    } finally {
      setComputing(false);
    }
  }

  function toggleDay(role: 'coding' | 'testing', memberIndex: number, dayIndex: number) {
    if (!capacity || !config) return;
    const roleData = capacity[role];
    const member = roleData.members[memberIndex]!;
    const date = capacity.workingDays[dayIndex]!;
    const nextAvailable = !member.days[dayIndex];

    const nextMembers: CapacityMember[] = roleData.members.map((m, i) =>
      i === memberIndex ? { ...m, days: m.days.map((d, di) => (di === dayIndex ? nextAvailable : d)) } : m,
    );
    const nextCoding = role === 'coding' ? nextMembers : capacity.coding.members;
    const nextTesting = role === 'testing' ? nextMembers : capacity.testing.members;
    const totals = computeTeamCapacityTotals(config, nextCoding, nextTesting);

    setCapacity({
      ...capacity,
      coding: { ...totals.coding, members: nextCoding },
      testing: { ...totals.testing, members: nextTesting },
      testHoursSurplus: totals.testHoursSurplus,
      testPointsConverted: totals.testPointsConverted,
      totalPoints: totals.totalPoints,
    });
    setApplied(false);
    saveCapacityOverride(scopeId, role, member.name, date, nextAvailable).catch(() => {
      /* otimista: uma falha ao salvar não desfaz a marcação local */
    });
  }

  async function handleApply() {
    if (!capacity) return;
    try {
      await savePlannedPoints(scopeId, capacity.totalPoints);
      onApplyPlannedPoints(capacity.totalPoints);
      setApplied(true);
    } catch {
      /* mantém a tela aberta pro usuário tentar de novo */
    }
  }

  /** Independente de "Aplicar aos Pontos Planejados" — só guarda um retrato deste cálculo no
   * histórico, sem mexer nos pontos planejados do backlog. */
  async function handleSavePlan() {
    if (!startDate || !endDate || endDate < startDate) {
      setSaveError('Informe uma data de início e uma data fim (igual ou depois do início) antes de salvar.');
      return;
    }
    setSavingPlan(true);
    setSaveError(null);
    setSavedPlan(false);
    try {
      const entry = await saveCapacityHistoryEntry(scopeId, startDate, endDate);
      setHistory((current) => [entry, ...current]);
      setSavedPlan(true);
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Erro ao salvar o planejamento.');
    } finally {
      setSavingPlan(false);
    }
  }

  async function handleEditHistoryEntry(id: string, patch: { startDate: string; endDate: string; totalPoints: number }) {
    const updated = await updateCapacityHistoryEntry(id, patch);
    setHistory((current) => current.map((entry) => (entry.id === id ? updated : entry)));
  }

  async function handleDeleteHistoryEntry(id: string) {
    await deleteCapacityHistoryEntry(id);
    setHistory((current) => current.filter((entry) => entry.id !== id));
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
        <h1 style={{ fontSize: 18, margin: 0 }}>👥 Capacidade do Time</h1>
        <button type="button" onClick={onClose} style={textButtonStyle}>
          Fechar
        </button>
      </div>

      {state.status === 'loading' && <p style={{ padding: 24 }}>Carregando...</p>}
      {state.status === 'error' && <p style={{ padding: 24, color: 'var(--status-critical)' }}>{state.message}</p>}

      {state.status === 'loaded' && config && (
        <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 1100 }}>
          <section style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
            <LabeledInput label="Horas por dia" value={configText.hoursPerDay} onChange={(v) => setConfigText((t) => ({ ...t, hoursPerDay: v }))} onCommit={() => commitNumberField('hoursPerDay', 'hoursPerDay')} />
            <LabeledInput label="H/PT Codificação" value={configText.hoursPerPointCoding} onChange={(v) => setConfigText((t) => ({ ...t, hoursPerPointCoding: v }))} onCommit={() => commitNumberField('hoursPerPointCoding', 'hoursPerPointCoding')} />
            <LabeledInput label="H/PT Teste" value={configText.hoursPerPointTest} onChange={(v) => setConfigText((t) => ({ ...t, hoursPerPointTest: v }))} onCommit={() => commitNumberField('hoursPerPointTest', 'hoursPerPointTest')} />
            <LabeledInput label="% Incidentes" value={configText.incidentsPercent} onChange={(v) => setConfigText((t) => ({ ...t, incidentsPercent: v }))} onCommit={() => commitNumberField('incidentsPercent', 'incidentsPercent', true)} />
            <LabeledInput label="% Retrabalho" value={configText.reworkPercent} onChange={(v) => setConfigText((t) => ({ ...t, reworkPercent: v }))} onCommit={() => commitNumberField('reworkPercent', 'reworkPercent', true)} />
          </section>

          <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0, maxWidth: 560 }}>
            As férias/ausências já vêm marcadas automaticamente a partir do calendário do time — ajuste manualmente na grade abaixo só quando precisar.
          </p>

          <section style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
            <MemberListEditor title="Time de Codificação" members={config.codingMembers} onAdd={(name) => addMember('codingMembers', name)} onRemove={(name) => removeMember('codingMembers', name)} />
            <MemberListEditor title="Time de Teste" members={config.testingMembers} onAdd={(name) => addMember('testingMembers', name)} onRemove={(name) => removeMember('testingMembers', name)} />
          </section>

          <section style={{ display: 'flex', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: 'var(--text-secondary)' }}>
              Data de início
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} style={inputStyle} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: 'var(--text-secondary)' }}>
              Data fim
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} style={inputStyle} />
            </label>
            <button type="button" onClick={handleCompute} disabled={computing} style={primaryButtonStyle(!computing)}>
              {computing ? 'Calculando...' : 'Calcular capacidade'}
            </button>
          </section>
          {computeError && <p style={{ color: 'var(--status-critical)', fontSize: 13, margin: 0 }}>{computeError}</p>}

          {capacity && (
            <>
              <CapacityBreakdownTable capacity={capacity} />

              <section style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center' }}>
                <LabeledValue label="Horas de sobra dos testes" hint="(At - Ac) × H/PT de teste" value={formatPf(capacity.testHoursSurplus)} />
                <LabeledValue
                  label="(B) Horas convertidas em pontos de codificação"
                  hint="folga/falta de teste ÷ H/PT Codificação"
                  value={formatPf(capacity.testPointsConverted)}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '10px 16px', borderRadius: 10, background: 'var(--surface-2)', minWidth: 220 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }} title="(A) Pontos - %Incidentes (Codificação) + (B)">
                    ✅ Total de pontos (A + B)
                  </span>
                  <span className="tabular-nums" style={{ fontSize: 22, fontWeight: 700 }}>
                    {formatPf(capacity.totalPoints)}
                  </span>
                  <button type="button" onClick={handleApply} style={primaryButtonStyle(true)}>
                    {applied ? 'Aplicado ✓' : 'Aplicar aos Pontos Planejados'}
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <button type="button" onClick={handleSavePlan} disabled={savingPlan} style={{ ...textButtonStyle, opacity: savingPlan ? 0.6 : 1 }}>
                    {savingPlan ? 'Salvando...' : savedPlan ? 'Planejamento salvo ✓' : '💾 Salvar planejamento'}
                  </button>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', maxWidth: 220 }}>
                    Guarda este cálculo no histórico, sem aplicar os pontos no backlog.
                  </span>
                </div>
              </section>
              {saveError && <p style={{ color: 'var(--status-critical)', fontSize: 13, margin: 0 }}>{saveError}</p>}

              <RoleGrid title="⌨️ Codificação" role="coding" workingDays={capacity.workingDays} members={capacity.coding.members} onToggleDay={toggleDay} />
              <RoleGrid title="🔎 Teste" role="testing" workingDays={capacity.workingDays} members={capacity.testing.members} onToggleDay={toggleDay} />
            </>
          )}

          <CapacityHistorySection
            history={history}
            showAll={showAllHistory}
            onToggleShowAll={setShowAllHistory}
            onEdit={handleEditHistoryEntry}
            onDelete={handleDeleteHistoryEntry}
          />
        </div>
      )}
    </div>
  );
}

/** Lista os planejamentos de capacidade já salvos (via "Salvar planejamento"), mais recente
 * primeiro — pra consultar o que foi calculado pra essa sprint/conjunto (ou todas, se marcado) em
 * cálculos anteriores. */
function CapacityHistorySection({
  history,
  showAll,
  onToggleShowAll,
  onEdit,
  onDelete,
}: {
  history: CapacityHistoryEntry[];
  showAll: boolean;
  onToggleShowAll: (value: boolean) => void;
  onEdit: (id: string, patch: { startDate: string; endDate: string; totalPoints: number }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState({ startDate: '', endDate: '', totalPoints: '' });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);

  function startEdit(entry: CapacityHistoryEntry) {
    setEditingId(entry.id);
    setDraft({ startDate: entry.startDate, endDate: entry.endDate, totalPoints: formatPf(entry.totalPoints) });
    setRowError(null);
  }

  async function commitEdit(id: string) {
    const totalPoints = Number(draft.totalPoints.trim().replace(',', '.'));
    if (!draft.startDate || !draft.endDate || draft.endDate < draft.startDate) {
      setRowError('Data fim deve ser igual ou depois da data início.');
      return;
    }
    if (!Number.isFinite(totalPoints) || totalPoints < 0) {
      setRowError('Total deve ser um número maior ou igual a zero.');
      return;
    }
    setBusyId(id);
    setRowError(null);
    try {
      await onEdit(id, { startDate: draft.startDate, endDate: draft.endDate, totalPoints });
      setEditingId(null);
    } catch (err) {
      setRowError(err instanceof ApiError ? err.message : 'Erro ao salvar a edição.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm('Excluir este planejamento do histórico? Não dá pra desfazer.')) return;
    setBusyId(id);
    try {
      await onDelete(id);
    } catch {
      /* se falhar, a linha simplesmente continua na lista — dá pra tentar excluir de novo */
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <h2 style={{ fontSize: 14, margin: 0 }}>🕓 Histórico de planejamentos</h2>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-secondary)' }}>
          <input type="checkbox" checked={showAll} onChange={(e) => onToggleShowAll(e.target.checked)} />
          Ver de todas as sprints
        </label>
      </div>
      {rowError && <p style={{ color: 'var(--status-critical)', fontSize: 13, margin: 0 }}>{rowError}</p>}
      {history.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>Nenhum planejamento salvo ainda.</p>
      ) : (
        <div style={{ overflow: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr>
                <th style={dayHeaderCellStyle}>Salvo em</th>
                {showAll && <th style={dayHeaderCellStyle}>Sprint(s)</th>}
                <th style={dayHeaderCellStyle}>Período</th>
                <th style={dayHeaderCellStyle}>Codificação</th>
                <th style={dayHeaderCellStyle}>Teste</th>
                <th style={dayHeaderCellStyle}>Total (A+B)</th>
                <th style={dayHeaderCellStyle} />
              </tr>
            </thead>
            <tbody>
              {history.map((entry) => {
                const isEditing = editingId === entry.id;
                const isBusy = busyId === entry.id;
                return (
                  <tr key={entry.id}>
                    <td style={dayCellStyle}>{new Date(entry.savedAt).toLocaleString('pt-BR')}</td>
                    {showAll && (
                      <td style={{ ...dayCellStyle, textAlign: 'left' }} title="Identificador interno da sprint (ou conjunto de sprints)">
                        {entry.scopeId}
                      </td>
                    )}
                    {isEditing ? (
                      <>
                        <td style={dayCellStyle}>
                          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                            <input
                              type="date"
                              value={draft.startDate}
                              onChange={(e) => setDraft((d) => ({ ...d, startDate: e.target.value }))}
                              style={{ ...inputStyle, padding: '3px 4px', fontSize: 11.5 }}
                            />
                            <input
                              type="date"
                              value={draft.endDate}
                              onChange={(e) => setDraft((d) => ({ ...d, endDate: e.target.value }))}
                              style={{ ...inputStyle, padding: '3px 4px', fontSize: 11.5 }}
                            />
                          </div>
                        </td>
                        <td style={{ ...dayCellStyle, textAlign: 'left' }}>{entry.coding.members.map((m) => m.name).join(', ') || '—'}</td>
                        <td style={{ ...dayCellStyle, textAlign: 'left' }}>{entry.testing.members.map((m) => m.name).join(', ') || '—'}</td>
                        <td style={dayCellStyle}>
                          <input
                            className="tabular-nums"
                            type="text"
                            inputMode="decimal"
                            value={draft.totalPoints}
                            onChange={(e) => setDraft((d) => ({ ...d, totalPoints: e.target.value }))}
                            style={{ ...inputStyle, padding: '3px 4px', width: 60, fontSize: 11.5 }}
                          />
                        </td>
                        <td style={dayCellStyle}>
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button type="button" disabled={isBusy} onClick={() => commitEdit(entry.id)} style={primaryButtonStyle(!isBusy)}>
                              Salvar
                            </button>
                            <button type="button" onClick={() => setEditingId(null)} style={textButtonStyle}>
                              Cancelar
                            </button>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td style={dayCellStyle}>
                          {formatDateBr(entry.startDate) ?? entry.startDate} – {formatDateBr(entry.endDate) ?? entry.endDate}
                        </td>
                        <td style={{ ...dayCellStyle, textAlign: 'left' }}>{entry.coding.members.map((m) => m.name).join(', ') || '—'}</td>
                        <td style={{ ...dayCellStyle, textAlign: 'left' }}>{entry.testing.members.map((m) => m.name).join(', ') || '—'}</td>
                        <td style={dayCellStyle} className="tabular-nums">
                          {formatPf(entry.totalPoints)}
                        </td>
                        <td style={dayCellStyle}>
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button type="button" disabled={isBusy} onClick={() => startEdit(entry)} title="Editar" style={textButtonStyle}>
                              ✏️
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(entry.id)}
                              title="Excluir"
                              style={textButtonStyle}
                            >
                              🗑️
                            </button>
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Reproduz, linha a linha, as mesmas colunas da planilha "Cálculo de tempo nas Sprints" (Horas →
 * cerimônias → Horas disponíveis → Pontos → (A) Pontos-%Incidentes) pra cada papel — pra dar pra
 * conferir cada etapa do cálculo, não só o resultado final. */
function CapacityBreakdownTable({ capacity }: { capacity: TeamCapacityResponse }) {
  const columns: { label: string; hint?: string; get: (role: TeamCapacityResponse['coding']) => string }[] = [
    {
      label: 'Dias (soma do time)',
      hint: 'Soma dos dias disponíveis de todas as pessoas do papel — não é o total de dias da sprint.',
      get: (r) => String(r.daysAllocated),
    },
    { label: 'Horas', get: (r) => formatPf(r.hours) },
    { label: 'Tempo Sprint Planning', get: (r) => formatPf(r.planningHours) },
    { label: 'Tempo Sprint Review', get: (r) => formatPf(r.reviewHours) },
    { label: 'Duração Retrospective', get: (r) => formatPf(r.retroHours) },
    { label: 'Horas disponíveis', get: (r) => formatPf(r.availableHours) },
    { label: 'Pontos', get: (r) => formatPf(r.points) },
    { label: '(A) Pontos - %Incidentes', get: (r) => formatPf(r.adjustedPoints) },
  ];

  return (
    <section style={{ overflow: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', fontSize: 12.5 }}>
        <thead>
          <tr>
            <th style={dayHeaderCellStyle} />
            {columns.map((col) => (
              <th key={col.label} style={dayHeaderCellStyle} title={col.hint}>
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[
            { title: '⌨️ Codificação', role: capacity.coding },
            { title: '🔎 Teste', role: capacity.testing },
          ].map(({ title, role }) => (
            <tr key={title}>
              <td style={{ ...dayCellStyle, fontWeight: 600, textAlign: 'left', paddingRight: 10 }}>{title}</td>
              {columns.map((col) => (
                <td key={col.label} style={dayCellStyle} className="tabular-nums">
                  {col.get(role)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function LabeledValue({ label, hint, value }: { label: string; hint?: string; value: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }} title={hint}>
      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{label}</span>
      <span className="tabular-nums" style={{ fontSize: 16, fontWeight: 700 }}>
        {value}
      </span>
    </div>
  );
}

function RoleGrid({
  title,
  role,
  workingDays,
  members,
  onToggleDay,
}: {
  title: string;
  role: 'coding' | 'testing';
  workingDays: string[];
  members: CapacityMember[];
  onToggleDay: (role: 'coding' | 'testing', memberIndex: number, dayIndex: number) => void;
}) {
  if (members.length === 0) {
    return (
      <section>
        <h2 style={{ fontSize: 14 }}>{title}</h2>
        <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Nenhuma pessoa cadastrada nesse time ainda.</p>
      </section>
    );
  }

  return (
    <section style={{ overflow: 'auto' }}>
      <h2 style={{ fontSize: 14, marginBottom: 8 }}>{title}</h2>
      <table style={{ borderCollapse: 'collapse', fontSize: 11.5 }}>
        <thead>
          <tr>
            <th style={dayHeaderCellStyle}>Pessoa</th>
            {workingDays.map((date) => (
              <th key={date} style={dayHeaderCellStyle} title={formatDateBr(date) ?? date}>
                {date.slice(8, 10)}/{date.slice(5, 7)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {members.map((member, memberIndex) => (
            <tr key={member.name}>
              <td style={{ ...dayCellStyle, fontWeight: 600, textAlign: 'left', paddingRight: 10 }}>{member.name}</td>
              {member.days.map((available, dayIndex) => (
                <td key={dayIndex} style={dayCellStyle}>
                  <button
                    type="button"
                    onClick={() => onToggleDay(role, memberIndex, dayIndex)}
                    title={available ? 'Disponível — clique pra marcar ausência' : 'Ausente — clique pra marcar disponível'}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 4,
                      border: '1px solid var(--baseline)',
                      background: available ? 'var(--status-good)' : 'var(--surface-2)',
                      cursor: 'pointer',
                    }}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function MemberListEditor({
  title,
  members,
  onAdd,
  onRemove,
}: {
  title: string;
  members: string[];
  onAdd: (name: string) => void;
  onRemove: (name: string) => void;
}) {
  const [draft, setDraft] = useState('');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 260 }}>
      <h2 style={{ fontSize: 14, margin: 0 }}>{title}</h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {members.map((name) => (
          <span
            key={name}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              padding: '3px 8px',
              borderRadius: 999,
              background: 'var(--surface-2)',
              color: 'var(--text-secondary)',
            }}
          >
            {name}
            <button
              type="button"
              onClick={() => onRemove(name)}
              title="Remover"
              style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: 13, padding: 0 }}
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onAdd(draft);
          setDraft('');
        }}
        style={{ display: 'flex', gap: 8 }}
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Nome da pessoa"
          style={{ ...inputStyle, flex: 1 }}
        />
        <button type="submit" style={textButtonStyle}>
          Adicionar
        </button>
      </form>
    </div>
  );
}

function LabeledInput({
  label,
  value,
  onChange,
  onCommit,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onCommit: () => void;
}) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: 'var(--text-secondary)' }}>
      {label}
      <input
        className="tabular-nums"
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onCommit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
        style={{ ...inputStyle, width: 90 }}
      />
    </label>
  );
}

const inputStyle: React.CSSProperties = {
  padding: '7px 10px',
  borderRadius: 8,
  border: '1px solid var(--baseline)',
  background: 'var(--surface-1)',
  color: 'var(--text-primary)',
  fontSize: 14,
};

const dayHeaderCellStyle: React.CSSProperties = {
  padding: '4px 6px',
  color: 'var(--text-muted)',
  fontWeight: 600,
  textAlign: 'center',
};

const dayCellStyle: React.CSSProperties = {
  padding: '3px 4px',
  textAlign: 'center',
};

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

function primaryButtonStyle(enabled: boolean): React.CSSProperties {
  return {
    padding: '8px 14px',
    borderRadius: 8,
    border: 'none',
    background: 'var(--series-impl)',
    color: '#fff',
    fontSize: 13,
    fontWeight: 700,
    cursor: enabled ? 'pointer' : 'default',
    opacity: enabled ? 1 : 0.6,
  };
}
