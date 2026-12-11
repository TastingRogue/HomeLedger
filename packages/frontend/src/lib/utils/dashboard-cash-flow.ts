import { dashboardSeries, transactionDate, type DashboardPeriod } from './dashboard-period';

type Movement = { date: string; type: string; amount: number; name?: string; accountId?: number; categoryId?: number };
type Scheduled = { nextPaymentDate: string; cycle?: string; type: string; amount: number; name?: string; accountId?: number; categoryId?: number };
const rounded = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const cumulative = (values: number[]) => { let total = 0; return values.map(value => rounded(total += value)); };

/** Actuals stop today; forecasts start at that same point, never masquerading as posted spending. */
export function dashboardCashFlow(items: Movement[], scheduled: Scheduled[], period: DashboardPeriod, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const actual = dashboardSeries(items.filter(row => transactionDate(row.date) <= today), period, now);
  const income = cumulative(actual.income), expenses = cumulative(actual.expenses);
  const count = income.length;
  const cutoff = period === 'month' ? now.getDate() - 1 : count - 1;
  const recordedFuture = items.filter(row => transactionDate(row.date) > today);
  const future = [...recordedFuture];
  if (period === 'month') {
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    for (const sub of scheduled) {
      if (!sub.nextPaymentDate) continue;
      let date = transactionDate(sub.nextPaymentDate);
      if (!Number.isFinite(date.getTime()) || !Number.isFinite(sub.amount)) continue;
      // Walk the same daily/weekly/clamped-monthly recurrence as the charge scheduler.
      // Bound stale schedules so corrupt data cannot lock the UI.
      for (let steps = 0; date <= end && steps < 40000; steps++) {
        const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        const recorded = recordedFuture.some(row => row.date.slice(0, 10) === iso && row.name === sub.name && row.accountId === sub.accountId && row.categoryId === sub.categoryId && row.type === sub.type);
        if (date > today && !recorded) future.push({ ...sub, date: iso });
        if (sub.cycle === 'Diario') date.setDate(date.getDate() + 1);
        else if (sub.cycle === 'Semanal') date.setDate(date.getDate() + 7);
        else if (sub.cycle === 'Mensual') date = new Date(date.getFullYear(), date.getMonth() + 1, Math.min(date.getDate(), new Date(date.getFullYear(), date.getMonth() + 2, 0).getDate()), 12);
        else break;
      }
    }
  }
  const forecast = dashboardSeries(future, period, now);
  const projectedIncome = cumulative(forecast.income), projectedExpenses = cumulative(forecast.expenses);
  const previousDate = new Date(now.getFullYear(), now.getMonth() - 1, 1, 12);
  const previous = dashboardSeries(items, 'month', previousDate);
  const previousIncome = cumulative(previous.income), previousExpenses = cumulative(previous.expenses);
  return {
    income: income.map((value, i) => i <= cutoff ? value : null),
    expenses: expenses.map((value, i) => i <= cutoff ? value : null),
    forecastIncome: projectedIncome.map((value, i) => i >= cutoff ? rounded(value + (income[cutoff] ?? 0)) : null),
    forecastExpenses: projectedExpenses.map((value, i) => i >= cutoff ? rounded(value + (expenses[cutoff] ?? 0)) : null),
    previousIncome: Array.from({ length: count }, (_, i) => previousIncome[i] ?? null),
    previousExpenses: Array.from({ length: count }, (_, i) => previousExpenses[i] ?? null),
    totalIncome: income[cutoff] ?? 0,
    totalExpenses: expenses[cutoff] ?? 0,
  };
}
