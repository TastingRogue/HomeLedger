import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { eq } from 'drizzle-orm';
import { BudgetService, BudgetError } from './budget.service.js';
import { BudgetPeriod } from '@homeledger/shared';
import { getDb, getSqlite, closeDatabase } from '../db/connection.js';
import { users, categories, accounts, budgets, budgetCategories, transactions, transactionSplits, tags, transactionTags, alerts } from '../db/schema.js';
import fs from 'node:fs';
import path from 'node:path';

process.env['DATA_DIR'] = './data/test-budget';

describe('BudgetService', () => {
  let userId: number;
  let categoryId1: number;
  let categoryId2: number;

  beforeAll(() => {
    const sqlite = getSqlite();
    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS users (
        avatar TEXT,
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        disabled INTEGER NOT NULL DEFAULT 0,
        totp_secret TEXT,
        totp_enabled INTEGER NOT NULL DEFAULT 0,
        totp_backup_codes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users(email);

      CREATE TABLE IF NOT EXISTS categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        key TEXT,
        name TEXT NOT NULL,
        icon TEXT,
        color TEXT,
        type TEXT NOT NULL DEFAULT 'Ambos',
        is_system INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS categories_user_id_idx ON categories(user_id);

      CREATE TABLE IF NOT EXISTS accounts (rate_mode TEXT NOT NULL DEFAULT 'custom',
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        bank TEXT,
        initial_balance REAL NOT NULL DEFAULT 0,
        balance_limit REAL,
        credit_limit REAL,
        statement_day INTEGER,
        payment_due_day INTEGER,
        apr REAL,
        minimum_payment REAL,
        status TEXT NOT NULL DEFAULT 'Activo',
        currency TEXT NOT NULL DEFAULT 'MXN',
        exchange_rate REAL NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS accounts_user_id_idx ON accounts(user_id);

      CREATE TABLE IF NOT EXISTS transactions (fx_rate REAL, fx_source TEXT,
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
        subcategory_id INTEGER,
        name TEXT NOT NULL,
        amount REAL NOT NULL,
        type TEXT NOT NULL,
        date TEXT NOT NULL,
        notes TEXT,
        merchant TEXT,
        subtype TEXT,
        reconciled INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'posted',
        external_id TEXT,
        attachment_id INTEGER,
        import_id INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS transactions_user_id_idx ON transactions(user_id);
      CREATE INDEX IF NOT EXISTS transactions_account_id_idx ON transactions(account_id);
      CREATE INDEX IF NOT EXISTS transactions_category_id_idx ON transactions(category_id);
      CREATE INDEX IF NOT EXISTS transactions_date_idx ON transactions(date);
      CREATE INDEX IF NOT EXISTS transactions_user_id_date_idx ON transactions(user_id, date);
      CREATE INDEX IF NOT EXISTS transactions_user_id_type_idx ON transactions(user_id, type);

      CREATE TABLE IF NOT EXISTS transaction_splits (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
        category_id INTEGER NOT NULL REFERENCES categories(id),
        amount REAL NOT NULL,
        note TEXT
      );

      CREATE TABLE IF NOT EXISTS budgets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        period TEXT NOT NULL,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        rollover_enabled INTEGER NOT NULL DEFAULT 0,
        alert_threshold REAL NOT NULL DEFAULT 80,
        expected_income REAL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS budgets_user_id_idx ON budgets(user_id);
      CREATE INDEX IF NOT EXISTS budgets_user_id_period_idx ON budgets(user_id, period);

      CREATE TABLE IF NOT EXISTS budget_categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        budget_id INTEGER NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
        category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
        allocated REAL NOT NULL,
        rollover REAL NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS budget_categories_budget_id_idx ON budget_categories(budget_id);
      CREATE INDEX IF NOT EXISTS budget_categories_category_id_idx ON budget_categories(category_id);

      CREATE TABLE IF NOT EXISTS tags (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        color TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS transaction_tags (
        transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
        tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        PRIMARY KEY (transaction_id, tag_id)
      );
      CREATE TABLE IF NOT EXISTS budget_tags (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        budget_id INTEGER NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
        tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE RESTRICT,
        allocated REAL NOT NULL,
        rollover REAL NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS budget_tags_budget_id_idx ON budget_tags(budget_id);
      CREATE INDEX IF NOT EXISTS budget_tags_tag_id_idx ON budget_tags(tag_id);

      CREATE TABLE IF NOT EXISTS alerts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        severity TEXT NOT NULL,
        data TEXT,
        is_read INTEGER NOT NULL DEFAULT 0,
        hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS alerts_hash_unique ON alerts(hash);
      CREATE INDEX IF NOT EXISTS alerts_user_id_idx ON alerts(user_id);
      CREATE INDEX IF NOT EXISTS alerts_user_id_is_read_idx ON alerts(user_id, is_read);
    `);
  });

  beforeEach(() => {
    const db = getDb();
    db.delete(alerts).run();
    db.delete(transactions).run();
    db.delete(budgetCategories).run();
    db.delete(budgets).run();
    db.delete(accounts).run();
    db.delete(categories).run();
    db.delete(users).run();

    const now = new Date().toISOString();
    const user = db
      .insert(users)
      .values({
        email: 'test@test.com',
        passwordHash: 'hashed',
        name: 'Test User',
        role: 'user',
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();
    userId = user.id;

    const cat1 = db
      .insert(categories)
      .values({ userId, name: 'Comida', isSystem: true, createdAt: now })
      .returning()
      .get();
    categoryId1 = cat1.id;

    const cat2 = db
      .insert(categories)
      .values({ userId, name: 'Transporte', isSystem: true, createdAt: now })
      .returning()
      .get();
    categoryId2 = cat2.id;
  });

  it('combines monthly plans with income allocations and counts actual expenses once', () => {
    const db = getDb(); const now = new Date().toISOString();
    const income = db.insert(categories).values({ userId, name: 'Pension', type: 'Ingreso', createdAt: now }).returning().get();
    const account = db.insert(accounts).values({ userId, name: 'EUR', type: 'Débito', initialBalance: 0, currency: 'EUR', exchangeRate: 2, createdAt: now, updatedAt: now }).returning().get();
    for (const name of ['Plan A', 'Plan B']) BudgetService.create(userId, { name, period: 'Mensual' as any, startDate: '2026-12-01', categories: [{ categoryId: categoryId1, allocated: 100 }, { categoryId: income.id, allocated: 500 }], rolloverEnabled: false, alertThreshold: 80 });
    db.insert(transactions).values([{ userId, accountId: account.id, categoryId: categoryId1, name: 'Food', amount: 20, type: 'Gasto' as const, date: '2026-12-02', createdAt: now, updatedAt: now }, { userId, accountId: account.id, categoryId: income.id, name: 'Pension', amount: 400, type: 'Ingreso' as const, date: '2026-12-02', createdAt: now, updatedAt: now }]).run();
    const result = BudgetService.getMonthOverview(userId, '2026-12');
    expect(result.totalAllocated).toBe(200);
    expect(result.expectedIncome).toBe(1000);
    expect(result.totalSpent).toBe(40);
    expect(result.totalIncome).toBe(800);
    expect(result.categories.find(row => row.categoryId === income.id)?.spent).toBe(800);
    expect(result.categories.find(row => row.categoryId === categoryId2)?.allocated).toBe(0);
    expect(BudgetService.getMonthActivity(userId, '2026-12', income.id)[0]?.amount).toBe(800);
    expect(BudgetService.getMonthOverview(userId + 1, '2026-12').totalSpent).toBe(0);
  });

  afterAll(() => {
    closeDatabase();
    // Best-effort cleanup. On Windows the DB file can stay briefly locked after
    // closeDatabase() (or be reopened by another suite sharing the connection
    // singleton), so a hard unlink/rmdir would throw EBUSY/ENOTEMPTY and fail the
    // suite over harmless leftover temp files. rmSync recursive+force + try/catch
    // makes teardown robust without masking real test failures.
    try {
      const dir = path.resolve('./data/test-budget');
      fs.rmSync(dir, { recursive: true, force: true });
    } catch { /* leftover temp DB files are harmless */ }
  });

  describe('create()', () => {
    it('should create a budget with category allocations', () => {
      const result = BudgetService.create(userId, {
        name: 'Presupuesto Enero',
        period: 'Mensual' as any,
        startDate: '2025-01-01',
        categories: [
          { categoryId: categoryId1, allocated: 5000 },
          { categoryId: categoryId2, allocated: 3000 },
        ],
        rolloverEnabled: false,
        alertThreshold: 80,
      });

      expect(result.id).toBeDefined();
      expect(result.name).toBe('Presupuesto Enero');
      expect(result.period).toBe('Mensual');
      expect(result.startDate).toBe('2025-01-01');
      expect(result.endDate).toBeDefined();
      expect(result.totalAllocated).toBe(8000);
      expect(result.totalSpent).toBe(0);
      expect(result.categories).toHaveLength(2);
      expect(result.categories[0]!.allocated).toBe(5000);
      expect(result.categories[0]!.remaining).toBe(5000);
      expect(result.categories[1]!.allocated).toBe(3000);
    });

    it('should create a weekly budget with correct end date', () => {
      const result = BudgetService.create(userId, {
        name: 'Presupuesto Semanal',
        period: 'Semanal' as any,
        startDate: '2025-01-06',
        categories: [
          { categoryId: categoryId1, allocated: 1000 },
        ],
        rolloverEnabled: false,
        alertThreshold: 80,
      });

      expect(result.endDate).toBe('2025-01-12');
    });

    it('should throw error for invalid period', () => {
      expect(() =>
        BudgetService.create(userId, {
          name: 'Invalid',
          period: 'InvalidPeriod' as any,
          startDate: '2025-01-01',
          categories: [{ categoryId: categoryId1, allocated: 1000 }],
          rolloverEnabled: false,
          alertThreshold: 80,
        })
      ).toThrow(BudgetError);
    });

    it('should throw error for non-existent category', () => {
      expect(() =>
        BudgetService.create(userId, {
          name: 'Budget',
          period: 'Mensual' as any,
          startDate: '2025-01-01',
          categories: [{ categoryId: 99999, allocated: 1000 }],
          rolloverEnabled: false,
          alertThreshold: 80,
        })
      ).toThrow(BudgetError);
    });
  });

  describe('monthly tracking (#30)', () => {
    it('selects historical months and preserves income forecasts when updating allocations', () => {
      const first = BudgetService.create(userId, { name: 'November', period: BudgetPeriod.Mensual,
        startDate: '2026-11-01', expectedIncome: 4200, categories: [{ categoryId: categoryId1, allocated: 200 }], tags: [], rolloverEnabled: false, alertThreshold: 80 });
      BudgetService.create(userId, { name: 'December', period: BudgetPeriod.Mensual,
        startDate: '2026-12-01', categories: [{ categoryId: categoryId1, allocated: 300 }], tags: [], rolloverEnabled: false, alertThreshold: 80 });
      expect(BudgetService.getCurrent(userId, '2026-11').map(row => row.name)).toEqual(['November']);
      expect(BudgetService.getCurrent(userId, '2027-01')).toEqual([]);
      const updated = BudgetService.update(first.id, userId, { categories: [{ categoryId: categoryId1, allocated: 250 }] });
      expect(updated?.expectedIncome).toBe(4200);
      expect(updated?.totalAllocated).toBe(250);
      expect(BudgetService.update(first.id, userId, { expectedIncome: null })?.expectedIncome).toBeNull();
      expect(BudgetService.update(first.id, userId, { period: BudgetPeriod.Semanal })?.endDate).toBe('2026-11-07');
      expect(() => BudgetService.getActivity(first.id, userId + 100)).toThrow('Presupuesto no encontrado');
    });

    it('counts tagged split expenses once, includes the last day and converts to base currency', () => {
      const db = getDb(); const now = new Date().toISOString();
      const account = db.insert(accounts).values({ userId, name: 'Foreign account', type: 'Efectivo', currency: 'USD', exchangeRate: 2, createdAt: now, updatedAt: now }).returning().get();
      const tag = db.insert(tags).values({ userId, name: 'Shared', createdAt: now }).returning().get();
      const tx = db.insert(transactions).values({ userId, accountId: account.id, categoryId: categoryId1, name: 'Split purchase', amount: 100, type: 'Gasto', date: '2026-12-31T18:30:00.000Z', createdAt: now, updatedAt: now }).returning().get();
      db.insert(transactionSplits).values([{ transactionId: tx.id, categoryId: categoryId1, amount: 40 }, { transactionId: tx.id, categoryId: categoryId2, amount: 60 }]).run();
      db.insert(transactionTags).values({ transactionId: tx.id, tagId: tag.id }).run();
      db.insert(transactions).values([
        { userId, accountId: account.id, categoryId: categoryId1, name: 'Income', amount: 500, type: 'Ingreso', date: '2026-12-31T20:00:00.000Z', createdAt: now, updatedAt: now },
        { userId, accountId: account.id, categoryId: categoryId1, name: 'Outside', amount: 999, type: 'Gasto', date: '2027-01-01', createdAt: now, updatedAt: now }
      ]).run();
      const b = BudgetService.create(userId, { name: 'December', period: BudgetPeriod.Mensual, startDate: '2026-12-01', categories: [{ categoryId: categoryId1, allocated: 100 }], tags: [{ tagId: tag.id, allocated: 200 }], rolloverEnabled: true, alertThreshold: 80 });
      db.update(budgetCategories).set({ rollover: 50 }).where(eq(budgetCategories.budgetId, b.id)).run();
      const detail = BudgetService.getById(b.id, userId)!;
      expect(detail.totalSpent).toBe(200);
      expect(detail.totalIncome).toBe(1000);
      expect(detail.totalExpenses).toBe(200);
      expect(detail.categories[0]?.spent).toBe(80);
      expect(detail.tags[0]?.spent).toBe(200);
      expect(BudgetService.getActivity(b.id, userId, categoryId1).map(row => row.amount)).toEqual([80]);
      expect(BudgetService.getActivity(b.id, userId, undefined, tag.id).reduce((sum, row) => sum + row.amount, 0)).toBe(200);
      expect(BudgetService.getSummary(userId, b.id)).toMatchObject({ totalSpent: 200, totalRemaining: 150 });
      expect(detail.percentUsed).toBe(57.14);
    });
  });

  describe('getCurrent()', () => {
    it('should return active budgets with spent calculated from transactions', () => {
      const db = getDb();
      const now = new Date().toISOString();
      const today = new Date().toISOString().split('T')[0]!;

      // Create a budget that covers today
      const startDate = new Date();
      startDate.setDate(1);

      const budget = BudgetService.create(userId, {
        name: 'Presupuesto Actual',
        period: 'Mensual' as any,
        startDate: startDate.toISOString().split('T')[0]!,
        categories: [
          { categoryId: categoryId1, allocated: 5000 },
          { categoryId: categoryId2, allocated: 2000 },
        ],
        rolloverEnabled: false,
        alertThreshold: 80,
      });

      // Create an account for transactions
      const account = db
        .insert(accounts)
        .values({
          userId,
          name: 'Cuenta Test',
          type: 'D�bito',
          initialBalance: 50000,
          status: 'Activo',
          currency: 'MXN',
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get();

      // Insert a Gasto transaction for category 1
      db.insert(transactions).values({
        userId,
        accountId: account.id,
        categoryId: categoryId1,
        name: 'Almuerzo',
        amount: 150,
        type: 'Gasto',
        date: today,
        createdAt: now,
        updatedAt: now,
      }).run();

      const result = BudgetService.getCurrent(userId);
      expect(result.length).toBeGreaterThanOrEqual(1);

      const activeBudget = result.find(b => b.id === budget.id);
      expect(activeBudget).toBeDefined();
      expect(activeBudget!.totalAllocated).toBe(7000);

      const comidaCat = activeBudget!.categories.find(c => c.categoryId === categoryId1);
      expect(comidaCat!.spent).toBe(150);
      expect(comidaCat!.remaining).toBe(4850);
    });

    it('should return empty array when no active budgets exist', () => {
      const result = BudgetService.getCurrent(userId);
      expect(result).toHaveLength(0);
    });
  });

  describe('getSummary()', () => {
    it('counts income once across overlapping budgets, retaining distinct payments and currency conversion', () => {
      const db = getDb();
      const now = new Date().toISOString();
      const today = now.slice(0, 10);
      const account = db.insert(accounts).values({
        userId, name: 'Converted income', type: 'Efectivo', currency: 'USD',
        exchangeRate: 2, createdAt: now, updatedAt: now,
      }).returning().get();
      const payment = {
        userId, accountId: account.id, categoryId: categoryId1,
        name: 'Income payment', amount: 50, type: 'Ingreso', date: today,
        createdAt: now, updatedAt: now,
      };
      db.insert(transactions).values([
        payment, { ...payment, name: 'Separate payment of the same amount' },
        { ...payment, amount: 1000, date: '2000-01-01' },
        { ...payment, amount: 20, type: 'Gasto' },
      ]).run();
      expect(BudgetService.getSummary(userId).totalIncome).toBe(0);
      const first = BudgetService.create(userId, {
        name: 'First overlapping budget', period: BudgetPeriod.Mensual,
        startDate: today, categories: [{ categoryId: categoryId1, allocated: 100 }],
        rolloverEnabled: false, alertThreshold: 80,
      });
      BudgetService.create(userId, {
        name: 'Second overlapping budget', period: BudgetPeriod.Mensual,
        startDate: today, categories: [{ categoryId: categoryId2, allocated: 200 }],
        rolloverEnabled: false, alertThreshold: 80,
      });
      expect(BudgetService.getSummary(userId).totalIncome).toBe(200);
      expect(BudgetService.getSummary(userId).unassigned).toBe(-100);
      expect(BudgetService.getSummary(userId, first.id).totalIncome).toBe(200);
    });

    it('should return total allocated vs total spent for a specific budget', () => {
      const db = getDb();
      const now = new Date().toISOString();
      const today = new Date().toISOString().split('T')[0]!;

      const startDate = new Date();
      startDate.setDate(1);

      const budget = BudgetService.create(userId, {
        name: 'Presupuesto Summary',
        period: 'Mensual' as any,
        startDate: startDate.toISOString().split('T')[0]!,
        categories: [
          { categoryId: categoryId1, allocated: 3000 },
          { categoryId: categoryId2, allocated: 2000 },
        ],
        rolloverEnabled: false,
        alertThreshold: 80,
      });

      // Create an account
      const account = db
        .insert(accounts)
        .values({
          userId,
          name: 'Cuenta Summary',
          type: 'D�bito',
          initialBalance: 50000,
          status: 'Activo',
          currency: 'MXN',
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get();

      // Insert transactions
      db.insert(transactions).values({
        userId,
        accountId: account.id,
        categoryId: categoryId1,
        name: 'Gasto Comida',
        amount: 1000,
        type: 'Gasto',
        date: today,
        createdAt: now,
        updatedAt: now,
      }).run();

      db.insert(transactions).values({
        userId,
        accountId: account.id,
        categoryId: categoryId2,
        name: 'Gasto Transporte',
        amount: 500,
        type: 'Gasto',
        date: today,
        createdAt: now,
        updatedAt: now,
      }).run();

      const summary = BudgetService.getSummary(userId, budget.id);

      expect(summary.totalAllocated).toBe(5000);
      expect(summary.totalSpent).toBe(1500);
      expect(summary.totalRemaining).toBe(3500);
      expect(summary.percentUsed).toBe(30);
    });

    it('should throw error for non-existent budget', () => {
      expect(() =>
        BudgetService.getSummary(userId, 99999)
      ).toThrow(BudgetError);
    });
  });

  describe('processRollover()', () => {
    it('should carry over unused amounts to the next period budget', () => {
      const db = getDb();
      const now = new Date().toISOString();

      // Create first budget (January)
      const budget1 = BudgetService.create(userId, {
        name: 'Enero',
        period: 'Mensual' as any,
        startDate: '2025-01-01',
        categories: [
          { categoryId: categoryId1, allocated: 5000 },
          { categoryId: categoryId2, allocated: 3000 },
        ],
        rolloverEnabled: true,
        alertThreshold: 80,
      });

      // Create next period budget (February)
      const budget2 = BudgetService.create(userId, {
        name: 'Febrero',
        period: 'Mensual' as any,
        startDate: '2025-02-01',
        categories: [
          { categoryId: categoryId1, allocated: 5000 },
          { categoryId: categoryId2, allocated: 3000 },
        ],
        rolloverEnabled: true,
        alertThreshold: 80,
      });

      // Add some spending to budget1 period (only 2000 of 5000 in Comida)
      const account = db
        .insert(accounts)
        .values({
          userId,
          name: 'Cuenta Rollover',
          type: 'D�bito',
          initialBalance: 50000,
          status: 'Activo',
          currency: 'MXN',
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get();

      db.insert(transactions).values({
        userId,
        accountId: account.id,
        categoryId: categoryId1,
        name: 'Gasto Enero',
        amount: 2000,
        type: 'Gasto',
        date: '2025-01-15',
        createdAt: now,
        updatedAt: now,
      }).run();

      // Process rollover for budget1
      BudgetService.processRollover(budget1.id);

      // Check that the next budget's categories have the rollover
      const nextBudgetCats = db
        .select()
        .from(budgetCategories)
        .where(eq(budgetCategories.budgetId, budget2.id))
        .all();

      const comidaCat = nextBudgetCats.find(c => c.categoryId === categoryId1);
      const transporteCat = nextBudgetCats.find(c => c.categoryId === categoryId2);

      // Comida: allocated 5000, spent 2000, unused 3000 ? rollover 3000
      expect(comidaCat!.rollover).toBe(3000);
      // Transporte: allocated 3000, spent 0, unused 3000 ? rollover 3000
      expect(transporteCat!.rollover).toBe(3000);
    });

    it('should throw error for non-existent budget', () => {
      expect(() =>
        BudgetService.processRollover(99999)
      ).toThrow(BudgetError);
    });

    it('should throw error when no next period budget exists', () => {
      const budget = BudgetService.create(userId, {
        name: 'Solo',
        period: 'Mensual' as any,
        startDate: '2030-01-01',
        categories: [
          { categoryId: categoryId1, allocated: 5000 },
        ],
        rolloverEnabled: true,
        alertThreshold: 80,
      });

      expect(() =>
        BudgetService.processRollover(budget.id)
      ).toThrow('No se encontr');
    });
  });

  describe('evaluateAlerts()', () => {
    it('should generate threshold alert when spent exceeds alertThreshold %', () => {
      const db = getDb();
      const now = new Date().toISOString();
      const today = new Date().toISOString().split('T')[0]!;

      const startDate = new Date();
      startDate.setDate(1);

      BudgetService.create(userId, {
        name: 'Presupuesto Alertas',
        period: 'Mensual' as any,
        startDate: startDate.toISOString().split('T')[0]!,
        categories: [
          { categoryId: categoryId1, allocated: 1000 },
        ],
        rolloverEnabled: false,
        alertThreshold: 80,
      });

      // Create an account
      const account = db
        .insert(accounts)
        .values({
          userId,
          name: 'Cuenta Alertas',
          type: 'D�bito',
          initialBalance: 50000,
          status: 'Activo',
          currency: 'MXN',
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get();

      // Spend 850 of 1000 (85% > 80% threshold)
      db.insert(transactions).values({
        userId,
        accountId: account.id,
        categoryId: categoryId1,
        name: 'Gasto Alto',
        amount: 850,
        type: 'Gasto',
        date: today,
        createdAt: now,
        updatedAt: now,
      }).run();

      const alertsResult = BudgetService.evaluateAlerts(userId);

      expect(alertsResult.length).toBeGreaterThanOrEqual(1);
      const thresholdAlert = alertsResult.find(a => a.alertType === 'threshold');
      expect(thresholdAlert).toBeDefined();
      expect(thresholdAlert!.percentUsed).toBe(85);
    });

    it('should generate exceeded alert when spent exceeds 100%', () => {
      const db = getDb();
      const now = new Date().toISOString();
      const today = new Date().toISOString().split('T')[0]!;

      const startDate = new Date();
      startDate.setDate(1);

      BudgetService.create(userId, {
        name: 'Presupuesto Excedido',
        period: 'Mensual' as any,
        startDate: startDate.toISOString().split('T')[0]!,
        categories: [
          { categoryId: categoryId1, allocated: 1000 },
        ],
        rolloverEnabled: false,
        alertThreshold: 80,
      });

      // Create an account
      const account = db
        .insert(accounts)
        .values({
          userId,
          name: 'Cuenta Excedida',
          type: 'D�bito',
          initialBalance: 50000,
          status: 'Activo',
          currency: 'MXN',
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get();

      // Spend 1200 of 1000 (120% > 100%)
      db.insert(transactions).values({
        userId,
        accountId: account.id,
        categoryId: categoryId1,
        name: 'Gasto Excesivo',
        amount: 1200,
        type: 'Gasto',
        date: today,
        createdAt: now,
        updatedAt: now,
      }).run();

      const alertsResult = BudgetService.evaluateAlerts(userId);

      expect(alertsResult.length).toBeGreaterThanOrEqual(1);
      const exceededAlert = alertsResult.find(a => a.alertType === 'exceeded');
      expect(exceededAlert).toBeDefined();
      expect(exceededAlert!.percentUsed).toBe(120);
    });

    it('should not generate alerts when spending is below threshold', () => {
      const db = getDb();
      const now = new Date().toISOString();
      const today = new Date().toISOString().split('T')[0]!;

      const startDate = new Date();
      startDate.setDate(1);

      BudgetService.create(userId, {
        name: 'Presupuesto Sin Alertas',
        period: 'Mensual' as any,
        startDate: startDate.toISOString().split('T')[0]!,
        categories: [
          { categoryId: categoryId1, allocated: 5000 },
        ],
        rolloverEnabled: false,
        alertThreshold: 80,
      });

      // Create an account
      const account = db
        .insert(accounts)
        .values({
          userId,
          name: 'Cuenta Baja',
          type: 'D�bito',
          initialBalance: 50000,
          status: 'Activo',
          currency: 'MXN',
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get();

      // Spend only 500 of 5000 (10% < 80%)
      db.insert(transactions).values({
        userId,
        accountId: account.id,
        categoryId: categoryId1,
        name: 'Gasto Peque?o',
        amount: 500,
        type: 'Gasto',
        date: today,
        createdAt: now,
        updatedAt: now,
      }).run();

      const alertsResult = BudgetService.evaluateAlerts(userId);
      expect(alertsResult).toHaveLength(0);
    });

    it('should deduplicate alerts (no duplicates on repeated calls)', () => {
      const db = getDb();
      const now = new Date().toISOString();
      const today = new Date().toISOString().split('T')[0]!;

      const startDate = new Date();
      startDate.setDate(1);

      BudgetService.create(userId, {
        name: 'Presupuesto Dedup',
        period: 'Mensual' as any,
        startDate: startDate.toISOString().split('T')[0]!,
        categories: [
          { categoryId: categoryId1, allocated: 1000 },
        ],
        rolloverEnabled: false,
        alertThreshold: 80,
      });

      const account = db
        .insert(accounts)
        .values({
          userId,
          name: 'Cuenta Dedup',
          type: 'D�bito',
          initialBalance: 50000,
          status: 'Activo',
          currency: 'MXN',
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get();

      db.insert(transactions).values({
        userId,
        accountId: account.id,
        categoryId: categoryId1,
        name: 'Gasto Dedup',
        amount: 1100,
        type: 'Gasto',
        date: today,
        createdAt: now,
        updatedAt: now,
      }).run();

      // Call evaluateAlerts twice
      BudgetService.evaluateAlerts(userId);
      BudgetService.evaluateAlerts(userId);

      // Should only have 1 alert per budget+category combination, not duplicated
      const allAlerts = db.select().from(alerts).all();
      const budgetAlerts = allAlerts.filter(
        a => a.type === 'PresupuestoExcedido'
      );
      expect(budgetAlerts.length).toBe(1);
    });
  });

  describe('calculateEndDate()', () => {
    it('should calculate weekly end date as +6 days', () => {
      const end = BudgetService.calculateEndDate('2025-01-06', 'weekly');
      expect(end).toBe('2025-01-12');
    });

    it('should calculate monthly end date', () => {
      const end = BudgetService.calculateEndDate('2025-01-01', 'monthly');
      expect(end).toBe('2025-01-31');
    });

    it('should handle month-end clamping for monthly budgets', () => {
      expect(BudgetService.calculateEndDate('2025-01-31', 'monthly')).toBe('2025-02-27');
      expect(BudgetService.calculateEndDate('2024-01-31', 'monthly')).toBe('2024-02-28');
      expect(BudgetService.calculateEndDate('2026-12-01', 'monthly')).toBe('2026-12-31');
      expect(BudgetService.calculateEndDate('2026-12-28', 'weekly')).toBe('2027-01-03');
    });
  });

  describe('getById()', () => {
    it('should return a budget by id with progress', () => {
      const budget = BudgetService.create(userId, {
        name: 'Budget Find',
        period: 'Mensual' as any,
        startDate: '2025-03-01',
        categories: [
          { categoryId: categoryId1, allocated: 4000 },
        ],
        rolloverEnabled: false,
        alertThreshold: 80,
      });

      const found = BudgetService.getById(budget.id, userId);
      expect(found).not.toBeNull();
      expect(found!.name).toBe('Budget Find');
      expect(found!.categories).toHaveLength(1);
      expect(found!.categories[0]!.allocated).toBe(4000);
      expect(found!.categories[0]!.spent).toBe(0);
      expect(found!.categories[0]!.remaining).toBe(4000);
    });

    it('should return null for non-existent budget', () => {
      const found = BudgetService.getById(99999, userId);
      expect(found).toBeNull();
    });
  });

  describe('delete()', () => {
    it('should delete a budget', () => {
      const budget = BudgetService.create(userId, {
        name: 'Budget Delete',
        period: 'Mensual' as any,
        startDate: '2025-04-01',
        categories: [
          { categoryId: categoryId1, allocated: 2000 },
        ],
        rolloverEnabled: false,
        alertThreshold: 80,
      });

      BudgetService.delete(budget.id, userId);

      const found = BudgetService.getById(budget.id, userId);
      expect(found).toBeNull();
    });

    it('should throw error for non-existent budget', () => {
      expect(() =>
        BudgetService.delete(99999, userId)
      ).toThrow(BudgetError);
    });
  });

  describe('update()', () => {
    it('should update budget name', () => {
      const budget = BudgetService.create(userId, {
        name: 'Original',
        period: 'Mensual' as any,
        startDate: '2025-05-01',
        categories: [
          { categoryId: categoryId1, allocated: 3000 },
        ],
        rolloverEnabled: false,
        alertThreshold: 80,
      });

      const result = BudgetService.update(budget.id, userId, { name: 'Actualizado' });
      expect(result!.name).toBe('Actualizado');
    });

    it('should update budget categories', () => {
      const budget = BudgetService.create(userId, {
        name: 'Update Cats',
        period: 'Mensual' as any,
        startDate: '2025-06-01',
        categories: [
          { categoryId: categoryId1, allocated: 3000 },
        ],
        rolloverEnabled: false,
        alertThreshold: 80,
      });

      const result = BudgetService.update(budget.id, userId, {
        categories: [
          { categoryId: categoryId1, allocated: 4000 },
          { categoryId: categoryId2, allocated: 2000 },
        ],
      });

      expect(result!.categories).toHaveLength(2);
      expect(result!.totalAllocated).toBe(6000);
    });

    it('should throw error for non-existent budget', () => {
      expect(() =>
        BudgetService.update(99999, userId, { name: 'Nope' })
      ).toThrow(BudgetError);
    });
  });

  describe('list()', () => {
    it('should return all budgets for a user', () => {
      BudgetService.create(userId, {
        name: 'Budget 1',
        period: 'Mensual' as any,
        startDate: '2025-07-01',
        categories: [{ categoryId: categoryId1, allocated: 1000 }],
        rolloverEnabled: false,
        alertThreshold: 80,
      });
      BudgetService.create(userId, {
        name: 'Budget 2',
        period: 'Semanal' as any,
        startDate: '2025-07-07',
        categories: [{ categoryId: categoryId2, allocated: 500 }],
        rolloverEnabled: false,
        alertThreshold: 80,
      });

      const result = BudgetService.list(userId);
      expect(result).toHaveLength(2);
    });

    it('should return empty array when no budgets exist', () => {
      const result = BudgetService.list(userId);
      expect(result).toHaveLength(0);
    });
  });
});
