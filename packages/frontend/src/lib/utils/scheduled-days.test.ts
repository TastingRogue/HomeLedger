import { describe, it, expect } from 'vitest';
import { scheduledDays } from './scheduled-days';
import { dashboardCashFlow } from './dashboard-cash-flow';
import { projectedPayments } from '@homeledger/shared';

describe('calendar and cash flow', () => {
  it('shows annual renewals on their anniversary until the final day', () => {
    const plan = { cycle:'Anual', startDate:'2024-02-29', nextPaymentDate:'2025-02-28', endDate:'2028-02-29' };
    expect(scheduledDays(plan,2028,1)).toEqual(['2028-02-29']);
    expect(scheduledDays(plan,2029,1)).toEqual([]);
    expect(scheduledDays(plan,2028,2)).toEqual([]);
  });
  it('limits the calendar, annual projection and forecast to the same payments', () => {
    const plan = { cycle:'Semanal', type:'Gasto', amount:9, nextPaymentDate:'2027-01-03', endDate:'2027-01-10' };
    expect(scheduledDays(plan,2027,0)).toEqual(['2027-01-03','2027-01-10']);
    expect(projectedPayments(plan,'2027-01-01')).toBe(2);
    expect(dashboardCashFlow([], [plan], 'month', new Date(2027,0,1)).forecastExpenses.at(-1)).toBe(18);
  });
});
