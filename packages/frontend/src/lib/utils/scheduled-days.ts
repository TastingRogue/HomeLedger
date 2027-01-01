import { nextDue } from '@homeledger/shared';

/** Expand only the visible month. Keep the original first date for leap renewals. */
export function scheduledDays(row: { nextPaymentDate: string; cycle?: string; startDate?: string; endDate?: string | null }, year: number, month: number) {
  const prefix = year + '-' + String(month + 1).padStart(2, '0');
  const days: string[] = [];
  let due = row.nextPaymentDate?.slice(0, 10);
  if (!due) return days;
  if (due < prefix && (row.cycle === 'Diario' || row.cycle === 'Semanal')) {
    const step = (row.cycle === 'Diario' ? 1 : 7) * 86400000;
    const start = Date.parse(due);
    if (!Number.isFinite(start)) return days;
    due = new Date(start + Math.ceil((Date.parse(prefix+'-01') - start) / step) * step).toISOString().slice(0,10);
  }
  while (due.slice(0,7) <= prefix && (!row.endDate || due <= row.endDate)) {
    if (due.startsWith(prefix)) days.push(due);
    if (!row.cycle) break;
    const next = nextDue(due, row.cycle, row.startDate);
    if (next <= due) break;
    due = next;
  }
  return days;
}
