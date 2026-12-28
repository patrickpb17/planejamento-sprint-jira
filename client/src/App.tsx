import { useEffect, useState } from 'react';
import { getConfig, getSprints, getPlanningRecords, updatePlanningRecordSprintIds } from './api/client.js';
import type { PlanningRecord, SprintOption } from './types.js';
import SettingsScreen from './components/SettingsScreen.js';
import PlanningHub from './components/PlanningHub.js';
import BacklogBoard from './components/BacklogBoard.js';
import PlanningHistoryScreen from './components/PlanningHistoryScreen.js';
import TeamCapacityScreen from './components/TeamCapacityScreen.js';

type AppState =
  | { status: 'loading' }
  | { status: 'needs-setup' }
  | { status: 'ready' }
  | { status: 'error'; message: string };

export type Theme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'theme';
const SPRINT_ID_PARAM = 'sprint';
const PLAN_ID_PARAM = 'plan';

function getInitialTheme(): Theme {
  const stored = localStorage.getItem(THEME_STORAGE_KEY);
  if (stored === 'light' || stored === 'dark') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readSprintIdsFromUrl(): string[] {
  const raw = new URLSearchParams(window.location.search).get(SPRINT_ID_PARAM);
  return raw ? raw.split(',').filter(Boolean) : [];
}

function readPlanIdFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get(PLAN_ID_PARAM);
}

/** Mantém a sprint (e o cadastro de planejamento, se veio de um) escolhidos na URL — assim um F5
 * (ou um link compartilhado) volta direto pro mesmo backlog, em vez de cair sempre na tela de
 * escolher sprint de novo. */
function writeSelectionToUrl(ids: string[], planId: string | null): void {
  const url = new URL(window.location.href);
  if (ids.length > 0) url.searchParams.set(SPRINT_ID_PARAM, ids.join(','));
  else url.searchParams.delete(SPRINT_ID_PARAM);
  if (planId) url.searchParams.set(PLAN_ID_PARAM, planId);
  else url.searchParams.delete(PLAN_ID_PARAM);
  window.history.replaceState(null, '', url);
}

export default function App() {
  const [state, setState] = useState<AppState>({ status: 'loading' });
  const [showSettings, setShowSettings] = useState(false);
  const [showPlanningHistory, setShowPlanningHistory] = useState(false);
  const [showTeamCapacity, setShowTeamCapacity] = useState(false);
  const [selectedSprints, setSelectedSprints] = useState<SprintOption[] | null>(null);
  const [activePlan, setActivePlan] = useState<PlanningRecord | null>(null);
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  // Começa "true" só quando a URL já traz uma sprint salva — evita piscar a tela de escolher
  // sprint por um instante antes da restauração terminar.
  const [restoringFromUrl, setRestoringFromUrl] = useState(() => readSprintIdsFromUrl().length > 0);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    getConfig()
      .then((config) => {
        const isComplete = config.vertical && config.jiraUsername && config.jiraPasswordSet;
        setState(isComplete ? { status: 'ready' } : { status: 'needs-setup' });
      })
      .catch((err) => setState({ status: 'error', message: err.message }));
  }, []);

  // Restaura a sprint escolhida a partir da URL (ex.: depois de um F5), buscando a lista de
  // sprints uma vez pra reconstruir os objetos completos (nome, datas) a partir dos ids salvos.
  useEffect(() => {
    if (state.status !== 'ready' || selectedSprints) return;
    const ids = readSprintIdsFromUrl();
    if (ids.length === 0) {
      setRestoringFromUrl(false);
      return;
    }
    const planId = readPlanIdFromUrl();
    Promise.all([getSprints(), planId ? getPlanningRecords().catch(() => ({ items: [] as PlanningRecord[] })) : null])
      .then(([sprintsRes, recordsRes]) => {
        const matched = sprintsRes.sprints.filter((s) => ids.includes(s.id));
        if (matched.length > 0) {
          setSelectedSprints(matched);
          const record = recordsRes?.items.find((r) => r.id === planId);
          if (record) setActivePlan(record);
        } else {
          writeSelectionToUrl([], null); // ids na URL não existem mais (ex.: sprint fechou)
        }
      })
      .catch(() => {
        /* falha ao restaurar — cai na tela normal de escolher sprint */
      })
      .finally(() => setRestoringFromUrl(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status]);

  function toggleTheme() {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  }

  function pickSprints(sprints: SprintOption[], record: PlanningRecord) {
    setSelectedSprints(sprints);
    setActivePlan(record);
    writeSelectionToUrl(sprints.map((s) => s.id), record.id);
  }

  function clearSprints() {
    setSelectedSprints(null);
    setActivePlan(null);
    writeSelectionToUrl([], null);
    const url = new URL(window.location.href);
    url.searchParams.delete('view');
    window.history.replaceState(null, '', url);
  }

  /** Unifica mais uma sprint ao cadastro já aberto (`activePlan`), sem precisar criar um
   * planejamento novo só pra marcar mais de uma sprint. */
  async function addSprintsToActivePlan(newSprints: SprintOption[]) {
    if (!activePlan) return;
    const mergedIds = Array.from(new Set([...activePlan.sprintIds, ...newSprints.map((s) => s.id)]));
    const updated = await updatePlanningRecordSprintIds(activePlan.id, mergedIds);
    setActivePlan(updated);
    setSelectedSprints((current) => {
      const existingIds = new Set((current ?? []).map((s) => s.id));
      const added = newSprints.filter((s) => !existingIds.has(s.id));
      return [...(current ?? []), ...added];
    });
    writeSelectionToUrl(mergedIds, updated.id);
  }

  /** Tira sprint(s) do cadastro já aberto (`activePlan`), mantendo pelo menos uma — o servidor migra
   * o que estava salvo pro escopo antigo (seleção, ordem, horas/PF, pontos planejados) pro novo. */
  async function removeSprintsFromActivePlan(sprintIdsToRemove: string[]) {
    if (!activePlan) return;
    const remainingIds = activePlan.sprintIds.filter((id) => !sprintIdsToRemove.includes(id));
    if (remainingIds.length === 0) return;
    const updated = await updatePlanningRecordSprintIds(activePlan.id, remainingIds);
    setActivePlan(updated);
    setSelectedSprints((current) => (current ?? []).filter((s) => !sprintIdsToRemove.includes(s.id)));
    writeSelectionToUrl(remainingIds, updated.id);
  }

  if (state.status === 'loading') {
    return <CenteredMessage text="Carregando..." />;
  }

  if (state.status === 'error') {
    return <CenteredMessage text={`Erro ao carregar configuração: ${state.message}`} isError />;
  }

  if (state.status === 'needs-setup' || showSettings) {
    return (
      <SettingsScreen
        onSaved={() => {
          setState({ status: 'ready' });
          setShowSettings(false);
        }}
        onCancel={state.status === 'ready' ? () => setShowSettings(false) : undefined}
      />
    );
  }

  if (showPlanningHistory) {
    return <PlanningHistoryScreen onClose={() => setShowPlanningHistory(false)} />;
  }

  if (showTeamCapacity) {
    return <TeamCapacityScreen scopeId={null} sprints={[]} onClose={() => setShowTeamCapacity(false)} />;
  }

  if (restoringFromUrl) {
    return <CenteredMessage text="Carregando..." />;
  }

  if (!selectedSprints || selectedSprints.length === 0) {
    return (
      <PlanningHub
        onPick={pickSprints}
        onOpenSettings={() => setShowSettings(true)}
        onOpenHistory={() => setShowPlanningHistory(true)}
        onOpenCapacity={() => setShowTeamCapacity(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <BacklogBoard
      sprints={selectedSprints}
      plan={activePlan}
      onChangeSprint={clearSprints}
      onAddSprints={addSprintsToActivePlan}
      onRemoveSprints={removeSprintsFromActivePlan}
      onOpenSettings={() => setShowSettings(true)}
      theme={theme}
      onToggleTheme={toggleTheme}
    />
  );
}

function CenteredMessage({ text, isError }: { text: string; isError?: boolean }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100vh',
        color: isError ? 'var(--status-critical)' : 'var(--text-secondary)',
        fontSize: 14,
      }}
    >
      {text}
    </div>
  );
}
