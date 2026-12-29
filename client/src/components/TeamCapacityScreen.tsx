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
  deleteCapacityHistoryEntry,
  ApiError,
} from '../api/client.js';
import { computeTeamCapacityTotals } from '../teamCapacity.js';
import { formatPf, formatDateBr } from '../format.js';
import type {
  AbsenceAmbiguityWarning,
  CapacityConfig,
  CapacityHistoryEntry,
  CapacityMember,
  PlanningRecord,
  SprintOption,
  TeamCapacityResponse,
} from '../types.js';
import CapacityHistoryEditScreen from './CapacityHistoryEditScreen.js';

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
  plan,
  onClose,
  onApplyPlannedPoints,
}: {
  /** `null` quando aberto direto da tela de entrada, sem um planejamento escolhido — aí a tela vira
   * só consulta ao histórico (de todas as sprints), sem a parte de calcular/aplicar uma capacidade
   * nova, que não faz sentido sem uma sprint de verdade pra aplicar. */
  scopeId: string | null;
  sprints: SprintOption[];
  /** Cadastro de planejamento de onde este cálculo foi aberto (null se veio sem um) — só pra
   * mostrar no topo da tela e gravar junto de "Salvar planejamento", pra depois saber de qual
   * planejamento+sprint(s) veio cada entrada do histórico. */
  plan?: PlanningRecord | null;
  onClose: () => void;
  onApplyPlannedPoints?: (points: number) => void;
}) {
  const hasScope = scopeId !== null;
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
  const [applyError, setApplyError] = useState<string | null>(null);
  const [history, setHistory] = useState<CapacityHistoryEntry[]>([]);
  // Sem uma sprint aberta não tem "desta sprint" pra comparar com — começa (e fica) em "todas".
  const [showAllHistory, setShowAllHistory] = useState(!hasScope);
  const [editingHistoryEntry, setEditingHistoryEntry] = useState<CapacityHistoryEntry | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);
  const [savedPlan, setSavedPlan] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    const fetchHistory = scopeId && !showAllHistory ? getCapacityHistory(scopeId) : getAllCapacityHistory();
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
    if (!scopeId) return;
    if (!startDate || !endDate || endDate < startDate) {
      setComputeError('Informe uma data de início e uma data fim (igual ou depois do início).');
      return;
    }
    setComputing(true);
    setComputeError(null);
    setApplied(false);
    setApplyError(null);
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
    if (!capacity || !config || !scopeId) return;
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
    if (!capacity || !scopeId) return;
    setApplyError(null);
    try {
      await savePlannedPoints(scopeId, capacity.totalPoints);
      onApplyPlannedPoints?.(capacity.totalPoints);
      setApplied(true);
    } catch (err) {
      // Mantém a tela aberta pro usuário tentar de novo — mas precisa avisar que falhou, senão a
      // pessoa acha que aplicou e só descobre depois que "Pontos planejados" continua sem valor.
      setApplyError(err instanceof ApiError ? err.message : 'Erro ao aplicar os pontos planejados — tente novamente.');
    }
  }

  /** Independente de "Aplicar aos Pontos Planejados" — só guarda um retrato deste cálculo no
   * histórico, sem mexer nos pontos planejados do backlog. */
  async function handleSavePlan() {
    if (!scopeId) return;
    if (!startDate || !endDate || endDate < startDate) {
      setSaveError('Informe uma data de início e uma data fim (igual ou depois do início) antes de salvar.');
      return;
    }
    setSavingPlan(true);
    setSaveError(null);
    setSavedPlan(false);
    try {
      const entry = await saveCapacityHistoryEntry(scopeId, startDate, endDate, {
        sprintNames: sprints.map((s) => s.name).join(' + '),
        planId: plan?.id,
        planName: plan?.name,
      });
      setHistory((current) => [entry, ...current]);
      setSavedPlan(true);
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Erro ao salvar o planejamento.');
    } finally {
      setSavingPlan(false);
    }
  }

  function handleHistoryEntrySaved(updated: CapacityHistoryEntry) {
    setHistory((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)));
    setEditingHistoryEntry(null);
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
          <h1 style={{ fontSize: 18, margin: 0 }}>👥 Capacidade do Time</h1>
          {hasScope && (
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {plan ? `${plan.name} · ` : ''}
              {sprints.map((s) => s.name).join(' + ')}
            </span>
          )}
        </div>
        <button type="button" onClick={onClose} style={textButtonStyle}>
          Fechar
        </button>
      </div>

      {state.status === 'loading' && <p style={{ padding: 24 }}>Carregando...</p>}
      {state.status === 'error' && <p style={{ padding: 24, color: 'var(--status-critical)' }}>{state.message}</p>}

      {state.status === 'loaded' && config && (
        <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 1100 }}>
          {!hasScope && (
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
              Aberto direto da tela de entrada — só pra consultar o que já foi salvo. Pra calcular uma capacidade nova (ou aplicá-la
              aos pontos planejados), abra um planejamento primeiro.
            </p>
          )}

          {hasScope && (
            <>
              <section style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                <LabeledInput label="Horas por dia" value={configText.hoursPerDay} onChange={(v) => setConfigText((t) => ({ ...t, hoursPerDay: v }))} onCommit={() => commitNumberField('hoursPerDay', 'hoursPerDay')} />
                <LabeledInput label="H/PT Codificação" value={configText.hoursPerPointCoding} onChange={(v) => setConfigText((t) => ({ ...t, hoursPerPointCoding: v }))} onCommit={() => commitNumberField('hoursPerPointCoding', 'hoursPerPointCoding')} />
                <LabeledInput label="H/PT Teste" value={configText.hoursPerPointTest} onChange={(v) => setConfigText((t) => ({ ...t, hoursPerPointTest: v }))} onCommit={() => commitNumberField('hoursPerPointTest', 'hoursPerPointTest')} />
                <LabeledInput label="% Retrabalho" value={configText.incidentsPercent} onChange={(v) => setConfigText((t) => ({ ...t, incidentsPercent: v }))} onCommit={() => commitNumberField('incidentsPercent', 'incidentsPercent', true)} />
                <LabeledInput
                  label="% Testes"
                  hint="Desconta este % dos últimos dias úteis da sprint da disponibilidade do Time de Codificação, como se reservasse o fim da sprint pra fase de testes — os dias ficam desmarcados na grade abaixo, mas ainda dá pra ajustar manualmente."
                  value={configText.reworkPercent}
                  onChange={(v) => setConfigText((t) => ({ ...t, reworkPercent: v }))}
                  onCommit={() => commitNumberField('reworkPercent', 'reworkPercent', true)}
                />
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
                  <input type="date" className="field-input" value={startDate} onChange={(e) => setStartDate(e.target.value)} style={inputStyle} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: 'var(--text-secondary)' }}>
                  Data fim
                  <input type="date" className="field-input" value={endDate} onChange={(e) => setEndDate(e.target.value)} style={inputStyle} />
                </label>
                <button type="button" onClick={handleCompute} disabled={computing} style={primaryButtonStyle(!computing)}>
                  {computing ? 'Calculando...' : 'Calcular capacidade'}
                </button>
              </section>
              {computeError && <p style={{ color: 'var(--status-critical)', fontSize: 13, margin: 0 }}>{computeError}</p>}

              {capacity && (
                <>
                  {capacity.absenceWarnings.length > 0 && <AbsenceWarningBanner warnings={capacity.absenceWarnings} />}

                  <CapacityBreakdownTable capacity={capacity} />

                  <section style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center' }}>
                    <LabeledValue
                      label="Horas de sobra dos testes"
                      hint="(At - Ac) × H/PT de teste — só informativo, não entra no total"
                      value={formatPf(capacity.testHoursSurplus)}
                    />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '10px 16px', borderRadius: 10, background: 'var(--surface-2)', minWidth: 220 }}>
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }} title="(A) Pontos - %Retrabalho, já com os dias finais da sprint descontados do Time de Codificação pelo %Testes">
                        ✅ Total de pontos (A)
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
                  {applyError && <p style={{ color: 'var(--status-critical)', fontSize: 13, margin: 0 }}>{applyError}</p>}
                  {saveError && <p style={{ color: 'var(--status-critical)', fontSize: 13, margin: 0 }}>{saveError}</p>}

                  <RoleGrid title="⌨️ Codificação" role="coding" workingDays={capacity.workingDays} members={capacity.coding.members} onToggleDay={toggleDay} />
                  <RoleGrid title="🔎 Teste" role="testing" workingDays={capacity.workingDays} members={capacity.testing.members} onToggleDay={toggleDay} />
                </>
              )}
            </>
          )}

          <CapacityHistorySection
            history={history}
            showAll={showAllHistory}
            onToggleShowAll={hasScope ? setShowAllHistory : undefined}
            onOpenEdit={setEditingHistoryEntry}
            onDelete={handleDeleteHistoryEntry}
          />
        </div>
      )}

      {editingHistoryEntry && (
        <CapacityHistoryEditScreen
          entry={editingHistoryEntry}
          onSaved={handleHistoryEntrySaved}
          onClose={() => setEditingHistoryEntry(null)}
          onApplyPlannedPoints={hasScope && editingHistoryEntry.scopeId === scopeId ? onApplyPlannedPoints : undefined}
        />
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
  onOpenEdit,
  onDelete,
}: {
  history: CapacityHistoryEntry[];
  showAll: boolean;
  /** Ausente quando não há uma sprint aberta pra comparar com "todas" — aí a tela já está travada
   * em "todas" e não faz sentido mostrar a opção de alternar. */
  onToggleShowAll: ((value: boolean) => void) | undefined;
  onOpenEdit: (entry: CapacityHistoryEntry) => void;
  onDelete: (id: string) => Promise<void>;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);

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
        {onToggleShowAll && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-secondary)' }}>
            <input type="checkbox" checked={showAll} onChange={(e) => onToggleShowAll(e.target.checked)} />
            Ver de todas as sprints
          </label>
        )}
      </div>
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
                <th style={dayHeaderCellStyle}>Total</th>
                <th style={dayHeaderCellStyle} />
              </tr>
            </thead>
            <tbody>
              {history.map((entry) => {
                const isBusy = busyId === entry.id;
                return (
                  <tr key={entry.id}>
                    <td style={dayCellStyle}>{new Date(entry.savedAt).toLocaleString('pt-BR')}</td>
                    {showAll && (
                      <td
                        style={{ ...dayCellStyle, textAlign: 'left' }}
                        title={entry.planName ? `Planejamento: ${entry.planName}` : undefined}
                      >
                        {entry.sprintNames ?? entry.scopeId}
                      </td>
                    )}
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
                        <button type="button" disabled={isBusy} onClick={() => onOpenEdit(entry)} title="Editar" style={textButtonStyle}>
                          ✏️
                        </button>
                        <button type="button" disabled={isBusy} onClick={() => handleDelete(entry.id)} title="Excluir" style={textButtonStyle}>
                          🗑️
                        </button>
                      </div>
                    </td>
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
 * cerimônias → Horas disponíveis → Pontos → (A) Pontos-%Retrabalho) pra cada papel — pra dar pra
 * conferir cada etapa do cálculo, não só o resultado final. */
export function CapacityBreakdownTable({ capacity }: { capacity: TeamCapacityResponse }) {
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
    { label: '(A) Pontos - %Retrabalho', get: (r) => formatPf(r.adjustedPoints) },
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

export function LabeledValue({ label, hint, value }: { label: string; hint?: string; value: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }} title={hint}>
      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{label}</span>
      <span className="tabular-nums" style={{ fontSize: 16, fontWeight: 700 }}>
        {value}
      </span>
    </div>
  );
}

/** Avisa quando um nome cadastrado (normalmente só o primeiro nome) bateu com mais de uma pessoa
 * diferente no calendário de ausências sincronizado — a marcação automática de férias/folga pode
 * estar pegando a ausência de outra pessoa de mesmo nome. Renomear pra algo mais completo (ex.:
 * "Paulo Henrique" em vez de só "Paulo") resolve, já que a regra exige todas as palavras do nome. */
export function AbsenceWarningBanner({ warnings }: { warnings: AbsenceAmbiguityWarning[] }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: '10px 16px',
        borderRadius: 10,
        border: '1px solid var(--status-warning)',
        background: 'var(--surface-2)',
      }}
    >
      {warnings.map((warning) => (
        <span key={warning.member} style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
          ⚠️ <strong>{warning.member}</strong> bate com mais de uma pessoa no calendário de ausências sincronizado —{' '}
          {warning.matchedNames.join(', ')}. A marcação automática de férias/folga pode estar errada; cadastre um nome mais
          completo pra diferenciar.
        </span>
      ))}
    </div>
  );
}

export function RoleGrid({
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

export function MemberListEditor({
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
          className="field-input"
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

export function LabeledInput({
  label,
  hint,
  value,
  onChange,
  onCommit,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  onCommit: () => void;
}) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: 'var(--text-secondary)' }} title={hint}>
      {label}
      <input
        className="tabular-nums field-input"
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

export const inputStyle: React.CSSProperties = {
  padding: '7px 10px',
  borderRadius: 8,
  border: '1px solid var(--baseline)',
  background: 'var(--surface-1)',
  color: 'var(--text-primary)',
  fontSize: 14,
};

export const dayHeaderCellStyle: React.CSSProperties = {
  padding: '4px 6px',
  color: 'var(--text-muted)',
  fontWeight: 600,
  textAlign: 'center',
};

export const dayCellStyle: React.CSSProperties = {
  padding: '3px 4px',
  textAlign: 'center',
};

export const textButtonStyle: React.CSSProperties = {
  padding: '7px 12px',
  borderRadius: 8,
  border: '1px solid var(--baseline)',
  background: 'var(--surface-1)',
  color: 'var(--text-primary)',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
};

export function primaryButtonStyle(enabled: boolean): React.CSSProperties {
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
