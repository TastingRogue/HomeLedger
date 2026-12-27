import { formatCurrency } from './format';
import type { Translate } from '../i18n/labels';
type AlertCopy = { id?: number; type?: unknown; title?: unknown; message?: unknown; data?: unknown };
  // Generate localized alert title/message from type + data
  function getAlertData(alert: AlertCopy): Record<string, unknown> {
    let d = alert.data;
    // Handle double-stringified data from older alerts
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { d = {}; } }
    return (d as Record<string, unknown>) ?? {};
  }

  export function getAlertTitle(alert: AlertCopy, tr: Translate): string {
    const d = getAlertData(alert);
    switch (alert.type) {
      case 'budget_exceeded': case 'budget_threshold': return tr(alert.type === 'budget_exceeded' ? 'alerts.msg.budget_exceeded_title' : 'alerts.msg.budget_threshold_title', { category: String(d.line ?? d.categoryName ?? '') });
      case 'budget_change': return tr('alerts.msg.budget_change_title', { category: String(d.categoryName ?? '') });
      case 'balance_low': return tr('alerts.msg.balance_low_title', { account: String(d.accountName ?? '?') });
      case 'credit_high': return tr('alerts.msg.credit_high_title', { account: String(d.accountName ?? '?') });
      case 'payment_due': return tr('alerts.msg.payment_due_title', { name: String(d.subscriptionName ?? '?') });
      case 'payment_overdue': return tr('alerts.msg.payment_overdue_title', { name: String(d.subscriptionName ?? '?') });
      case 'goal_completed': return tr('alerts.msg.goal_completed_title', { name: String(d.goalName ?? '?') });
      default: return String(alert.title ?? '');
    }
  }

  export function getAlertMessage(alert: AlertCopy, tr: Translate): string {
    const d = getAlertData(alert);
    switch (alert.type) {
      case 'budget_exceeded': case 'budget_threshold': return tr('alerts.msg.budget_spending_desc', { category: String(d.line ?? d.categoryName ?? ''), spent: formatCurrency(Number(d.spent ?? 0)), allocated: formatCurrency(Number(d.allocated ?? 0)), budget: String(d.budgetName ?? ''), percent: Number(d.percentUsed ?? 0).toFixed(1) });
      case 'budget_change': return tr('alerts.msg.budget_change_desc', { month: String(d.month ?? ''), priorMonth: String(d.previousMonth ?? ''), actual: formatCurrency(Number(d.actual)), previous: formatCurrency(Number(d.previous)), difference: formatCurrency(Number(d.difference)), percent: Number(d.percent).toFixed(1) }) + (d.inProgress ? ' ' + tr('alerts.msg.budget_change_partial') : '');
      case 'balance_low': return tr('alerts.msg.balance_low_desc', { account: String(d.accountName ?? '?'), balance: formatCurrency(Number(d.currentBalance ?? 0)), limit: formatCurrency(Number(d.balanceLimit ?? 0)) });
      case 'credit_high': return tr('alerts.msg.credit_high_desc', { account: String(d.accountName ?? '?'), pct: Number(d.utilization ?? 0).toFixed(1) });
      case 'payment_due': return tr('alerts.msg.payment_due_desc', { name: String(d.subscriptionName ?? '?'), days: Number(d.daysRemaining ?? 0), amount: formatCurrency(Number(d.amount ?? 0), typeof d.currency === 'string' ? d.currency : undefined) });
      case 'payment_overdue': return tr('alerts.msg.payment_overdue_desc', { name: String(d.subscriptionName ?? '?'), amount: formatCurrency(Number(d.amount ?? 0), typeof d.currency === 'string' ? d.currency : undefined) });
      case 'goal_completed': return tr('alerts.msg.goal_completed_desc', { name: String(d.goalName ?? '?') });
      default: return String(alert.message ?? '');
    }
  }

export function getBudgetComparisonLink(alert: AlertCopy): string | null {
  const data = getAlertData(alert);
  if (alert.type !== 'budget_change' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(data.month)) || !Number.isSafeInteger(data.categoryId) || Number(data.categoryId) <= 0) return null;
  return `/presupuestos?month=${data.month}&categoryId=${data.categoryId}`;
}
