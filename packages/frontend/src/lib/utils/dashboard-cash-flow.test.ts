import { describe, expect, it } from 'vitest';
import { dashboardCashFlow } from './dashboard-cash-flow';
import { inBaseCurrency } from './financial-data';

describe('dashboard cumulative cash flow', () => {
  const now = new Date(2026, 11, 10, 15);
  it('keeps EUR income converted after its account is deactivated (#58)', () => {
    const entries = [
      { date: '2026-12-01', amount: 1652.85, type: 'Ingreso', accountId: 3, accountExchangeRate: 0.835 },
      { date: '2026-12-01', amount: 1583.16, type: 'Ingreso', accountId: 1, accountExchangeRate: 1 },
      { date: '2026-12-02', amount: 43.27, type: 'Ingreso', accountId: 2, accountExchangeRate: 0.835 },
    ];
    expect(entries.reduce((total, row) => total + row.amount, 0)).toBeCloseTo(3279.28);
    const active = [{ id: 1, exchangeRate: 1 }, { id: 3, exchangeRate: 0.835 }];
    const all = [...active, { id: 2, exchangeRate: 0.835 }];
    for (const accounts of [all, active]) {
      expect(dashboardCashFlow(inBaseCurrency(entries, accounts), [], 'month', now).totalIncome).toBe(2999.42);
    }
  });

  it('accumulates actual income and spending only through today, including zero days', () => {
    const result = dashboardCashFlow([
      { date: '2026-12-01', amount: 100, type: 'Ingreso' },
      { date: '2026-12-05', amount: 20, type: 'Gasto' },
      { date: '2026-12-10', amount: 30, type: 'Gasto' },
      { date: '2026-12-15', amount: 40, type: 'Gasto' },
    ], [], 'month', now);
    expect(result.expenses.slice(4, 10)).toEqual([20, 20, 20, 20, 20, 50]);
    expect(result.income[9]).toBe(100);
    expect(result.expenses[10]).toBeNull();
    expect(result.totalExpenses).toBe(50);
    expect(result.forecastExpenses[8]).toBeNull();
    expect(result.forecastExpenses[9]).toBe(50);
    expect(result.forecastExpenses[14]).toBe(90);
  });
  it('projects recurring income/expenses and does not double-count a recorded future charge', () => {
    const subscription = { name: 'Weekly', accountId: 1, categoryId: 2, type: 'Gasto', amount: 10, cycle: 'Semanal', nextPaymentDate: '2026-12-12' };
    const result = dashboardCashFlow([{ ...subscription, date: '2026-12-12', amount: 12 }], [subscription,
      { type: 'Ingreso', amount: 200, nextPaymentDate: '2026-12-20', cycle: 'Mensual' },
    ], 'month', now);
    expect(result.forecastExpenses[11]).toBe(12);
    expect(result.forecastExpenses[18]).toBe(22);
    expect(result.forecastExpenses[30]).toBe(32);
    expect(result.forecastIncome[19]).toBe(200);
  });
  it('projects overdue daily schedules forward without counting overdue payments as future charges', () => {
    const result = dashboardCashFlow([], [{ type: 'Gasto', amount: 2, nextPaymentDate: '2026-12-01', cycle: 'Diario' }], 'month', now);
    expect(result.forecastExpenses[9]).toBe(0);
    expect(result.forecastExpenses[10]).toBe(2);
    expect(result.forecastExpenses[30]).toBe(42);
  });
  it('handles year changes, leap years and shorter previous months without fabricated days', () => {
    const result = dashboardCashFlow([{ type: 'Gasto', amount: 80, date: '2026-12-31' }], [], 'month', new Date(2027, 0, 5));
    expect(result.previousExpenses[30]).toBe(80);
    const march = dashboardCashFlow([{ type: 'Ingreso', amount: 100, date: '2028-02-29' }], [], 'month', new Date(2028, 2, 5));
    expect(march.previousIncome[28]).toBe(100);
    expect(march.previousIncome[29]).toBeNull();
  });
  it('uses base-currency amounts for both posted and scheduled movements', () => {
    const accounts = [{ id: 1, exchangeRate: 2 }];
    const result = dashboardCashFlow(inBaseCurrency([{ type: 'Ingreso', amount: 10, date: '2026-12-01', accountId: 1 }], accounts), inBaseCurrency([{ type: 'Gasto', amount: 5, nextPaymentDate: '2026-12-15', accountId: 1 }], accounts), 'month', now);
    expect(result.totalIncome).toBe(20);
    expect(result.forecastExpenses[30]).toBe(10);
  });
  it('keeps daily and weekly cumulative views limited to their period', () => {
    const result = dashboardCashFlow([{ type: 'Gasto', amount: 15, date: '2026-12-07' }, { type: 'Gasto', amount: 5, date: '2026-12-10' }], [], 'week', now);
    expect(result.expenses).toEqual([15, 15, 15, 20]);
    expect(dashboardCashFlow([], [], 'today', now).income).toHaveLength(16);
  });
});
