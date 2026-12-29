import { useEffect, useState, type FormEvent } from 'react';
import { getConfig, saveConfig, type AppConfig } from '../api/client.js';

const VERTICAL_OPTIONS = ['Contratos', 'Contábil', 'Arrecadação', 'Saúde', 'Educação', 'ISS', 'Pessoal'];

export default function SettingsScreen({
  onSaved,
  onCancel,
}: {
  onSaved: (config: AppConfig) => void;
  /** Quando informado, mostra um botão "Fechar" que sai sem salvar — usado quando a tela é aberta
   * por cima de um backlog já carregado, só pra trocar a vertical ou as credenciais. */
  onCancel?: () => void;
}) {
  const [vertical, setVertical] = useState('');
  const [jiraUsername, setJiraUsername] = useState('');
  const [jiraPassword, setJiraPassword] = useState('');
  const [passwordAlreadySet, setPasswordAlreadySet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getConfig().then((config) => {
      if (config.vertical) {
        const match = VERTICAL_OPTIONS.find((o) => o.toLowerCase() === config.vertical!.toLowerCase());
        setVertical(match ?? config.vertical);
      }
      if (config.jiraUsername) setJiraUsername(config.jiraUsername);
      setPasswordAlreadySet(config.jiraPasswordSet);
    });
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmedVertical = vertical.trim();
    const trimmedUsername = jiraUsername.trim();
    if (!trimmedVertical || !trimmedUsername) {
      setError('Informe a vertical e o usuário do Jira.');
      return;
    }
    if (!passwordAlreadySet && !jiraPassword.trim()) {
      setError('Informe a senha do Jira.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const config = await saveConfig({ vertical: trimmedVertical, jiraUsername: trimmedUsername, jiraPassword });
      onSaved(config);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar.');
      setSaving(false);
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: onCancel ? 'rgba(0, 0, 0, 0.45)' : 'var(--page-plane)',
      }}
    >
      <form
        onSubmit={handleSubmit}
        style={{
          background: 'var(--surface-1)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 32,
          width: 360,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div>
          <h1 style={{ fontSize: 18, margin: 0 }}>Configurar planejamento</h1>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '6px 0 0' }}>
            Selecione a vertical do Jira e informe as credenciais que serão usadas para consultar o backlog.
          </p>
        </div>

        <Field label="Vertical">
          <select autoFocus className="field-input" value={vertical} onChange={(e) => setVertical(e.target.value)} style={inputStyle}>
            <option value="" disabled>
              Selecione...
            </option>
            {(VERTICAL_OPTIONS.includes(vertical) || vertical === '' ? VERTICAL_OPTIONS : [vertical, ...VERTICAL_OPTIONS]).map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Usuário do Jira">
          <input
            className="field-input"
            value={jiraUsername}
            onChange={(e) => setJiraUsername(e.target.value)}
            placeholder="seu.usuario"
            autoComplete="username"
            style={inputStyle}
          />
        </Field>

        <Field label="Senha do Jira">
          <input
            type="password"
            className="field-input"
            value={jiraPassword}
            onChange={(e) => setJiraPassword(e.target.value)}
            placeholder={passwordAlreadySet ? 'Deixe em branco para manter a atual' : ''}
            autoComplete="current-password"
            style={inputStyle}
          />
        </Field>

        {error && <p style={{ color: 'var(--status-critical)', fontSize: 13, margin: 0 }}>{error}</p>}

        <div style={{ display: 'flex', gap: 10 }}>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              style={{
                padding: '10px 16px',
                borderRadius: 8,
                border: '1px solid var(--baseline)',
                background: 'var(--surface-1)',
                color: 'var(--text-secondary)',
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Fechar
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            style={{
              flex: 1,
              padding: '10px 16px',
              borderRadius: 8,
              border: 'none',
              background: 'var(--series-impl)',
              color: '#fff',
              fontSize: 14,
              fontWeight: 600,
              cursor: saving ? 'default' : 'pointer',
              opacity: saving ? 0.7 : 1,
            }}
          >
            {saving ? 'Salvando...' : 'Salvar e continuar'}
          </button>
        </div>
      </form>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, color: 'var(--text-secondary)' }}>
      {label}
      {children}
    </label>
  );
}

const inputStyle: React.CSSProperties = {
  padding: '8px 10px',
  borderRadius: 8,
  border: '1px solid var(--baseline)',
  background: 'var(--page-plane)',
  color: 'var(--text-primary)',
  fontSize: 14,
};
