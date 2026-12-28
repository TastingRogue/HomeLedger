import { expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TransactionType } from '@homeledger/shared';
import { closeDatabase, getDb, initializeDatabase } from '../db/connection.js';
import { accounts, categories, users } from '../db/schema.js';
import { ReportService } from './report.service.js';
import { TransactionService } from './transaction.service.js';
import { AccountService } from './account.service.js';

it('keeps dashboard and history aligned after closing a foreign account (#58)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'homeledger-currency-'));
  vi.stubEnv('DATA_DIR', dir);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 10, 12));
  try {
    initializeDatabase();
    const db = getDb();
    const timestamps = { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const { id: userId } = db.insert(users).values({
      email: 'currency@example.com', passwordHash: 'unused', name: 'Test', ...timestamps,
    }).returning().get();
    const { id: categoryId } = db.insert(categories).values({
      userId, name: 'Income', createdAt: timestamps.createdAt,
    }).returning().get();
    function add(name: string, currency: string, exchangeRate: number, amount: number, day = '01') {
      const { id: accountId } = db.insert(accounts).values({
        userId, name, type: 'Débito', currency, exchangeRate, initialBalance: 0, ...timestamps,
      }).returning().get();
      TransactionService.create(userId, { accountId, categoryId, type: TransactionType.Ingreso,
        name, amount, date: '2026-12-' + day + 'T12:00:00' });
      return accountId;
    }
    add('Local', 'GBP', 1, 1583.16);
    add('Travel', 'EUR', 0.835, 1652.85);
    const closed = add('Old', 'EUR', 0.835, 43.27, '10');
    add('Future', 'GBP', 1, 100, '11');
    for (const active of [true, false]) {
      if (!active) await AccountService.deactivate(closed, userId);
      const dashboard = await ReportService.getDashboard(userId);
      const history = TransactionService.list(userId, { summary: true, endDate: '2026-12-10' });
      expect(dashboard.monthlySummary.totalIncome).toBe(2999.42);
      expect(history.monthlyTotals?.[0]?.amount).toBeCloseTo(2999.42);
      expect(history.items.reduce((sum, tx) => sum + tx.amount * tx.accountExchangeRate, 0)).toBeCloseTo(2999.42);
      expect(history.items.reduce((sum, tx) => sum + tx.amount, 0)).toBeCloseTo(3279.28);
    }
  } finally {
    closeDatabase();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true });
  }
});
