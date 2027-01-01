import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AccountType, TransactionType } from '@homeledger/shared';
import { getDb, initializeDatabase, closeDatabase } from '../db/connection.js';
import { users, transactions, categories, rules, transactionAudit } from '../db/schema.js';
import { setInstanceCurrency } from '../config/currency.js';
import { AccountService } from './account.service.js';
import { TransactionService } from './transaction.service.js';
import { WebhookService } from './webhook.service.js';
import { RulesEngineService } from './rules-engine.service.js';
import { saveQuote } from './fx.js';
import { batchSchema, importBatch } from './automation-import.js';

let dir: string, user: number, other: number, categoryId: number, accountId: number;
const row = {
  externalId: 'bank-1',
  amount: 10,
  date: '2026-01-10',
  name: 'Coffee',
  type: 'expense',
};
const account = { name: 'Everyday', type: AccountType.Debito, initialBalance: 0, currency: 'GBP' };
function batch(rows: unknown[], opts = {}) {
  return batchSchema.parse({
    source: 'BankSync',
    accountId,
    currency: 'GBP',
    transactions: rows,
    ...opts,
  });
}
const list = () => getDb().select().from(transactions).all();
const save = (rows: unknown[], opts = {}) =>
  importBatch(user, batch(rows, { preview: false, ...opts }));
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'hl-batch-'));
  vi.stubEnv('DATA_DIR', dir);
  initializeDatabase();
  setInstanceCurrency('GBP');
  const now = new Date().toISOString();
  function seed(name: string) {
    return getDb()
      .insert(users)
      .values({
        name,
        email: name + '@example.org',
        passwordHash: 'unused',
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get().id;
  }
  user = seed('me');
  other = seed('other');
  categoryId = getDb()
    .insert(categories)
    .values({ name: 'Dining', type: 'Gasto', userId: user, createdAt: now })
    .returning()
    .get().id;
  getDb()
    .insert(categories)
    .values({ name: 'Other', key: 'uncategorized', userId: user, createdAt: now })
    .run();
  accountId = (await AccountService.create(user, account)).id;
  vi.spyOn(WebhookService, 'deliver').mockImplementation(async () => {});
});
afterEach(() => {
  closeDatabase();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

it('previews without writes and counts rule matches, audit entries and webhooks once on retry', () => {
  RulesEngineService.create(user, {
    name: 'Cafés',
    priority: 1,
    enabled: true,
    conditions: [{ field: 'name', operator: 'contains', value: 'Coffee' }],
    actions: [
      { type: 'setCategory', value: categoryId },
      { type: 'setType', value: 'Ingreso' },
    ],
  });
  const matches = () => getDb().select().from(rules).get()?.matchCount;
  const request = batch([row, row]);
  expect(importBatch(user, request).results).toMatchObject([
    { status: 'ready', categoryId, categorySource: 'rule' },
    { status: 'duplicate' },
  ]);
  expect(matches()).toBe(0);
  expect(list()).toHaveLength(0);
  expect(WebhookService.deliver).not.toHaveBeenCalled();
  expect(save([row, row]).counts).toMatchObject({ created: 1, duplicate: 1 });
  expect(save([row], { source: 'banksync' }).counts.duplicate).toBe(1);
  expect(list()).toMatchObject([{ categoryId, type: 'Gasto', amount: 10 }]);
  expect(matches()).toBe(1);
  expect(getDb().select().from(transactionAudit).all()).toHaveLength(1);
  expect(WebhookService.deliver).toHaveBeenCalledTimes(1);
});
it('protects legacy entries and distinguishes similar purchases from changed references', () => {
  TransactionService.create(user, { ...row, type: TransactionType.Gasto, accountId, categoryId });
  const next = { ...row, externalId: '2' };
  expect(save([next]).counts.review).toBe(1);
  expect(save([{ ...next, allowSimilar: true }]).counts.created).toBe(1);
  expect(save([{ ...next, amount: 12, allowSimilar: true }]).results[0]).toMatchObject({
    status: 'review',
    code: 'REFERENCE_CONFLICT',
  });
  expect(save([{ ...next, allowSimilar: true }]).counts.duplicate).toBe(1);
  expect(list()).toHaveLength(2);
});
it('isolates accounts, users, and categories and rejects incorrect currency', async () => {
  expect(() => importBatch(other, batch([row]))).toThrow();
  expect(() => save([row], { currency: 'USD' })).toThrow();
  const foreign = getDb()
    .insert(categories)
    .values({ name: 'Private', userId: other, createdAt: new Date().toISOString() })
    .returning()
    .get();
  expect(save([{ ...row, categoryId: foreign.id }, row]).counts).toMatchObject({
    rejected: 1,
    created: 1,
  });
  const id = (await AccountService.create(user, { ...account, name: 'Travel' })).id;
  expect(save([row], { accountId: id }).counts.created).toBe(1);
  expect(list()).toHaveLength(2);
});
it('validates each row, keeps valid entries and refuses ambiguous input', () => {
  expect(() => batch(Array(101).fill(row))).toThrow();
  expect(() => batch([row], { preview: 'false' })).toThrow();
  const result = save([
    { ...row, amount: 0.001 },
    { ...row, date: '2026-02-30' },
    { ...row, externalId: '' },
    { ...row, type: 'income', categoryId },
    { ...row, currency: 'EUR' },
    null,
    { ...row, type: 'Ingreso' },
  ]);
  expect(result.counts).toMatchObject({ rejected: 6, created: 1 });
  expect(list()).toMatchObject([{ type: 'Ingreso' }]);
});
it('snapshots the applicable dated rate and rejects missing quotes', async () => {
  saveQuote(user, { base: 'GBP', currency: 'EUR', effective: '2026-01-05', rate: 0.85 });
  const euro = (await AccountService.create(user, { ...account, currency: 'EUR', name: 'Euro' }))
    .id;
  const opts = { accountId: euro, currency: 'EUR' };
  const rows = [{ ...row, date: '2026-01-01' }, row];
  expect(importBatch(user, batch(rows, opts)).counts).toMatchObject({ ready: 1, rejected: 1 });
  expect(save(rows, opts).results[0]).toMatchObject({ code: 'FX_MISSING' });
  saveQuote(user, { base: 'GBP', currency: 'EUR', effective: '2026-02-01', rate: 0.92 });
  expect(list()).toMatchObject([{ fxRate: 0.85 }]);
});
it('rolls back unexpected failures without sending events', () => {
  const original = TransactionService.create;
  vi.spyOn(TransactionService, 'create')
    .mockImplementationOnce(original)
    .mockImplementationOnce(() => {
      throw Error('write failed');
    });
  expect(() => save([row, { ...row, name: 'Tea', externalId: '2' }])).toThrow('write failed');
  expect(list()).toHaveLength(0);
  expect(WebhookService.deliver).not.toHaveBeenCalled();
});
