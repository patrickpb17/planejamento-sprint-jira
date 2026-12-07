import type { Theme } from '../App.js';

export default function TopBar({
  title,
  theme,
  onToggleTheme,
  onOpenSettings,
  right,
}: {
  /** Uma string vira o `<h1>` padrão; um nó (ex.: nome do cadastro + sprints abaixo) é renderizado
   * como veio, sem envolver em `<h1>` de novo. */
  title: React.ReactNode;
  theme: Theme;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  right?: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '16px 24px',
        borderBottom: '1px solid var(--border)',
        gap: 16,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
        {typeof title === 'string' ? <h1 style={{ fontSize: 18, margin: 0, fontWeight: 700 }}>{title}</h1> : title}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {right}
        <button type="button" onClick={onToggleTheme} style={iconButtonStyle} title="Alternar tema">
          {theme === 'dark' ? '☀️' : '🌙'}
        </button>
        <button type="button" onClick={onOpenSettings} style={textButtonStyle}>
          Configurações
        </button>
      </div>
    </div>
  );
}

const iconButtonStyle: React.CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: 8,
  border: '1px solid var(--baseline)',
  background: 'var(--surface-1)',
  cursor: 'pointer',
  fontSize: 14,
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
