export function addDays(date: string, n: number): string {
  const t = new Date(`${date}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

export function todayLocal(): string {
  return new Date().toLocaleDateString('en-CA');
}

export function fmtDate(date: string, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-US', options);
}
