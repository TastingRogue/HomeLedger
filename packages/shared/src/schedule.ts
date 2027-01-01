/** Calendar dates are civil days, never UTC instants. */
export function nextDue(from: string, cycle: string, anchor = from): string {
  const [year = 0, month = 0, day = 0] = from.slice(0,10).split('-').map(Number);
  let d: Date;
  if (cycle === 'Diario' || cycle === 'Semanal') {
    d = new Date(year, month - 1, day + (cycle === 'Diario' ? 1 : 7), 12);
  } else if (cycle === 'Mensual' || cycle === 'Anual') {
    const target = month - 1 + (cycle === 'Anual' ? 12 : 1);
    const leap = cycle === 'Anual' && anchor.slice(5,10) === '02-29' && month === 2 && day === 28;
    d = new Date(year, target, Math.min(leap ? 29 : day, new Date(year, target + 1, 0).getDate()), 12);
  } else throw new Error('Invalid subscription cycle');
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
}

export type Schedule = { cycle: string; startDate?: string; nextPaymentDate: string; endDate?: string | null };

export function hasEnded(row: Pick<Schedule,'endDate'|'nextPaymentDate'>, today: string) {
  return !!row.endDate && (row.endDate < today || row.nextPaymentDate.slice(0,10) > row.endDate);
}

/** Preserve annualized costs for open schedules. For finite schedules count actual remaining payments within one year. */
export function projectedPayments(row: Schedule, today: string) {
  const limit = nextDue(today, 'Anual');
  let date = row.nextPaymentDate.slice(0,10);
  if (!row.endDate) return row.cycle === 'Diario' ? 365 : row.cycle === 'Semanal' ? 52 : row.cycle === 'Anual' ? 1 : 12;
  if (hasEnded(row, today)) return 0;
  let count = 0;
  if (date < today && (row.cycle === 'Diario' || row.cycle === 'Semanal')) {
    const days = (Date.parse(today) - Date.parse(date)) / 86400000;
    const interval = row.cycle === 'Diario' ? 1 : 7;
    date = new Date(Date.parse(date) + Math.ceil(days / interval)*interval*86400000).toISOString().slice(0,10);
  }
  while (date < limit && date <= row.endDate) {
    if (date >= today) count++;
    const following = nextDue(date, row.cycle, row.startDate);
    if (following <= date) break;
    date = following;
  }
  return count;
}
