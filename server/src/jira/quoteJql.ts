export function quoteJql(value: string): string {
  return `"${value.replace(/"/g, '\\"')}"`;
}
