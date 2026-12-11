import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import { ZodError } from 'zod';
import * as schema from '../db/schema.js';
import * as connection from '../db/connection.js';
import { BudgetComparisonService as Comparison, calendarToday } from './budget-comparison.service.js';
import { BudgetService } from './budget.service.js';
import { AlertService } from './alert.service.js';
import { budgetRoutes } from '../routes/v1/budgets.routes.js';

describe('budget month comparisons and opt-in alerts', () => {
  let sqlite: Database.Database;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let expense: number, income: number, other: number, account: number;
  const now = '2026-12-10T12:00:00Z';
  function transaction(date: string, amount: number, categoryId = expense, userId = 1, type = 'Gasto') {
    return db.insert(schema.transactions).values({ userId, accountId: account, categoryId, name: 'Utility', amount, type, date, createdAt: now, updatedAt: now }).returning().get();
  }
  beforeEach(() => {
    sqlite = new Database(':memory:');
    db = drizzle(sqlite, { schema });
    migrate(db, { migrationsFolder: fileURLToPath(new URL('../db/migrations', import.meta.url)) });
    vi.spyOn(connection, 'getDb').mockReturnValue(db);
    vi.spyOn(connection, 'getSqlite').mockReturnValue(sqlite);
    for (const id of [1, 2]) db.insert(schema.users).values({ id, email: `${id}@test.example`, passwordHash: 'x', name: 'Test', createdAt: now, updatedAt: now }).run();
    const category = (name: string, type: string, userId = 1) => db.insert(schema.categories).values({ userId, name, type, createdAt: now }).returning().get().id;
    expense = category('Electricity', 'Gasto'); income = category('Pension', 'Ingreso'); other = category('Private', 'Gasto', 2);
    account = db.insert(schema.accounts).values({ userId: 1, name: 'Bank', type: 'Débito', exchangeRate: 2, currency: 'USD', createdAt: now, updatedAt: now }).returning().get().id;
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); sqlite.close(); });

  it('compares real activity without plans, respecting splits, income and current exchange rates', () => {
    transaction('2026-11-01', 50); transaction('2026-12-01', 60);
    const split = transaction('2026-12-02', 100);
    db.insert(schema.transactionSplits).values([{ transactionId: split.id, categoryId: expense, amount: 30 }, { transactionId: split.id, categoryId: income, amount: 70 }]).run();
    transaction('2026-12-01', 200, income, 1, 'Ingreso');
    transaction('2026-12-01', 1000, other, 2);
    const result = Comparison.compare(1, '2026-12', 'full', '2026-12-10');
    expect(result.rows.find(r => r.categoryId === expense)).toMatchObject({ actual: 180, previous: 100, difference: 80, percent: 80 });
    expect(result.rows.find(r => r.categoryId === income)).toMatchObject({ actual: 400, previous: 0, percent: null });
    expect(result.rows.some(r => r.categoryId === other)).toBe(false);
    expect(Comparison.history(2, expense, '2026-12')).toBeNull();
  });

  it('compares matching elapsed days and excludes future-dated entries from current variation', () => {
    transaction('2026-11-05', 20); transaction('2026-11-20', 80);
    transaction('2026-12-05', 30); transaction('2026-12-20', 200);
    const full = Comparison.compare(1, '2026-12', 'full', '2026-12-10');
    const elapsed = Comparison.compare(1, '2026-12', 'elapsed', '2026-12-10');
    expect(full.rows[0]).toMatchObject({ actual: 60, previous: 200 });
    expect(elapsed.rows[0]).toMatchObject({ actual: 60, previous: 40 });
    expect(elapsed.previousEnd).toBe('2026-11-10');
  });

  it('marks future months and normalizes same-day mode outside the current month', () => {
    expect(Comparison.compare(1, '2027-01', 'elapsed', '2026-12-10')).toMatchObject({ isFuture: true, isCurrent: false, mode: 'full', previousEnd: '2026-12-31' });
    expect(Comparison.compare(1, '2026-11', 'elapsed', '2026-12-10')).toMatchObject({ isFuture: false, isCurrent: false, mode: 'full' });
    expect(Comparison.compare(1, '2026-12', 'elapsed', '2026-12-10')).toMatchObject({ isFuture: false, isCurrent: true, mode: 'elapsed' });
  });

  it('compares an arbitrary month or single day and matches its transaction details', () => {
    transaction('2026-09-04', 10); transaction('2026-09-05', 25); transaction('2026-10-01', 40);
    transaction('2026-12-05', 50);
    const single = Comparison.compare(1, '2026-12', 'full', '2026-12-10', { start: '2026-09-05', end: '2026-09-05' });
    expect(single).toMatchObject({ previousMonth: '2026-09', previousStart: '2026-09-05', previousEnd: '2026-09-05' });
    expect(single.rows.find(row => row.categoryId === expense)).toMatchObject({ actual: 100, previous: 50, difference: 50 });
    const activity = BudgetService.getMonthActivity(1, '2026-09', expense, '2026-09-05', '2026-09-05');
    expect(activity).toHaveLength(1);
    expect(activity[0]?.amount).toBe(50);
    const span = Comparison.compare(1, '2026-12', 'full', '2026-12-10', { start: '2026-09-05', end: '2026-10-01' });
    expect(span.rows.find(row => row.categoryId === expense)?.previous).toBe(130);
    expect(BudgetService.getMonthActivity(1, '2026-09', expense, '2026-10-01', '2026-09-05').reduce((sum, row) => sum + row.amount, 0)).toBe(130);
  });

  it('handles year boundaries, leap years and shorter months', () => {
    expect(Comparison.compare(1, '2027-01').previousMonth).toBe('2026-12');
    expect(Comparison.compare(1, '2024-03', 'elapsed', '2024-03-31').previousEnd).toBe('2024-02-29');
    expect(Comparison.compare(1, '2025-03', 'elapsed', '2025-03-31').previousEnd).toBe('2025-02-28');
    expect(Comparison.compare(1, '2026-11', 'elapsed', '2026-12-10').currentEnd).toBe('2026-11-30');
    expect(Comparison.history(1, expense, '2027-01')?.map(row => row.month)).toEqual(['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01']);
    vi.stubEnv('TZ', 'America/Mexico_City');
    expect(calendarToday(new Date('2026-12-01T02:00:00Z'))).toBe('2026-11-30');
  });

  it('requires both thresholds and a nonzero baseline, deduplicates and clears corrected alerts', () => {
    transaction('2026-11-01', 50);
    const current = transaction('2026-12-01', 65);
    const rule = { categoryId: expense, enabled: true, percentThreshold: 20, minimumDifference: 40 };
    expect(AlertService.evaluateBudgetChanges(1, '2026-12-10')).toEqual([]);
    Comparison.saveRule(1, rule);
    expect(AlertService.evaluateBudgetChanges(1, '2026-12-10')).toEqual([]);
    Comparison.saveRule(1, { ...rule, minimumDifference: 20 });
    expect(AlertService.evaluateBudgetChanges(1, '2026-12-10')).toHaveLength(1);
    const alert = AlertService.list(1)[0]!;
    AlertService.markAsRead(alert.id, 1);
    expect(AlertService.evaluateBudgetChanges(1, '2026-12-10')).toEqual([]);
    expect(AlertService.list(1)[0]?.isRead).toBe(true);
    sqlite.prepare('UPDATE transactions SET amount=80 WHERE id=?').run(current.id);
    AlertService.evaluateBudgetChanges(1, '2026-12-10');
    expect(AlertService.list(1)[0]?.data).toMatchObject({ actual: 160, difference: 60 });
    sqlite.prepare('DELETE FROM transactions WHERE id=?').run(current.id);
    AlertService.evaluateBudgetChanges(1, '2026-12-10');
    expect(AlertService.list(1)).toHaveLength(0);
  });

  it('checks completed months without producing historical floods and removes disabled rules alerts', () => {
    transaction('2026-09-01', 10); transaction('2026-10-01', 50); transaction('2026-11-01', 100);
    const rule = { categoryId: expense, enabled: true, percentThreshold: 20, minimumDifference: 10 };
    Comparison.saveRule(1, rule);
    AlertService.evaluateBudgetChanges(1, '2026-12-10');
    expect(AlertService.list(1)).toHaveLength(1);
    expect(AlertService.list(1)[0]?.data).toMatchObject({ month: '2026-11', inProgress: false });
    Comparison.saveRule(1, { ...rule, enabled: false });
    AlertService.evaluateBudgetChanges(1, '2026-12-10');
    expect(AlertService.list(1)).toHaveLength(0);
    expect(Comparison.saveRule(1, { ...rule, categoryId: income })).toBe(false);
    expect(Comparison.saveRule(2, rule)).toBe(false);
    expect(Comparison.rules(2)).toEqual([]);
  });

  it('validates dates, thresholds and ownership through HTTP', async () => {
    const app = Fastify();
    app.addHook('onRequest', async request => { Object.assign(request, { user: { userId: 1 } }); });
    app.setErrorHandler((error, _request, reply) => reply.code(error instanceof ZodError ? 400 : 500).send({ error: error.message }));
    await app.register(budgetRoutes, { prefix: '/budgets' });
    try {
      for (const range of ['from=2026-02-30&until=2026-03-01', 'from=2026-12-10&until=2026-12-01', 'from=2026-01-01', 'from=2024-01-01&until=2026-12-31']) expect((await app.inject('/budgets/comparison?month=2026-12&' + range)).statusCode).toBe(400);
      expect((await app.inject('/budgets/comparison?month=2026-12&from=2026-09-05&until=2026-09-05')).statusCode).toBe(200);
      expect((await app.inject('/budgets/comparison?month=2026-13')).statusCode).toBe(400);
      expect((await app.inject(`/budgets/comparison/history?month=2026-12&categoryId=${other}`)).statusCode).toBe(404);
      for (const payload of [
        { categoryId: expense, enabled: true, percentThreshold: 0, minimumDifference: 10 },
        { categoryId: other, enabled: true, percentThreshold: 20, minimumDifference: 10 },
        { categoryId: income, enabled: true, percentThreshold: 20, minimumDifference: 10 },
      ]) expect((await app.inject({ method: 'PUT', url: '/budgets/comparison/rules', payload })).statusCode).toBe(400);
      const response = await app.inject({ method: 'PUT', url: '/budgets/comparison/rules', payload: { categoryId: expense, enabled: true, percentThreshold: 20, minimumDifference: 10 } });
      expect(response.statusCode).toBe(200);
      expect((await app.inject('/budgets/comparison/rules')).json().data).toHaveLength(1);
      expect((await app.inject('/budgets/overview/activity?month=2026-12&until=2027-01-01')).statusCode).toBe(400);
    } finally { await app.close(); }
  });
});
