import { and, eq } from 'drizzle-orm';
import { getDb, getSqlite } from '../db/connection.js';
import { categories } from '../db/schema.js';
import { categorySpending } from './category-spending.js';
import { getTimezone } from '../config/timezone.js';
import { roundMoney } from '../utils/money.js';

export type ComparisonMode = 'full' | 'elapsed';
export type ComparisonRule = { categoryId: number; enabled: boolean; percentThreshold: number; minimumDifference: number };
export function calendarToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: getTimezone(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
export function shiftMonth(month: string, offset: number): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year!, number! - 1 + offset, 1)).toISOString().slice(0, 7);
}
function monthEnd(month: string): string {
  return new Date(Date.parse(shiftMonth(month, 1) + '-01T00:00:00Z') - 86400000).toISOString().slice(0, 10);
}

/** Calendar comparisons share the same split-aware, base-currency totals as Budgets. */
export class BudgetComparisonService {
  static compare(userId: number, month: string, mode: ComparisonMode = 'full', today = calendarToday(), range?: { start: string; end: string }) {
    const previousMonth = range?.start.slice(0, 7) ?? shiftMonth(month, -1);
    const previousStart = range?.start ?? `${previousMonth}-01`;
    const isCurrent = month === today.slice(0, 7);
    const isFuture = month > today.slice(0, 7);
    if (!isCurrent) mode = 'full';
    const currentEnd = isCurrent ? today : monthEnd(month);
    const previousEnd = range?.end ?? (mode === 'elapsed' && isCurrent
      ? `${previousMonth}-${String(Math.min(Number(today.slice(8)), Number(monthEnd(previousMonth).slice(8)))).padStart(2, '0')}`
      : monthEnd(previousMonth));
    const totals = (start: string, end: string) => ({
      income: new Map(categorySpending(userId, start, end, undefined, 'Ingreso').map(row => [row.categoryId, row.total])),
      expenses: new Map(categorySpending(userId, start, end).map(row => [row.categoryId, row.total])),
    });
    const current = totals(`${month}-01`, currentEnd);
    const previous = totals(previousStart, previousEnd);
    const rows = getDb().select().from(categories).where(eq(categories.userId, userId)).all().map(category => {
      const type = category.type === 'Ingreso' ? 'income' : 'expenses';
      const actual = current[type].get(category.id) ?? 0;
      const prior = previous[type].get(category.id) ?? 0;
      const difference = roundMoney(actual - prior);
      return { categoryId: category.id, actual, previous: prior, difference, percent: prior > 0 ? roundMoney(difference / prior * 100) : null };
    });
    return { month, previousMonth, currentStart: `${month}-01`, currentEnd, previousStart, previousEnd, isCurrent, isFuture, mode, rows };
  }

  static history(userId: number, categoryId: number, month: string) {
    if (!getDb().select().from(categories).where(and(eq(categories.id, categoryId), eq(categories.userId, userId))).get()) return null;
    return Array.from({ length: 6 }, (_, i) => {
      const period = shiftMonth(month, i - 5);
      const result = this.compare(userId, period);
      return { month: period, start: result.currentStart, end: result.currentEnd, isCurrent: result.isCurrent, isFuture: result.isFuture, ...result.rows.find(row => row.categoryId === categoryId)! };
    });
  }

  static rules(userId: number): ComparisonRule[] {
    return getSqlite().prepare(`SELECT r.category_id AS categoryId, r.enabled, r.percent_threshold AS percentThreshold,
      r.minimum_difference AS minimumDifference FROM budget_comparison_rules r JOIN categories c ON c.id=r.category_id
      WHERE r.user_id=? AND c.user_id=? AND c.type != 'Ingreso'`).all(userId, userId).map(row => {
      const rule = row as Omit<ComparisonRule, 'enabled'> & { enabled: number };
      return { ...rule, enabled: Boolean(rule.enabled) };
    });
  }

  static saveRule(userId: number, rule: ComparisonRule): boolean {
    const category = getDb().select().from(categories).where(and(eq(categories.id, rule.categoryId), eq(categories.userId, userId))).get();
    if (!category || category.type === 'Ingreso') return false;
    getSqlite().prepare(`INSERT INTO budget_comparison_rules(user_id,category_id,enabled,percent_threshold,minimum_difference)
      VALUES(?,?,?,?,?) ON CONFLICT(user_id,category_id) DO UPDATE SET enabled=excluded.enabled,
      percent_threshold=excluded.percent_threshold,minimum_difference=excluded.minimum_difference`)
      .run(userId, rule.categoryId, Number(rule.enabled), rule.percentThreshold, rule.minimumDifference);
    return true;
  }
}
