import { useState } from 'react';
import { previewTeamCapacity, updateCapacityHistoryEntry, saveCapacityHistoryEntry, savePlannedPoints, ApiError } from '../api/client.js';
import { computeTeamCapacityTotals } from '../teamCapacity.js';
import { formatPf } from '../format.js';
import type { CapacityConfig, CapacityHistoryEntry, CapacityMember, TeamCapacityResponse } from '../types.js';
import {
  CapacityBreakdownTable,
  LabeledValue,
  RoleGrid,
  MemberListEditor,
  LabeledInput,
  inputStyle,
  textButtonStyle,
  primaryButtonStyle,
} from './TeamCapacityScreen.js';

/**
 * Edita um planejamento já salvo no histórico com as mesmas opções de quando se cadastra uma
 * capacidade (config, times, período) — não só período/total, que era tudo que dava pra corrigir
 * antes. Recalcula do zero ao clicar "Recalcular" (a grade de dias de quando foi salvo se perde;
 * ajuste manualmente de novo se precisar) e só grava no histórico ao clicar "Salvar".
 */
export default function CapacityHistoryEditScreen({
  entry,
  onSaved,
  onSavedAsNew,
  onClose,
  onApplyPlannedPoints,
}: {
  entry: CapacityHistoryEntry;
  onSaved: (updated: CapacityHistoryEntry) => void;
  /** Chamado ao gravar o recálculo como um planejamento novo no histórico (em vez de substituir
   * `entry`) — permite editar e regerar sem perder o retrato original. */
  onSavedAsNew: (created: CapacityHistoryEntry) => void;
  onClose: () => void;
  /** Presente só quando esta entrada é do mesmo escopo do planejamento aberto agora — aplica o
   * total (atual ou recalculado) direto em "Pontos planejados" do backlog, sem precisar repetir o
   * cálculo na tela principal de Capacidade do Time. */
  onApplyPlannedPoints?: (points: number) => void;
}) {
  const [config, setConfig] = useState<CapacityConfig>(entry.config);
  const [configText, setConfigText] = useState({
    hoursPerDay: formatPf(entry.config.hoursPerDay),
    hoursPerPointCoding: formatPf(entry.config.hoursPerPointCoding),
    hoursPerPointTest: formatPf(entry.config.hoursPerPointTest),
    incidentsPercent: formatPf(entry.config.incidentsPercent * 100),
    reworkPercent: formatPf(entry.config.reworkPercent * 100),
  });
  const [startDate, setStartDate] = useState(entry.startDate);
  const [endDate, setEndDate] = useState(entry.endDate);
  // O retrato salvo não guarda a data de cada dia da grade (só true/false por pessoa), então não dá
  // pra mostrar a grade de volta sem recalcular primeiro — só os totais já salvos.
  const [capacity, setCapacity] = useState<TeamCapacityResponse>({
    workingDays: [],
    config: entry.config,
    coding: entry.coding,
    testing: entry.testing,
    testHoursSurplus: entry.testHoursSurplus,
    testPointsConverted: entry.testPointsConverted,
    totalPoints: entry.totalPoints,
  });
  const [hasRecomputed, setHasRecomputed] = useState(false);
  const [recomputing, setRecomputing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingNew, setSavingNew] = useState(false);
  const [savedNew, setSavedNew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  function parseLocaleNumber(text: string): number | null {
    const parsed = Number(text.trim().replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : null;
  }

  function commitNumberField(field: keyof typeof configText, configField: keyof CapacityConfig, divideBy100 = false) {
    const parsed = parseLocaleNumber(configText[field]);
    if (parsed === null || parsed < 0) {
      setConfigText((t) => ({ ...t, [field]: formatPf(divideBy100 ? (config[configField] as number) * 100 : (config[configField] as number)) }));
      return;
    }
    setConfig((c) => ({ ...c, [configField]: divideBy100 ? parsed / 100 : parsed }));
    setHasRecomputed(false);
    setSavedNew(false);
  }

  function addMember(role: 'codingMembers' | 'testingMembers', name: string) {
    const trimmed = name.trim();
    if (!trimmed || config[role].includes(trimmed)) return;
    setConfig((c) => ({ ...c, [role]: [...c[role], trimmed] }));
    setHasRecomputed(false);
    setSavedNew(false);
  }

  function removeMember(role: 'codingMembers' | 'testingMembers', name: string) {
    setConfig((c) => ({ ...c, [role]: c[role].filter((m) => m !== name) }));
    setHasRecomputed(false);
    setSavedNew(false);
  }

  async function handleRecompute() {
    if (!startDate || !endDate || endDate < startDate) {
      setError('Informe uma data de início e uma data fim (igual ou depois do início).');
      return;
    }
    setRecomputing(true);
    setError(null);
    setSavedNew(false);
    try {
      const result = await previewTeamCapacity(config, startDate, endDate);
      setCapacity(result);
      setHasRecomputed(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao recalcular a capacidade.');
    } finally {
      setRecomputing(false);
    }
  }

  function toggleDay(role: 'coding' | 'testing', memberIndex: number, dayIndex: number) {
    const roleData = capacity[role];
    const member = roleData.members[memberIndex]!;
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
  }

  async function handleSave() {
    if (!startDate || !endDate || endDate < startDate) {
      setError('Informe uma data de início e uma data fim (igual ou depois do início).');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await updateCapacityHistoryEntry(entry.id, {
        startDate,
        endDate,
        config,
        coding: capacity.coding,
        testing: capacity.testing,
        testHoursSurplus: capacity.testHoursSurplus,
        testPointsConverted: capacity.testPointsConverted,
        totalPoints: capacity.totalPoints,
      });
      onSaved(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao salvar as alterações.');
    } finally {
      setSaving(false);
    }
  }

  /** Aplica o total mostrado agora (o já salvo, ou o recalculado) em "Pontos planejados" do
   * backlog — independente de "Salvar alterações"/"Salvar planejamento", que só gravam no
   * histórico e nunca tocam nos pontos planejados. */
  async function handleApplyPlannedPoints() {
    if (!onApplyPlannedPoints) return;
    setApplying(true);
    setApplyError(null);
    try {
      await savePlannedPoints(entry.scopeId, capacity.totalPoints);
      onApplyPlannedPoints(capacity.totalPoints);
    } catch (err) {
      setApplyError(err instanceof ApiError ? err.message : 'Erro ao aplicar os pontos planejados — tente novamente.');
    } finally {
      setApplying(false);
    }
  }

  /** Independente de "Salvar alterações" — grava o recálculo como um planejamento novo no
   * histórico, mantendo `entry` intacto, pra dar pra editar e regerar sem perder o retrato original. */
  async function handleSaveAsNew() {
    if (!startDate || !endDate || endDate < startDate) {
      setError('Informe uma data de início e uma data fim (igual ou depois do início).');
      return;
    }
    setSavingNew(true);
    setError(null);
    setSavedNew(false);
    try {
      const created = await saveCapacityHistoryEntry(entry.scopeId, startDate, endDate, {
        sprintNames: entry.sprintNames,
        planId: entry.planId,
        planName: entry.planName,
        config,
        coding: capacity.coding,
        testing: capacity.testing,
        testHoursSurplus: capacity.testHoursSurplus,
        testPointsConverted: capacity.testPointsConverted,
        totalPoints: capacity.totalPoints,
      });
      onSavedAsNew(created);
      setSavedNew(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao salvar o planejamento.');
    } finally {
      setSavingNew(false);
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1100,
        background: 'var(--page-plane)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'auto',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 24px', borderBottom: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
          <h1 style={{ fontSize: 18, margin: 0 }}>✏️ Editar planejamento salvo</h1>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {entry.planName ? `${entry.planName} · ` : ''}
            {entry.sprintNames ?? entry.scopeId}
          </span>
        </div>
        <button type="button" onClick={onClose} style={textButtonStyle}>
          Fechar
        </button>
      </div>

      <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 1100 }}>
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

        <section style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
          <MemberListEditor title="Time de Codificação" members={config.codingMembers} onAdd={(name) => addMember('codingMembers', name)} onRemove={(name) => removeMember('codingMembers', name)} />
          <MemberListEditor title="Time de Teste" members={config.testingMembers} onAdd={(name) => addMember('testingMembers', name)} onRemove={(name) => removeMember('testingMembers', name)} />
        </section>

        <section style={{ display: 'flex', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: 'var(--text-secondary)' }}>
            Data de início
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setHasRecomputed(false);
                setSavedNew(false);
              }}
              style={inputStyle}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: 'var(--text-secondary)' }}>
            Data fim
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setHasRecomputed(false);
                setSavedNew(false);
              }}
              style={inputStyle}
            />
          </label>
          <button type="button" onClick={handleRecompute} disabled={recomputing} style={primaryButtonStyle(!recomputing)}>
            {recomputing ? 'Recalculando...' : 'Recalcular'}
          </button>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', maxWidth: 260 }}>
            Recalcular monta a grade de dias do zero (todo mundo disponível) — ajuste manualmente abaixo se precisar.
          </span>
        </section>
        {error && <p style={{ color: 'var(--status-critical)', fontSize: 13, margin: 0 }}>{error}</p>}
        {applyError && <p style={{ color: 'var(--status-critical)', fontSize: 13, margin: 0 }}>{applyError}</p>}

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
            {onApplyPlannedPoints && (
              <button type="button" onClick={handleApplyPlannedPoints} disabled={applying} style={primaryButtonStyle(!applying)}>
                {applying ? 'Aplicando...' : 'Aplicar aos Pontos Planejados'}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !hasRecomputed}
            title={hasRecomputed ? undefined : 'Clique em "Recalcular" primeiro — a configuração mudou desde o último cálculo'}
            style={primaryButtonStyle(!saving && hasRecomputed)}
          >
            {saving ? 'Salvando...' : '💾 Salvar alterações'}
          </button>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <button
              type="button"
              onClick={handleSaveAsNew}
              disabled={savingNew || !hasRecomputed}
              title={hasRecomputed ? undefined : 'Clique em "Recalcular" primeiro — a configuração mudou desde o último cálculo'}
              style={{ ...textButtonStyle, opacity: savingNew || !hasRecomputed ? 0.6 : 1 }}
            >
              {savingNew ? 'Salvando...' : savedNew ? 'Planejamento salvo ✓' : '💾 Salvar planejamento'}
            </button>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', maxWidth: 220 }}>
              Guarda este recálculo como um planejamento novo no histórico, sem substituir o atual.
            </span>
          </div>
        </section>

        {hasRecomputed ? (
          <>
            <RoleGrid title="⌨️ Codificação" role="coding" workingDays={capacity.workingDays} members={capacity.coding.members} onToggleDay={toggleDay} />
            <RoleGrid title="🔎 Teste" role="testing" workingDays={capacity.workingDays} members={capacity.testing.members} onToggleDay={toggleDay} />
          </>
        ) : (
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            A grade de dias de quando foi salvo não fica guardada — clique em "Recalcular" acima pra montar uma nova e poder ajustar.
          </p>
        )}
      </div>
    </div>
  );
}
