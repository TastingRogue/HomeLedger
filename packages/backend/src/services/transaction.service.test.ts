import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { TransactionService, TransactionError } from './transaction.service.js';
import { AccountService } from './account.service.js';
import { getDb, getSqlite, closeDatabase } from '../db/connection.js';
import { users, accounts, categories, subcategories, transactions, transactionSplits, transfers } from '../db/schema.js';
import { TransactionType } from '@homeledger/shared';
import fs from 'node:fs';
import path from 'node:path';

// Set test environment variables
process.env['DATA_DIR'] = './data/test-transaction';
process.env['JWT_SECRET'] = 'test-secret';

describe('TransactionService', () => {
  let testUserId: number;
  let testAccountId: number;
  let testCategoryId: number;
  let testCategory2Id: number;

  beforeAll(() => {
    const sqlite = getSqlite();

    // Create all required tables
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

      CREATE TABLE IF NOT EXISTS subcategories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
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

      CREATE TABLE IF NOT EXISTS transaction_splits (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
        category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
        amount REAL NOT NULL,
        note TEXT
      );

      CREATE TABLE IF NOT EXISTS tags (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        color TEXT,
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS tags_user_id_name_unique ON tags(user_id, name);

      CREATE TABLE IF NOT EXISTS transaction_tags (
        transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
        tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        PRIMARY KEY (transaction_id, tag_id)
      );

      CREATE TABLE IF NOT EXISTS transaction_audit (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        transaction_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        action TEXT NOT NULL,
        changes TEXT,
        created_at TEXT NOT NULL
      );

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
    // Clean all tables before each test
    db.delete(transactionSplits).run();
    db.delete(transactions).run();
    db.delete(transfers).run();
    db.delete(accounts).run();
    db.delete(subcategories).run();
    db.delete(categories).run();
    db.delete(users).run();

    const now = new Date().toISOString();

    // Create test user
    const user = db.insert(users).values({
      email: 'test@example.com',
      passwordHash: 'hashed',
      name: 'Test User',
      role: 'user',
      createdAt: now,
      updatedAt: now,
    }).returning().get();
    testUserId = user.id;

    // Create test account with balance of 10000
    const account = db.insert(accounts).values({
      userId: testUserId,
      name: 'Santander',
      type: 'Débito',
      initialBalance: 10000,
      status: 'Activo',
      currency: 'MXN',
      createdAt: now,
      updatedAt: now,
    }).returning().get();
    testAccountId = account.id;

    // Create test categories
    const cat1 = db.insert(categories).values({
      userId: testUserId,
      name: 'Comida',
      isSystem: true,
      createdAt: now,
    }).returning().get();
    testCategoryId = cat1.id;

    const cat2 = db.insert(categories).values({
      userId: testUserId,
      name: 'Transporte',
      isSystem: true,
      createdAt: now,
    }).returning().get();
    testCategory2Id = cat2.id;
  });

  afterAll(() => {
    closeDatabase();
    const dbPath = path.resolve('./data/test-transaction/homeledger.db');
    if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
    const walPath = dbPath + '-wal';
    if (fs.existsSync(walPath)) fs.unlinkSync(walPath);
    const shmPath = dbPath + '-shm';
    if (fs.existsSync(shmPath)) fs.unlinkSync(shmPath);
    const dir = path.resolve('./data/test-transaction');
    if (fs.existsSync(dir)) fs.rmdirSync(dir);
  });

  // =========================================
  // create()
  // =========================================

  it('keeps totals and search independent of page size and account status', () => {
    getSqlite().prepare("UPDATE accounts SET currency='EUR', exchange_rate=0.835 WHERE id=?").run(testAccountId);
    for (let i = 0; i < 23; i++) {
      TransactionService.create(testUserId, {
        name: i === 0 ? 'Café 10%' : 'Order', merchant: 'Café Central',
        amount: 43.27, accountId: testAccountId, categoryId: testCategoryId,
        date: '2026-12-31T22:00:00', type: TransactionType.Ingreso,
      });
    }
    const db = getSqlite();
    db.prepare("UPDATE transactions SET notes='Tea' WHERE account_id=?").run(testAccountId);

    const filters = { search: 'CAFE', summary: true, startDate: '2026-12-01', endDate: '2026-12-31',
      accountId: testAccountId, categoryId: testCategoryId, type: TransactionType.Ingreso };
    const before = TransactionService.list(testUserId, filters);
    db.prepare("UPDATE accounts SET status='Inactivo' WHERE id=?").run(testAccountId);
    const after = TransactionService.list(testUserId, filters);
    expect(after.items).toHaveLength(20);
    expect(after.items[0]).toMatchObject({ amount: 43.27, accountCurrency: 'EUR', accountExchangeRate: 0.835 });
    expect(after.monthlyTotals).toEqual(before.monthlyTotals);
    expect(after.monthlyTotals?.[0]?.amount).toBeCloseTo(23 * 43.27 * 0.835);
    expect(after.total).toBe(23);
    expect(TransactionService.list(testUserId, { ...filters, page: 2 }).items).toHaveLength(3);
    expect(TransactionService.listAllForExport(testUserId, filters)).toHaveLength(23);
    expect(TransactionService.list(testUserId, { search: '%' }).total).toBe(1);
    expect(TransactionService.list(testUserId, { search: 'tea' }).total).toBe(23);
    expect(TransactionService.list(testUserId, { ...filters, endDate: '2026-12-30' }).total).toBe(0);
  });

  describe('create()', () => {
    it('debe crear una transacción de tipo Gasto y reflejarla en el balance calculado', async () => {
      const result = TransactionService.create(testUserId, {
        name: 'Almuerzo',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 150.50,
        type: TransactionType.Gasto,
        date: '2024-01-15T12:00:00',
      });

      expect(result).toBeDefined();
      expect(result.name).toBe('Almuerzo');
      expect(result.amount).toBe(150.50);
      expect(result.type).toBe('Gasto');

      // Balances are computed dynamically; a Gasto reduces the computed balance.
      const balance = await AccountService.calculateBalance(testAccountId);
      expect(balance).toBeCloseTo(10000 - 150.50, 2);
    });

    it('mantiene el balance exacto (sin drift de floats) al sumar muchas transacciones con decimales', async () => {
      // Amounts chosen to trigger classic float drift when summed naively.
      const expenses = [0.1, 0.2, 0.1, 0.7, 0.1, 0.2, 0.1, 5.55, 19.99, 0.01];
      for (const amount of expenses) {
        TransactionService.create(testUserId, {
          name: 'Gasto',
          accountId: testAccountId,
          categoryId: testCategoryId,
          amount,
          type: TransactionType.Gasto,
          date: '2024-01-15T12:00:00',
        });
      }
      // Sum = 27.05 exactly (1.5 + 25.55). Naive float reduce would drift.
      const expectedTotal = 27.05;
      const balance = await AccountService.calculateBalance(testAccountId);
      // Strict equality: rounding must have removed all sub-cent drift.
      expect(balance).toBe(10000 - expectedTotal);
    });

    it('debe crear una transacción de tipo Ingreso y reflejarla en el balance calculado', async () => {
      const result = TransactionService.create(testUserId, {
        name: 'Nómina',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 25000.00,
        type: TransactionType.Ingreso,
        date: '2024-01-15T12:00:00',
      });

      expect(result).toBeDefined();
      expect(result.type).toBe('Ingreso');

      // Balances are computed dynamically; an Ingreso increases the computed balance.
      const balance = await AccountService.calculateBalance(testAccountId);
      expect(balance).toBeCloseTo(10000 + 25000, 2);
    });

    it('debe lanzar error si la cuenta no existe', () => {
      expect(() => TransactionService.create(testUserId, {
        name: 'Test',
        accountId: 99999,
        categoryId: testCategoryId,
        amount: 100.00,
        type: TransactionType.Gasto,
        date: '2024-01-15T12:00:00',
      })).toThrow(TransactionError);
    });

    it('debe lanzar error si la categoría no existe', () => {
      expect(() => TransactionService.create(testUserId, {
        name: 'Test',
        accountId: testAccountId,
        categoryId: 99999,
        amount: 100.00,
        type: TransactionType.Gasto,
        date: '2024-01-15T12:00:00',
      })).toThrow(TransactionError);
    });
  });

  // =========================================
  // update()
  // =========================================

  describe('update()', () => {
    it('debe reflejar el nuevo monto en el balance calculado al actualizar', async () => {
      // Create initial transaction (Gasto 200)
      const tx = TransactionService.create(testUserId, {
        name: 'Uber',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 200.00,
        type: TransactionType.Gasto,
        date: '2024-01-15T12:00:00',
      });

      // Update amount to 300
      const updated = TransactionService.update(tx.id, testUserId, {
        amount: 300.00,
      });

      expect(updated!.amount).toBe(300.00);

      // Computed balance reflects the new amount: 10000 - 300 = 9700
      const balance = await AccountService.calculateBalance(testAccountId);
      expect(balance).toBeCloseTo(10000 - 300, 2);
    });

    it('debe manejar cambio de tipo de Gasto a Ingreso', async () => {
      const tx = TransactionService.create(testUserId, {
        name: 'Reembolso',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 500.00,
        type: TransactionType.Gasto,
        date: '2024-01-15T12:00:00',
      });
      // As Gasto, computed balance would be 10000 - 500 = 9500

      // Change to Ingreso
      TransactionService.update(tx.id, testUserId, {
        type: TransactionType.Ingreso,
      });

      // Now an Ingreso of 500: computed balance = 10000 + 500 = 10500
      const balance = await AccountService.calculateBalance(testAccountId);
      expect(balance).toBeCloseTo(10000 + 500, 2);
    });

    it('debe manejar cambio de cuenta asociada', async () => {
      const db = getDb();
      const now = new Date().toISOString();

      // Create second account
      const account2 = db.insert(accounts).values({
        userId: testUserId,
        name: 'Nu',
        type: 'Débito',
        initialBalance: 5000,
        status: 'Activo',
        currency: 'MXN',
        createdAt: now,
        updatedAt: now,
      }).returning().get();

      // Create transaction on first account (Gasto 300)
      const tx = TransactionService.create(testUserId, {
        name: 'Compras',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 300.00,
        type: TransactionType.Gasto,
        date: '2024-01-15T12:00:00',
      });

      // Move to second account
      TransactionService.update(tx.id, testUserId, {
        accountId: account2.id,
      });

      // Account 1 no longer has the tx: computed balance back to 10000
      const bal1 = await AccountService.calculateBalance(testAccountId);
      expect(bal1).toBeCloseTo(10000, 2);

      // Account 2 now carries the Gasto 300: 5000 - 300 = 4700
      const bal2 = await AccountService.calculateBalance(account2.id);
      expect(bal2).toBeCloseTo(4700, 2);
    });

    it('debe lanzar error si la transacción no existe', () => {
      expect(() => TransactionService.update(99999, testUserId, {
        amount: 100.00,
      })).toThrow(TransactionError);
    });
  });

  // =========================================
  // delete()
  // =========================================

  describe('delete()', () => {
    it('debe revertir el efecto de un Gasto al eliminar', async () => {
      const tx = TransactionService.create(testUserId, {
        name: 'Café',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 85.00,
        type: TransactionType.Gasto,
        date: '2024-01-15T12:00:00',
      });
      // With the Gasto, computed balance = 10000 - 85 = 9915

      TransactionService.delete(tx.id, testUserId);

      // After delete, the tx no longer counts: computed balance = 10000
      const balance = await AccountService.calculateBalance(testAccountId);
      expect(balance).toBeCloseTo(10000, 2);
    });

    it('debe revertir el efecto de un Ingreso al eliminar', async () => {
      const tx = TransactionService.create(testUserId, {
        name: 'Dividendo',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 1500.00,
        type: TransactionType.Ingreso,
        date: '2024-01-15T12:00:00',
      });
      // With the Ingreso, computed balance = 10000 + 1500 = 11500

      TransactionService.delete(tx.id, testUserId);

      // After delete, the tx no longer counts: computed balance = 10000
      const balance = await AccountService.calculateBalance(testAccountId);
      expect(balance).toBeCloseTo(10000, 2);
    });

    it('debe lanzar error si la transacción no existe', () => {
      expect(() => TransactionService.delete(99999, testUserId)).toThrow(TransactionError);
    });
  });

  // =========================================
  // list()
  // =========================================

  describe('list()', () => {
    it('debe retornar transacciones paginadas ordenadas por fecha desc', () => {
      // Create multiple transactions
      TransactionService.create(testUserId, {
        name: 'Tx1',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 100.00,
        type: TransactionType.Gasto,
        date: '2024-01-10T10:00:00',
      });
      TransactionService.create(testUserId, {
        name: 'Tx2',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 200.00,
        type: TransactionType.Ingreso,
        date: '2024-01-15T10:00:00',
      });
      TransactionService.create(testUserId, {
        name: 'Tx3',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 300.00,
        type: TransactionType.Gasto,
        date: '2024-01-20T10:00:00',
      });

      const result = TransactionService.list(testUserId, { page: 1, pageSize: 10 });

      expect(result.total).toBe(3);
      expect(result.items.length).toBe(3);
      // Ordered by date desc
      expect(result.items[0]!.name).toBe('Tx3');
      expect(result.items[1]!.name).toBe('Tx2');
      expect(result.items[2]!.name).toBe('Tx1');
    });

    it('debe filtrar por tipo de transacción', () => {
      TransactionService.create(testUserId, {
        name: 'Gasto1',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 50.00,
        type: TransactionType.Gasto,
        date: '2024-01-10T10:00:00',
      });
      TransactionService.create(testUserId, {
        name: 'Ingreso1',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 100.00,
        type: TransactionType.Ingreso,
        date: '2024-01-11T10:00:00',
      });

      const result = TransactionService.list(testUserId, {
        type: TransactionType.Gasto,
      });

      expect(result.total).toBe(1);
      expect(result.items[0]!.name).toBe('Gasto1');
    });

    it('debe filtrar por rango de fechas', () => {
      TransactionService.create(testUserId, {
        name: 'Enero',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 50.00,
        type: TransactionType.Gasto,
        date: '2024-01-15T10:00:00',
      });
      TransactionService.create(testUserId, {
        name: 'Febrero',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 50.00,
        type: TransactionType.Gasto,
        date: '2024-02-15T10:00:00',
      });

      const result = TransactionService.list(testUserId, {
        startDate: '2024-02-01',
        endDate: '2024-02-28',
      });

      expect(result.total).toBe(1);
      expect(result.items[0]!.name).toBe('Febrero');
    });

    it('debe respetar la paginación', () => {
      for (let i = 1; i <= 5; i++) {
        TransactionService.create(testUserId, {
          name: `Tx${i}`,
          accountId: testAccountId,
          categoryId: testCategoryId,
          amount: 10.00,
          type: TransactionType.Gasto,
          date: `2024-01-${String(i).padStart(2, '0')}T10:00:00`,
        });
      }

      const page1 = TransactionService.list(testUserId, { page: 1, pageSize: 2 });
      expect(page1.items.length).toBe(2);
      expect(page1.total).toBe(5);
      expect(page1.totalPages).toBe(3);
      expect(page1.hasNext).toBe(true);
      expect(page1.hasPrevious).toBe(false);

      const page2 = TransactionService.list(testUserId, { page: 2, pageSize: 2 });
      expect(page2.items.length).toBe(2);
      expect(page2.hasPrevious).toBe(true);
    });
  });

  // =========================================
  // quickCreate()
  // =========================================

  describe('quickCreate()', () => {
    it('debe usar el nombre de la categoría como nombre de la transacción', () => {
      const result = TransactionService.quickCreate(testUserId, {
        amount: 250.00,
        accountId: testAccountId,
        categoryId: testCategoryId,
        type: TransactionType.Gasto,
      });

      expect(result.name).toBe('Comida');
    });

    it('debe auto-completar la fecha con zona horaria CST', () => {
      const result = TransactionService.quickCreate(testUserId, {
        amount: 100.00,
        accountId: testAccountId,
        categoryId: testCategoryId,
        type: TransactionType.Gasto,
      });

      // Date should be populated (not empty)
      expect(result.date).toBeTruthy();
      // Should be in a date-time format
      expect(result.date).toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    });

    it('debe usar Gasto como tipo por defecto', () => {
      const result = TransactionService.quickCreate(testUserId, {
        amount: 50.00,
        accountId: testAccountId,
        categoryId: testCategoryId,
      });

      expect(result.type).toBe('Gasto');
    });

    it('debe reflejarse en el balance calculado de la cuenta', async () => {
      TransactionService.quickCreate(testUserId, {
        amount: 200.00,
        accountId: testAccountId,
        categoryId: testCategoryId,
        type: TransactionType.Gasto,
      });

      const balance = await AccountService.calculateBalance(testAccountId);
      expect(balance).toBeCloseTo(10000 - 200, 2);
    });
  });

  // =========================================
  // split()
  // =========================================

  describe('split()', () => {
    it('debe dividir una transacción en splits correctamente', () => {
      const tx = TransactionService.create(testUserId, {
        name: 'Supermercado',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 500.00,
        type: TransactionType.Gasto,
        date: '2024-01-15T12:00:00',
      });

      const splits = TransactionService.split(tx.id, testUserId, [
        { categoryId: testCategoryId, amount: 300.00, note: 'Comida' },
        { categoryId: testCategory2Id, amount: 200.00, note: 'Transporte' },
      ]);

      expect(splits).toHaveLength(2);
      expect(splits[0]!.amount).toBe(300.00);
      expect(splits[1]!.amount).toBe(200.00);
    });

    it('debe lanzar error si la suma de splits no es igual al monto', () => {
      const tx = TransactionService.create(testUserId, {
        name: 'Compras',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 1000.00,
        type: TransactionType.Gasto,
        date: '2024-01-15T12:00:00',
      });

      expect(() => TransactionService.split(tx.id, testUserId, [
        { categoryId: testCategoryId, amount: 600.00 },
        { categoryId: testCategory2Id, amount: 300.00 },
      ])).toThrow(TransactionError);
    });

    it('debe lanzar error si no hay splits', () => {
      const tx = TransactionService.create(testUserId, {
        name: 'Compras',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 100.00,
        type: TransactionType.Gasto,
        date: '2024-01-15T12:00:00',
      });

      expect(() => TransactionService.split(tx.id, testUserId, []))
        .toThrow(TransactionError);
    });

    it('debe reemplazar splits existentes al dividir de nuevo', () => {
      const tx = TransactionService.create(testUserId, {
        name: 'Mixto',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 400.00,
        type: TransactionType.Gasto,
        date: '2024-01-15T12:00:00',
      });

      // First split
      TransactionService.split(tx.id, testUserId, [
        { categoryId: testCategoryId, amount: 200.00 },
        { categoryId: testCategory2Id, amount: 200.00 },
      ]);

      // Re-split with different distribution
      const newSplits = TransactionService.split(tx.id, testUserId, [
        { categoryId: testCategoryId, amount: 100.00 },
        { categoryId: testCategory2Id, amount: 300.00 },
      ]);

      expect(newSplits).toHaveLength(2);
      expect(newSplits[0]!.amount).toBe(100.00);
      expect(newSplits[1]!.amount).toBe(300.00);
    });
  });

  // =========================================
  // getById()
  // =========================================

  describe('getById()', () => {
    it('debe retornar la transacción con sus splits', () => {
      const tx = TransactionService.create(testUserId, {
        name: 'Con Splits',
        accountId: testAccountId,
        categoryId: testCategoryId,
        amount: 600.00,
        type: TransactionType.Gasto,
        date: '2024-01-15T12:00:00',
      });

      TransactionService.split(tx.id, testUserId, [
        { categoryId: testCategoryId, amount: 400.00 },
        { categoryId: testCategory2Id, amount: 200.00 },
      ]);

      const result = TransactionService.getById(tx.id, testUserId);
      expect(result).not.toBeNull();
      expect(result!.name).toBe('Con Splits');
      expect(result!.splits).toHaveLength(2);
    });

    it('debe retornar null si la transacción no existe', () => {
      const result = TransactionService.getById(99999, testUserId);
      expect(result).toBeNull();
    });
  });

  describe('subcategoryId (P2.3)', () => {
    function seedSub(categoryId: number, name: string): number {
      return getDb().insert(subcategories).values({ categoryId, name, createdAt: new Date().toISOString() }).returning().get().id;
    }

    it('persists a subcategory that belongs to the category on create', () => {
      const subId = seedSub(testCategoryId, 'Sub A');
      const tx = TransactionService.create(testUserId, {
        name: 'Con subcat', accountId: testAccountId, categoryId: testCategoryId, subcategoryId: subId,
        amount: 100, type: TransactionType.Gasto, date: '2024-01-01T00:00:00.000Z',
      });
      expect(tx.subcategoryId).toBe(subId);
    });

    it('rejects a subcategory that belongs to a DIFFERENT category', () => {
      const otherSub = seedSub(testCategory2Id, 'Other Sub');
      expect(() => TransactionService.create(testUserId, {
        name: 'Bad subcat', accountId: testAccountId, categoryId: testCategoryId, subcategoryId: otherSub,
        amount: 100, type: TransactionType.Gasto, date: '2024-01-01T00:00:00.000Z',
      })).toThrow(TransactionError);
    });

    it('clears the subcategory when the category changes and no new subcategory is given', () => {
      const subId = seedSub(testCategoryId, 'Sub B');
      const tx = TransactionService.create(testUserId, {
        name: 'Switch cat', accountId: testAccountId, categoryId: testCategoryId, subcategoryId: subId,
        amount: 100, type: TransactionType.Gasto, date: '2024-01-01T00:00:00.000Z',
      });
      const updated = TransactionService.update(tx.id, testUserId, { categoryId: testCategory2Id });
      expect(updated.subcategoryId).toBeNull();
    });

    it('clears the subcategory when explicitly set to null', () => {
      const subId = seedSub(testCategoryId, 'Sub C');
      const tx = TransactionService.create(testUserId, {
        name: 'Explicit clear', accountId: testAccountId, categoryId: testCategoryId, subcategoryId: subId,
        amount: 100, type: TransactionType.Gasto, date: '2024-01-01T00:00:00.000Z',
      });
      const updated = TransactionService.update(tx.id, testUserId, { subcategoryId: null });
      expect(updated.subcategoryId).toBeNull();
    });
  });

  describe('clearSplits (P2.3)', () => {
    it('removes all splits for a transaction', () => {
      const tx = TransactionService.create(testUserId, {
        name: 'Splittable', accountId: testAccountId, categoryId: testCategoryId,
        amount: 100, type: TransactionType.Gasto, date: '2024-01-01T00:00:00.000Z',
      });
      TransactionService.split(tx.id, testUserId, [
        { categoryId: testCategoryId, amount: 60 },
        { categoryId: testCategory2Id, amount: 40 },
      ]);
      expect(TransactionService.getById(tx.id, testUserId)!.splits).toHaveLength(2);

      TransactionService.clearSplits(tx.id, testUserId);
      expect(TransactionService.getById(tx.id, testUserId)!.splits).toHaveLength(0);
    });

    it('throws for a transaction that is not the user\'s', () => {
      expect(() => TransactionService.clearSplits(99999, testUserId)).toThrow(TransactionError);
    });
  });
});
