export function formatPf(value: number): string {
  return (Math.round(value * 100) / 100).toLocaleString('pt-BR');
}

/** Converte "YYYY-MM-DD" (formato bruto do Jira) para "DD/MM/YYYY". */
export function formatDateBr(date: string | null): string | null {
  if (date === null) return null;
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}
