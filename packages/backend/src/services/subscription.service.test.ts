import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { SubscriptionService, SubscriptionError } from './subscription.service.js';
import { AccountService } from './account.service.js';
import { getDb, getSqlite, closeDatabase } from '../db/connection.js';
import { users, accounts, categories, subscriptions, transactions, transfers } from '../db/schema.js';
import { createSubscriptionSchema, updateSubscriptionSchema } from '../validators/subscription.schema.js';
import { SubscriptionCycle } from '@homeledger/shared';
import { eq } from 'drizzle-orm';
import fs from 'node:fs';
import path from 'node:path';

process.env['DATA_DIR'] = './data/test-subscription';

/** Helper to get today's local date as YYYY-MM-DD */
function getTodayStr(): string {
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Helper to get a future local date as YYYY-MM-DD */
function getFutureDateStr(daysAhead: number): string {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Helper to get a past local date as YYYY-MM-DD */
function getPastDateStr(daysAgo: number): string {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

describe('SubscriptionService', () => {
  let userId: number;
  let accountId: number;
  let categoryId: number;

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

      CREATE TABLE IF NOT EXISTS accounts (rate_mode TEXT NOT NULL DEFAULT 'custom',
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'Débito',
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
      CREATE INDEX IF NOT EXISTS transactions_account_id_idx ON transactions(account_id);

      CREATE TABLE IF NOT EXISTS subscriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
        name TEXT NOT NULL,
        amount REAL NOT NULL,
        cycle TEXT NOT NULL,
        start_date TEXT NOT NULL,
        end_date TEXT, next_payment_date TEXT NOT NULL,
        auto_charge INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'Activa',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS subscriptions_user_id_idx ON subscriptions(user_id);
      CREATE INDEX IF NOT EXISTS subscriptions_user_id_status_idx ON subscriptions(user_id, status);
      CREATE INDEX IF NOT EXISTS subscriptions_next_payment_date_idx ON subscriptions(next_payment_date);

      CREATE TABLE IF NOT EXISTS transfers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        source_account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        destination_account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        name TEXT NOT NULL,
        amount REAL NOT NULL,
        destination_amount REAL,
        date TEXT NOT NULL,
        notes TEXT,
        created_at TEXT NOT NULL
      );
    `);
  });

  beforeEach(() => {
    const db = getDb();
    // Clean tables in correct order
    db.delete(transactions).run();
    db.delete(transfers).run();
    db.delete(subscriptions).run();
    db.delete(accounts).run();
    db.delete(categories).run();
    db.delete(users).run();

    // Create a test user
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

    // Create an account with balance of 5000
    const account = db
      .insert(accounts)
      .values({
        userId,
        name: 'Cuenta Principal',
        type: 'Débito',
        initialBalance: 5000,
        status: 'Activo',
        currency: 'MXN',
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();
    accountId = account.id;

    // Create a category owned by the user (per-user model).
    const category = db
      .insert(categories)
      .values({
        userId,
        name: 'Entretenimiento',
        isSystem: false,
        createdAt: now,
      })
      .returning()
      .get();
    categoryId = category.id;
  });

  afterAll(() => {
    closeDatabase();
    // Clean up test database
    const dbPath = path.resolve('./data/test-subscription/homeledger.db');
    if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
    const walPath = dbPath + '-wal';
    if (fs.existsSync(walPath)) fs.unlinkSync(walPath);
    const shmPath = dbPath + '-shm';
    if (fs.existsSync(shmPath)) fs.unlinkSync(shmPath);
    const dir = path.resolve('./data/test-subscription');
    if (fs.existsSync(dir)) fs.rmdirSync(dir);
  });

  it('preserves the next payment when the editor submits unchanged schedule fields (#28)', () => {
    const startDate = getPastDateStr(80);
    const sub = SubscriptionService.create(userId, { name: 'Schedule regression', amount: 10,
      cycle: SubscriptionCycle.Mensual, startDate, accountId, categoryId, autoCharge: true });
    const before = sub.nextPaymentDate;
    const updated = SubscriptionService.update(userId, sub.id, { name: 'Renamed', startDate, cycle: SubscriptionCycle.Mensual });
    expect(updated.nextPaymentDate).toBe(before);
  });

  it('accepts annual plans, including leap anniversaries, and counts them once', () => {
    const row = createSubscriptionSchema.parse({ name:'Insurance', cycle:'Anual', amount:420, startDate:getFutureDateStr(4), accountId, categoryId });
    SubscriptionService.create(userId, row);
    expect(SubscriptionService.getInsights(userId).annualExpenses).toBe(420);
    expect(SubscriptionService.calculateNextPayment('2024-02-29','Anual')).toBe('2025-02-28');
    expect(SubscriptionService.calculateNextPayment('2027-02-28','Anual','2024-02-29')).toBe('2028-02-29');
  });

  it('includes the last payment but never backfills after the end date', () => {
    const row = SubscriptionService.create(userId, {name:'Limited', cycle:SubscriptionCycle.Diario, amount:4,
      startDate:getPastDateStr(4),endDate:getPastDateStr(2),accountId,categoryId,autoCharge:true});
    expect(getDb().select().from(transactions).all()).toHaveLength(3);
    expect(SubscriptionService.processAutoCharges()).toBe(0);
    expect(SubscriptionService.getCalendar(userId)).toHaveLength(0);
    expect(SubscriptionService.getInsights(userId).annualExpenses).toBe(0);
    expect(SubscriptionService.list(userId)[0]?.ended).toBe(true);
    expect(() => SubscriptionService.update(row.id,userId,{endDate:getPastDateStr(5)})).toThrow();
    SubscriptionService.update(row.id,userId,{endDate:null});
    expect(SubscriptionService.getCalendar(userId)).toHaveLength(1);
  });

  it('stops a scheduled auto charge after the inclusive final day', () => {
    const row = SubscriptionService.create(userId,{ name:'Final', startDate:getTodayStr(),endDate:getTodayStr(), cycle:SubscriptionCycle.Diario, amount:10, accountId,categoryId,autoCharge:false });
    SubscriptionService.update(row.id,userId,{autoCharge:true});
    expect(SubscriptionService.processAutoCharges()).toBe(1);
    expect(SubscriptionService.getCalendar(userId)).toHaveLength(0);
    expect(SubscriptionService.processAutoCharges()).toBe(0);
  });

  describe('reported recurring-payment regressions', () => {
    it.each(['Diario', 'Semanal', 'Mensual'] as const)('keeps the selected first payment when editing a %s schedule (#29)', (cycle) => {
      const sub = SubscriptionService.create(userId, { name: 'Edited schedule', amount: 10,
        cycle: SubscriptionCycle.Mensual, startDate: '2026-12-01', accountId, categoryId, autoCharge: false });
      const updated = SubscriptionService.update(userId, sub.id, { startDate: '2026-12-16', cycle });
      expect(updated.nextPaymentDate).toBe('2026-12-16');
      expect((Date.parse(updated.nextPaymentDate) - Date.parse('2026-12-07')) / 86400000).toBe(9);
      expect(getDb().select().from(transactions).all()).toHaveLength(0);
    });

    it('changes cadence without moving an unpaid due date or recreating old charges (#29)', () => {
      const sub = SubscriptionService.create(userId, { name: 'Cadence', amount: 10,
        cycle: SubscriptionCycle.Mensual, startDate: getPastDateStr(80), accountId, categoryId, autoCharge: true });
      const count = getDb().select().from(transactions).all().length;
      expect(SubscriptionService.update(userId, sub.id, { cycle: SubscriptionCycle.Semanal }).nextPaymentDate).toBe(sub.nextPaymentDate);
      expect(getDb().select().from(transactions).all()).toHaveLength(count);
    });

    it('accepts daily cycles through create and update validation (#23)', () => {
      expect(createSubscriptionSchema.parse({ name: 'Daily', startDate: getTodayStr(), amount: 1, cycle: 'Diario', accountId, categoryId }).cycle).toBe('Diario');
      expect(updateSubscriptionSchema.parse({ cycle: 'Diario' }).cycle).toBe('Diario');
    });

    it('rolls back the initial subscription and backfill together on failure', () => {
      expect(() => SubscriptionService.create(userId, {
        name: 'Invalid cycle', startDate: getTodayStr(), amount: 10,
        cycle: 'invalid' as SubscriptionCycle, categoryId, accountId, autoCharge: true,
      })).toThrow('Invalid subscription cycle');
      expect(getDb().select().from(subscriptions).all()).toHaveLength(0);
      expect(getDb().select().from(transactions).all()).toHaveLength(0);
    });

    it('posts income categories as income on creation and scheduled catch-up (#21)', async () => {
      const db = getDb();
      db.update(categories).set({ type: 'Ingreso' }).where(eq(categories.id, categoryId)).run();
      const sub = SubscriptionService.create(userId, {
        name: 'Recurring income', startDate: getTodayStr(), amount: 100,
        cycle: SubscriptionCycle.Mensual, categoryId, accountId, autoCharge: true,
      });
      expect(db.select().from(transactions).all().map(t => t.type)).toEqual(['Ingreso']);
      db.update(subscriptions).set({ nextPaymentDate: getTodayStr() }).where(eq(subscriptions.id, sub.id)).run();
      expect(SubscriptionService.processAutoCharges()).toBe(1);
      expect(db.select().from(transactions).all().map(t => t.type)).toEqual(['Ingreso', 'Ingreso']);
      expect(await AccountService.calculateBalance(accountId)).toBe(5200);
      expect(SubscriptionService.processAutoCharges()).toBe(0);
      expect(SubscriptionService.getInsights(userId).subscriptions[0]?.chargeCount).toBe(2);
    });

    it('advances daily payments across month, leap-year and DST boundaries (#23)', () => {
      for (const [from, to] of [['2026-12-31', '2027-01-01'], ['2024-02-28', '2024-02-29'], ['2026-03-29', '2026-03-30']]) {
        expect(SubscriptionService.calculateNextPayment(from!, 'Diario')).toBe(to);
      }
    });

    it('catches up daily fixed payments once, including today (#23)', () => {
      const sub = SubscriptionService.create(userId, {
        name: 'Daily payment', startDate: getPastDateStr(2), amount: 10,
        cycle: 'Diario' as SubscriptionCycle, categoryId, accountId, autoCharge: true,
      });
      expect(getDb().select().from(transactions).all()).toHaveLength(3);
      expect(sub.nextPaymentDate).toBe(getFutureDateStr(1));
      expect(SubscriptionService.processAutoCharges()).toBe(0);
      expect(SubscriptionService.getInsights(userId).totalAnnualProjected).toBe(-3650);
    });
  });

  describe('create()', () => {
    it('should create a weekly subscription', () => {
      const result = SubscriptionService.create(userId, {
        name: 'Spotify',
        startDate: '2024-01-15',
        amount: 115.00,
        cycle: SubscriptionCycle.Semanal,
        categoryId,
        accountId,
        autoCharge: false,
      });

      expect(result.id).toBeDefined();
      expect(result.name).toBe('Spotify');
      expect(result.amount).toBe(115.00);
      expect(result.cycle).toBe('Semanal');
      expect(result.status).toBe('Activa');
      // The startDate IS the first charge date; with autoCharge off it is not advanced.
      expect(result.nextPaymentDate).toBe('2024-01-15');
    });

    it('should create a monthly subscription', () => {
      // Use a future startDate so autoCharge does not immediately catch up,
      // keeping nextPaymentDate deterministic (startDate = first charge date).
      const futureStart = getFutureDateStr(10);
      const result = SubscriptionService.create(userId, {
        name: 'Netflix',
        startDate: futureStart,
        amount: 199.00,
        cycle: SubscriptionCycle.Mensual,
        categoryId,
        accountId,
        autoCharge: true,
      });

      expect(result.name).toBe('Netflix');
      expect(result.cycle).toBe('Mensual');
      expect(result.autoCharge).toBe(true);
      expect(result.nextPaymentDate).toBe(futureStart);
    });

    it('should reject subscription with non-existent account', () => {
      expect(() =>
        SubscriptionService.create(userId, {
          name: 'Test',
          startDate: '2024-01-15',
          amount: 100,
          cycle: SubscriptionCycle.Mensual,
          categoryId,
          accountId: 99999,
          autoCharge: false,
        })
      ).toThrow(SubscriptionError);
    });

    it('should reject subscription with non-existent category', () => {
      expect(() =>
        SubscriptionService.create(userId, {
          name: 'Test',
          startDate: '2024-01-15',
          amount: 100,
          cycle: SubscriptionCycle.Mensual,
          categoryId: 99999,
          accountId,
          autoCharge: false,
        })
      ).toThrow(SubscriptionError);
    });
  });

  describe('calculateNextPayment()', () => {
    it('should add 7 days for Semanal cycle', () => {
      const result = SubscriptionService.calculateNextPayment(
        '2024-01-15',
        SubscriptionCycle.Semanal
      );
      expect(result).toBe('2024-01-22');
    });

    it('should add 1 month for Mensual cycle', () => {
      const result = SubscriptionService.calculateNextPayment(
        '2024-01-15',
        SubscriptionCycle.Mensual
      );
      expect(result).toBe('2024-02-15');
    });

    it('should clamp day to last day of month (Jan 31 ? Feb 28 in non-leap year)', () => {
      const result = SubscriptionService.calculateNextPayment(
        '2023-01-31',
        SubscriptionCycle.Mensual
      );
      expect(result).toBe('2023-02-28');
    });

    it('should clamp day to last day of month (Jan 31 ? Feb 29 in leap year)', () => {
      const result = SubscriptionService.calculateNextPayment(
        '2024-01-31',
        SubscriptionCycle.Mensual
      );
      expect(result).toBe('2024-02-29');
    });

    it('should handle month transition correctly (Mar 31 ? Apr 30)', () => {
      const result = SubscriptionService.calculateNextPayment(
        '2024-03-31',
        SubscriptionCycle.Mensual
      );
      expect(result).toBe('2024-04-30');
    });

    it('should handle year transition (Dec 15 ? Jan 15)', () => {
      const result = SubscriptionService.calculateNextPayment(
        '2024-12-15',
        SubscriptionCycle.Mensual
      );
      expect(result).toBe('2025-01-15');
    });

    it('should handle week crossing month boundary', () => {
      const result = SubscriptionService.calculateNextPayment(
        '2024-01-28',
        SubscriptionCycle.Semanal
      );
      expect(result).toBe('2024-02-04');
    });
  });

  describe('calculateDaysRemaining()', () => {
    it('should return 0 when payment is due today', () => {
      const todayStr = getTodayStr();
      const result = SubscriptionService.calculateDaysRemaining(todayStr);
      expect(result).toBe(0);
    });

    it('should return positive days for future payment', () => {
      const futureStr = getFutureDateStr(5);
      const result = SubscriptionService.calculateDaysRemaining(futureStr);
      expect(result).toBe(5);
    });

    it('should return negative days for overdue payment', () => {
      const pastStr = getPastDateStr(3);
      const result = SubscriptionService.calculateDaysRemaining(pastStr);
      expect(result).toBe(-3);
    });
  });

  describe('deactivate()', () => {
    it('should deactivate an active subscription', () => {
      const sub = SubscriptionService.create(userId, {
        name: 'Netflix',
        startDate: '2024-01-15',
        amount: 199.00,
        cycle: SubscriptionCycle.Mensual,
        categoryId,
        accountId,
        autoCharge: false,
      });

      const result = SubscriptionService.deactivate(sub.id, userId);
      expect(result!.status).toBe('Inactiva');
    });

    it('should throw when subscription does not exist', () => {
      expect(() => SubscriptionService.deactivate(99999, userId)).toThrow(SubscriptionError);
    });

    it('should throw when subscription is already inactive', () => {
      const sub = SubscriptionService.create(userId, {
        name: 'Netflix',
        startDate: '2024-01-15',
        amount: 199.00,
        cycle: SubscriptionCycle.Mensual,
        categoryId,
        accountId,
        autoCharge: false,
      });

      SubscriptionService.deactivate(sub.id, userId);

      expect(() => SubscriptionService.deactivate(sub.id, userId)).toThrow('inactiva');
    });
  });

  describe('processAutoCharges()', () => {
    it('should create Gasto transaction for due subscriptions with autoCharge', async () => {
      const db = getDb();
      const todayStr = getTodayStr();
      const now = new Date().toISOString();

      // Insert a subscription that is due today with autoCharge
      db.insert(subscriptions)
        .values({
          userId,
          accountId,
          categoryId,
          name: 'Netflix Auto',
          amount: 199.00,
          cycle: 'Mensual',
          startDate: '2024-01-15',
          nextPaymentDate: todayStr,
          autoCharge: true,
          status: 'Activa',
          createdAt: now,
          updatedAt: now,
        })
        .run();

      const processed = SubscriptionService.processAutoCharges();
      expect(processed).toBe(1);

      // Verify transaction was created
      const txns = db.select().from(transactions).all();
      expect(txns).toHaveLength(1);
      expect(txns[0]!.name).toBe('Netflix Auto');
      expect(txns[0]!.amount).toBe(199.00);
      expect(txns[0]!.type).toBe('Gasto');

      // Balance is computed dynamically; the autocharge Gasto reduces it.
      const balance = await AccountService.calculateBalance(accountId);
      expect(balance).toBeCloseTo(5000 - 199.00, 2);
    });

    it('should not process subscriptions without autoCharge', () => {
      const db = getDb();
      const todayStr = getTodayStr();
      const now = new Date().toISOString();

      db.insert(subscriptions)
        .values({
          userId,
          accountId,
          categoryId,
          name: 'Manual Sub',
          amount: 100.00,
          cycle: 'Mensual',
          startDate: '2024-01-15',
          nextPaymentDate: todayStr,
          autoCharge: false,
          status: 'Activa',
          createdAt: now,
          updatedAt: now,
        })
        .run();

      const processed = SubscriptionService.processAutoCharges();
      expect(processed).toBe(0);
    });

    it('should not process inactive subscriptions', () => {
      const db = getDb();
      const todayStr = getTodayStr();
      const now = new Date().toISOString();

      db.insert(subscriptions)
        .values({
          userId,
          accountId,
          categoryId,
          name: 'Inactive Sub',
          amount: 100.00,
          cycle: 'Mensual',
          startDate: '2024-01-15',
          nextPaymentDate: todayStr,
          autoCharge: true,
          status: 'Inactiva',
          createdAt: now,
          updatedAt: now,
        })
        .run();

      const processed = SubscriptionService.processAutoCharges();
      expect(processed).toBe(0);
    });

    it('should allow balance to go negative (Req 4.7)', async () => {
      const db = getDb();
      const todayStr = getTodayStr();
      const now = new Date().toISOString();

      // Set account balance to just 50 (less than subscription amount)
      db.update(accounts)
        .set({ initialBalance: 50 })
        .where(eq(accounts.id, accountId))
        .run();

      db.insert(subscriptions)
        .values({
          userId,
          accountId,
          categoryId,
          name: 'Expensive Sub',
          amount: 500.00,
          cycle: 'Mensual',
          startDate: '2024-01-15',
          nextPaymentDate: todayStr,
          autoCharge: true,
          status: 'Activa',
          createdAt: now,
          updatedAt: now,
        })
        .run();

      const processed = SubscriptionService.processAutoCharges();
      expect(processed).toBe(1);

      // Computed balance may go negative: 50 - 500 = -450
      const balance = await AccountService.calculateBalance(accountId);
      expect(balance).toBeCloseTo(-450, 2);
    });

    it('should update nextPaymentDate after processing', () => {
      const db = getDb();
      const todayStr = getTodayStr();
      const now = new Date().toISOString();

      db.insert(subscriptions)
        .values({
          userId,
          accountId,
          categoryId,
          name: 'Weekly Sub',
          amount: 50.00,
          cycle: 'Semanal',
          startDate: '2024-01-01',
          nextPaymentDate: todayStr,
          autoCharge: true,
          status: 'Activa',
          createdAt: now,
          updatedAt: now,
        })
        .run();

      SubscriptionService.processAutoCharges();

      // Verify nextPaymentDate was updated to +7 days
      const subs = db.select().from(subscriptions).all();
      const expectedStr = getFutureDateStr(7);
      expect(subs[0]!.nextPaymentDate).toBe(expectedStr);
    });
  });

  describe('getCalendar()', () => {
    it('should return active subscriptions sorted by days remaining ascending', () => {
      const db = getDb();
      const now = new Date().toISOString();

      db.update(accounts).set({ currency: 'EUR' }).where(eq(accounts.id, accountId)).run();
      // Create subscriptions with different nextPaymentDates
      const future5 = getFutureDateStr(5);
      const future2 = getFutureDateStr(2);
      const future10 = getFutureDateStr(10);

      db.insert(subscriptions)
        .values([
          {
            userId,
            accountId,
            categoryId,
            name: 'Sub 5 Days',
            amount: 100,
            cycle: 'Mensual',
            startDate: '2024-01-01',
            nextPaymentDate: future5,
            autoCharge: false,
            status: 'Activa',
            createdAt: now,
            updatedAt: now,
          },
          {
            userId,
            accountId,
            categoryId,
            name: 'Sub 2 Days',
            amount: 200,
            cycle: 'Semanal',
            startDate: '2024-01-01',
            nextPaymentDate: future2,
            autoCharge: false,
            status: 'Activa',
            createdAt: now,
            updatedAt: now,
          },
          {
            userId,
            accountId,
            categoryId,
            name: 'Sub 10 Days',
            amount: 300,
            cycle: 'Mensual',
            startDate: '2024-01-01',
            nextPaymentDate: future10,
            autoCharge: false,
            status: 'Activa',
            createdAt: now,
            updatedAt: now,
          },
        ])
        .run();

      const calendar = SubscriptionService.getCalendar(userId);

      expect(calendar).toHaveLength(3);
      expect(calendar[0]).toMatchObject({ currency: 'EUR', amount: 200 });
      expect(calendar[0]!.name).toBe('Sub 2 Days');
      expect(calendar[0]!.daysRemaining).toBe(2);
      expect(calendar[1]!.name).toBe('Sub 5 Days');
      expect(calendar[1]!.daysRemaining).toBe(5);
      expect(calendar[2]!.name).toBe('Sub 10 Days');
      expect(calendar[2]!.daysRemaining).toBe(10);
    });

    it('should exclude inactive subscriptions from calendar', () => {
      const db = getDb();
      const now = new Date().toISOString();
      const future = getFutureDateStr(3);

      db.insert(subscriptions)
        .values([
          {
            userId,
            accountId,
            categoryId,
            name: 'Active Sub',
            amount: 100,
            cycle: 'Mensual',
            startDate: '2024-01-01',
            nextPaymentDate: future,
            autoCharge: false,
            status: 'Activa',
            createdAt: now,
            updatedAt: now,
          },
          {
            userId,
            accountId,
            categoryId,
            name: 'Inactive Sub',
            amount: 200,
            cycle: 'Mensual',
            startDate: '2024-01-01',
            nextPaymentDate: future,
            autoCharge: false,
            status: 'Inactiva',
            createdAt: now,
            updatedAt: now,
          },
        ])
        .run();

      const calendar = SubscriptionService.getCalendar(userId);
      expect(calendar).toHaveLength(1);
      expect(calendar[0]!.name).toBe('Active Sub');
    });

    it('should return empty array when no active subscriptions', () => {
      const calendar = SubscriptionService.getCalendar(userId);
      expect(calendar).toHaveLength(0);
    });
  });

  describe('getById()', () => {
    it('should return a subscription by id', () => {
      const created = SubscriptionService.create(userId, {
        name: 'Find Me',
        startDate: '2024-01-15',
        amount: 99.00,
        cycle: SubscriptionCycle.Mensual,
        categoryId,
        accountId,
        autoCharge: false,
      });

      const found = SubscriptionService.getById(created.id, userId);
      expect(found).not.toBeNull();
      expect(found!.name).toBe('Find Me');
    });

    it('should return null for non-existent subscription', () => {
      const found = SubscriptionService.getById(99999, userId);
      expect(found).toBeNull();
    });
  });

  // ── P4.7: subscription intelligence ──
  it('corrects an existing next payment without rewriting its start or charging on save', () => {
    const startDate = getFutureDateStr(80);
    const sub = SubscriptionService.create(userId, { name: 'Legacy schedule', startDate, amount: 100, cycle: SubscriptionCycle.Mensual, categoryId, accountId, autoCharge: true });
    const nextPaymentDate = getFutureDateStr(2);
    const updated = SubscriptionService.update(sub.id, userId, { nextPaymentDate });
    expect(updated.startDate).toBe(startDate);
    expect(updated.nextPaymentDate).toBe(nextPaymentDate);
    expect(getDb().select().from(transactions).all()).toHaveLength(0);
    expect(updateSubscriptionSchema.safeParse({ nextPaymentDate: '2026-02-30' }).success).toBe(false);
  });

  it('separates recurring income and expenses and converts totals without changing native amounts', () => {
    const db = getDb();
    db.update(accounts).set({ currency: 'EUR', exchangeRate: 2 }).where(eq(accounts.id, accountId)).run();
    const income = db.insert(categories).values({ userId, name: 'Pension', type: 'Ingreso', createdAt: new Date().toISOString() }).returning().get();
    SubscriptionService.create(userId, { name: 'Pension', startDate: getFutureDateStr(2), amount: 1000, cycle: SubscriptionCycle.Mensual, categoryId: income.id, accountId, autoCharge: false });
    SubscriptionService.create(userId, { name: 'Expense', startDate: getFutureDateStr(2), amount: 100, cycle: SubscriptionCycle.Mensual, categoryId, accountId, autoCharge: false });
    const result = SubscriptionService.getInsights(userId);
    expect(result.annualIncome).toBe(24000);
    expect(result.annualExpenses).toBe(2400);
    expect(result.totalAnnualProjected).toBe(21600);
    expect(result.subscriptions.find(row => row.name === 'Pension')?.amount).toBe(1000);
  });

  describe('getInsights()', () => {
    /** Insert a matching charge (same name+accountId, expense) at a given date. */
    function charge(name: string, amount: number, date: string) {
      const db = getDb();
      const now = new Date().toISOString();
      db.insert(transactions).values({
        userId, accountId, categoryId, name, amount, type: 'Gasto', date,
        createdAt: now, updatedAt: now,
      }).run();
    }
    function isoMonthsAgo(n: number): string {
      const d = new Date(); d.setMonth(d.getMonth() - n); return d.toISOString();
    }

    it('annualizes weekly ×52 and monthly ×12', () => {
      SubscriptionService.create(userId, { name: 'Netflix', startDate: getFutureDateStr(5), amount: 299, cycle: SubscriptionCycle.Mensual, categoryId, accountId, autoCharge: false });
      SubscriptionService.create(userId, { name: 'Semanal Svc', startDate: getFutureDateStr(3), amount: 100, cycle: SubscriptionCycle.Semanal, categoryId, accountId, autoCharge: false });

      const res = SubscriptionService.getInsights(userId);
      const netflix = res.subscriptions.find(s => s.name === 'Netflix')!;
      const weekly = res.subscriptions.find(s => s.name === 'Semanal Svc')!;
      expect(netflix.annualCost).toBe(299 * 12);
      expect(weekly.annualCost).toBe(100 * 52);
      expect(res.totalAnnualProjected).toBe(-(299 * 12 + 100 * 52));
    });

    it('sums matching charges in the last 12 months', () => {
      SubscriptionService.create(userId, { name: 'Spotify', startDate: getFutureDateStr(5), amount: 129, cycle: SubscriptionCycle.Mensual, categoryId, accountId, autoCharge: false });
      charge('Spotify', 129, isoMonthsAgo(1));
      charge('Spotify', 129, isoMonthsAgo(2));
      charge('Spotify', 129, isoMonthsAgo(13)); // outside the window → excluded

      const res = SubscriptionService.getInsights(userId);
      const spotify = res.subscriptions.find(s => s.name === 'Spotify')!;
      expect(spotify.chargeCount).toBe(2);
      expect(spotify.last12MonthsTotal).toBe(258);
    });

    it('detects a price increase across charge history', () => {
      SubscriptionService.create(userId, { name: 'Disney', startDate: getFutureDateStr(5), amount: 299, cycle: SubscriptionCycle.Mensual, categoryId, accountId, autoCharge: false });
      charge('Disney', 269, isoMonthsAgo(3));
      charge('Disney', 269, isoMonthsAgo(2));
      charge('Disney', 299, isoMonthsAgo(1));

      const res = SubscriptionService.getInsights(userId);
      const disney = res.subscriptions.find(s => s.name === 'Disney')!;
      expect(disney.priceChanges.length).toBeGreaterThanOrEqual(1);
      const inc = disney.priceChanges.find(p => p.from === 269 && p.to === 299);
      expect(inc).toBeDefined();
      expect(res.increasesDetected).toBe(1);
    });

    it('reports no price change when the amount is stable', () => {
      SubscriptionService.create(userId, { name: 'HBO', startDate: getFutureDateStr(5), amount: 149, cycle: SubscriptionCycle.Mensual, categoryId, accountId, autoCharge: false });
      charge('HBO', 149, isoMonthsAgo(2));
      charge('HBO', 149, isoMonthsAgo(1));

      const res = SubscriptionService.getInsights(userId);
      const hbo = res.subscriptions.find(s => s.name === 'HBO')!;
      expect(hbo.priceChanges).toHaveLength(0);
    });
  });
});
