import { useEffect, useState } from 'react';
import { getConfig } from './api/client.js';
import type { SprintOption } from './types.js';
import SettingsScreen from './components/SettingsScreen.js';
import SprintPicker from './components/SprintPicker.js';
import BacklogBoard from './components/BacklogBoard.js';

type AppState =
  | { status: 'loading' }
  | { status: 'needs-setup' }
  | { status: 'ready' }
  | { status: 'error'; message: string };

export type Theme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'theme';

function getInitialTheme(): Theme {
  const stored = localStorage.getItem(THEME_STORAGE_KEY);
  if (stored === 'light' || stored === 'dark') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export default function App() {
  const [state, setState] = useState<AppState>({ status: 'loading' });
  const [showSettings, setShowSettings] = useState(false);
  const [selectedSprints, setSelectedSprints] = useState<SprintOption[] | null>(null);
  const [theme, setTheme] = useState<Theme>(getInitialTheme);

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

  function toggleTheme() {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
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

  if (!selectedSprints || selectedSprints.length === 0) {
    return (
      <SprintPicker
        onPick={setSelectedSprints}
        onOpenSettings={() => setShowSettings(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <BacklogBoard
      sprints={selectedSprints}
      onChangeSprint={() => setSelectedSprints(null)}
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
