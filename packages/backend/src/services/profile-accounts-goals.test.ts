import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import sharp from 'sharp';
import * as schema from '../db/schema.js';
import * as connection from '../db/connection.js';
import { GoalService } from './goal.service.js';
import { AccountService } from './account.service.js';
import { BackupService } from './backup.service.js';
import { authRoutes } from '../routes/v1/auth.routes.js';
import { accountRoutes } from '../routes/v1/accounts.routes.js';

let sqlite: Database.Database;
const now = '2026-12-12T12:00:00.000Z';
const goal = { name: 'Savings', targetAmount: 1000, type: 'Lista de Deseos' as const };
function account(id: number, balance = 100, userId = 1, rate = 1) {
  connection.getDb().insert(schema.accounts).values({ id, userId, name: `Account ${id}`, type: 'Débito', initialBalance: balance, exchangeRate: rate, createdAt: now, updatedAt: now }).run();
}
function tx(amount: number, date = '2026-12-10', type: 'Gasto' | 'Ingreso' = 'Gasto', status: 'posted' | 'pending' = 'posted', accountId = 1) {
  connection.getDb().insert(schema.transactions).values({ userId: 1, accountId, categoryId: 1, name: 'Test', amount, type, status, date, createdAt: now, updatedAt: now }).run();
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(now));
  sqlite = new Database(':memory:'); const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: fileURLToPath(new URL('../db/migrations', import.meta.url)) });
  sqlite.exec('ALTER TABLE attachments ADD COLUMN transfer_id integer; ALTER TABLE attachments ADD COLUMN original_name text;');
  vi.spyOn(connection, 'getDb').mockReturnValue(db); vi.spyOn(connection, 'getSqlite').mockReturnValue(sqlite);
  for (const id of [1, 2]) db.insert(schema.users).values({ id, email: `user${id}@example.test`, name: 'User', passwordHash: 'hash', createdAt: now, updatedAt: now }).run();
  db.insert(schema.categories).values({ id: 1, userId: 1, name: 'Expenses', createdAt: now }).run();
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); sqlite.close(); });

describe('automatic goals', () => {
  it('sums three accounts once, converts currency, tracks changes and internal transfers', async () => {
    account(1, 100); account(2, 200); account(3, 300, 1, 2);
    const result = GoalService.create(1, { ...goal, trackingMode: 'accounts', linkedAccountIds: [1, 2, 3, 1] });
    expect(result.savedAmount).toBe(900); expect(result.linkedAccountIds).toEqual([1, 2, 3]);
    connection.getDb().insert(schema.transfers).values({ userId: 1, sourceAccountId: 1, destinationAccountId: 2, name: 'Move', amount: 25, date: now, createdAt: now }).run();
    expect(GoalService.getById(result.id, 1)?.savedAmount).toBe(900);
    tx(200, '2026-12-10', 'Ingreso');
    expect(GoalService.getById(result.id, 1)?.status).toBe('Completada');
    expect(GoalService.listActive(1)).toHaveLength(0);
    tx(400); expect(GoalService.listActive(1)).toHaveLength(1);
    await AccountService.deactivate(3, 1);
    expect(GoalService.getById(result.id, 1)?.savedAmount).toBe(700);
    expect(() => GoalService.fund(result.id, 1, { amount: 1 })).toThrow('automatically');
    expect(() => GoalService.withdraw(result.id, 1, { amount: 1 })).toThrow('automatically');
  });
  it('rejects foreign, missing and credit accounts', () => {
    account(1); account(2, 100, 2);
    sqlite.prepare("UPDATE accounts SET type = 'Crédito' WHERE id = 1").run();
    for (const ids of [[], [1], [2], [999]]) expect(() => GoalService.create(1, { ...goal, trackingMode: 'accounts', linkedAccountIds: ids })).toThrow();
  });
  it('preserves manual contributions when changing tracking mode', () => {
    account(1, 400);
    const result = GoalService.create(1, goal); GoalService.fund(result.id, 1, { amount: 75 });
    expect(GoalService.update(result.id, 1, { trackingMode: 'accounts', linkedAccountIds: [1] }).savedAmount).toBe(400);
    expect(GoalService.update(result.id, 1, { trackingMode: 'manual' }).savedAmount).toBe(75);
  });
  it('tracks posted monthly expenses through today, excluding transfers, income, pending and future entries', () => {
    account(1); account(2, 100, 1, 2);
    tx(20); tx(30, '2026-12-01', 'Gasto', 'posted', 2);
    tx(100, '2026-11-30'); tx(100, '2026-12-13'); tx(100, '2026-12-10', 'Ingreso'); tx(100, '2026-12-10', 'Gasto', 'pending');
    const result = GoalService.create(1, { ...goal, targetAmount: 70, trackingMode: 'monthly_expenses' });
    expect(result).toMatchObject({ savedAmount: 80, period: '2026-12', status: 'Activa', trackingState: 'over_limit' });
    vi.setSystemTime(new Date('2027-01-01T12:00:00Z'));
    expect(GoalService.getById(result.id, 1)).toMatchObject({ savedAmount: 0, period: '2027-01', trackingState: 'within_limit' });
  });
  it('remaps linked accounts during personal backup restore into a different user', () => {
    account(1, 321); GoalService.create(1, { ...goal, trackingMode: 'accounts', linkedAccountIds: [1] });
    const backup = BackupService.export(1); BackupService.import(2, backup, true);
    const restored = GoalService.list(2)[0]!;
    expect(restored.savedAmount).toBe(321); expect(restored.linkedAccountIds).not.toEqual([1]);
    expect(GoalService.list(1)[0]!.savedAmount).toBe(321);
  });
});

describe('account reactivation', () => {
  it('restores balances/history, rejects name collisions and prevents cross-user reactivation', async () => {
    account(1, 500); tx(50); await AccountService.deactivate(1, 1);
    account(2); sqlite.prepare("UPDATE accounts SET name = 'Account 1' WHERE id = 2").run();
    await expect(AccountService.reactivate(1, 1)).rejects.toMatchObject({ code: 'DUPLICATE_ACCOUNT_NAME' });
    await expect(AccountService.reactivate(1, 2)).rejects.toMatchObject({ code: 'ACCOUNT_NOT_FOUND' });
    await AccountService.reactivate(1, 1, 'Restored');
    expect(AccountService.calculateBalanceSync(1)).toBe(450);
    expect(await AccountService.getActive(1, 'Inactivo')).toHaveLength(0);
  });
  it('exposes inactive accounts and reactivation through authenticated routes', async () => {
    account(1); await AccountService.deactivate(1, 1);
    const app = Fastify(); app.addHook('onRequest', async request => { Object.assign(request, { user: { userId: 1, role: 'user' } }); });
    await app.register(accountRoutes, { prefix: '/accounts' });
    try {
      expect((await app.inject('/accounts?status=Inactivo')).json().data).toHaveLength(1);
      expect((await app.inject({ method: 'PATCH', url: '/accounts/1/reactivate', payload: {} })).statusCode).toBe(200);
      expect((await app.inject('/accounts')).json().data).toHaveLength(1);
    } finally { await app.close(); }
  });
});

describe('profile photo', () => {
  it('normalizes uploaded photos, updates only the signed-in profile and removes the photo', async () => {
    const app = Fastify(); app.addHook('onRequest', async request => { Object.assign(request, { user: { userId: 1, role: 'user' } }); });
    await app.register(authRoutes, { prefix: '/auth' });
    try {
      const png = await sharp({ create: { width: 10, height: 15, channels: 3, background: '#3388ff' } }).png().toBuffer();
      const response = await app.inject({ method: 'PUT', url: '/auth/me', payload: { name: 'Updated', avatar: `data:image/png;base64,${png.toString('base64')}` } });
      expect(response.statusCode).toBe(200); expect(response.json().data.avatar).toMatch(/^data:image\/jpeg;base64,/);
      expect((await app.inject('/auth/me')).json().data.name).toBe('Updated');
      expect(sqlite.prepare('SELECT name FROM users WHERE id = 2').get()).toEqual({ name: 'User' });
      expect((await app.inject({ method: 'PUT', url: '/auth/me', payload: { avatar: 'data:image/png;base64,AAAA' } })).statusCode).toBe(400);
      expect((await app.inject({ method: 'PUT', url: '/auth/me', payload: { avatar: null } })).json().data.avatar).toBeNull();
    } finally { await app.close(); }
  });
});
