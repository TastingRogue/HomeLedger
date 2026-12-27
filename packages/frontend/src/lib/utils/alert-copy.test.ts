import { describe, it, expect } from 'vitest';
import { getAlertTitle, getAlertMessage, getBudgetComparisonLink } from './alert-copy';
import { preferences } from '../stores/preferences';
import { en } from '../i18n/en';
import type { Translate } from '../i18n/labels';

const tr: Translate = (key, params) => Object.entries(params ?? {}).reduce(
  (value, [name, replacement]) => value.replaceAll(`{${name}}`, String(replacement)),
  (en as Record<string, string>)[key] ?? key
);

describe('alert copy shared by themes', () => {
  it.each(['payment_due', 'payment_overdue'])('uses native amounts in %s reminders', type => {
    const alert = { type, data: { subscriptionName: 'Test', currency: 'EUR', amount: 19 } };
    expect(getAlertMessage(alert, tr)).toContain('€19.00');
  });
  it('localizes stored server alerts and legacy stringified metadata', () => {
    const alert = { type: 'payment_due', title: 'Pago próximo: Internet', message: 'Spanish stored message',
      data: JSON.stringify({ subscriptionName: 'Internet', daysRemaining: 3, amount: 599 }) };
    expect(getAlertTitle(alert, tr)).toContain('Internet');
    expect(getAlertTitle(alert, tr)).not.toContain('Pago');
    expect(getAlertMessage(alert, tr)).toContain('3');
    expect(getAlertMessage(alert, tr)).not.toContain('Spanish');
  });
  it.each(['budget_exceeded', 'budget_threshold'])('localizes %s in the active base currency', type => {
    preferences.set({ locale: 'en', currency: 'GBP' });
    const alert = { type, title: 'Presupuesto', message: 'MX$145', data: { line: 'Utilities', budgetName: 'Home', spent: 145, allocated: 130, percentUsed: 111.54 } };
    expect(getAlertTitle(alert, tr)).toContain('Budget');
    expect(getAlertMessage(alert, tr)).toContain('£145.00');
    expect(getAlertMessage(alert, tr)).not.toContain('MX$');
  });
  it('links a spending-change alert to its category and rejects malformed metadata', () => {
    const alert = { type: 'budget_change', data: { month: '2026-12', categoryId: 6, categoryName: 'Utilities', previousMonth: '2026-11', actual: 145, previous: 100, difference: 45, percent: 45, inProgress: true } };
    expect(getBudgetComparisonLink(alert)).toBe('/presupuestos?month=2026-12&categoryId=6');
    expect(getAlertMessage(alert, tr)).toContain('Current month in progress');
    expect(getBudgetComparisonLink({ ...alert, data: { month: '../../', categoryId: 6 } })).toBeNull();
    expect(getBudgetComparisonLink({ ...alert, data: { month: '2026-12', categoryId: -1 } })).toBeNull();
  });
  it('preserves custom text for unknown notification types', () => {
    expect(getAlertTitle({type:'custom', title:'Example'}, tr)).toBe('Example');
  });
});
