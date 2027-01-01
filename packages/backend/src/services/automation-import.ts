import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { TransactionType } from '@homeledger/shared';
import { getDb, getSqlite } from '../db/connection.js';
import { accounts, categories, transactions } from '../db/schema.js';
import { UNCATEGORIZED_KEY } from '../db/seed.js';
import { createTransactionSchema } from '../validators/transaction.schema.js';
import { TransactionService, TransactionError } from './transaction.service.js';
import { RulesEngineService } from './rules-engine.service.js';
import { ImportService } from './import.service.js';
import { FxError, snapshotRate } from './fx.js';

export const batchSchema = z.strictObject({
  source: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{1,24}$/)
    .toLowerCase(),
  accountId: createTransactionSchema.shape.accountId,
  currency: z.string().regex(/^[A-Z]{3}$/),
  preview: z.boolean().default(true),
  transactions: z.array(z.unknown()).min(1).max(100),
});

const rowSchema = z.strictObject({
  ...createTransactionSchema.pick({ name: true, merchant: true, fxRate: true }).shape,
  externalId: z.string().trim().min(1).max(90),
  amount: z
    .number()
    .min(0.01)
    .max(999999999.99)
    .refine((n) => Number(n.toFixed(2)) === n),
  date: z.iso.date(),
  type: z
    .enum(['income', 'expense', 'Ingreso', 'Gasto'])
    .transform((t) =>
      t === 'income' || t === 'Ingreso' ? TransactionType.Ingreso : TransactionType.Gasto,
    ),
  categoryId: createTransactionSchema.shape.categoryId.optional(),
  allowSimilar: z.boolean().default(false),
});

type Batch = z.infer<typeof batchSchema>;
type Row = z.infer<typeof rowSchema>;
type Account = typeof accounts.$inferSelect;
type Result = {
  status: 'ready' | 'created' | 'duplicate' | 'review' | 'rejected';
  code?: string;
  id?: number;
  categoryId?: number;
  categorySource?: 'explicit' | 'rule' | 'uncategorized';
  fields?: string[];
};

function categorize(userId: number, account: Account, row: Row, preview: boolean) {
  let categoryId = row.categoryId;
  let categorySource: Result['categorySource'] = 'explicit';
  if (!categoryId) {
    const match = RulesEngineService.evaluate(
      userId,
      {
        id: 0,
        name: row.name,
        amount: row.amount,
        merchant: row.merchant,
        accountName: account.name,
      },
      !preview,
    );
    // Only use categorization. A bank's debit/credit direction must never be reversed by a rule.
    const actions = match?.actions ?? [];
    const category = actions.some((a) => a.type === 'ignore')
      ? undefined
      : actions.filter((a) => a.type === 'setCategory').at(-1);
    categoryId = category ? Number(category.value) : undefined;
    categorySource = category ? 'rule' : 'uncategorized';
  }
  const selected = getDb()
    .select()
    .from(categories)
    .where(
      and(
        eq(categories.userId, userId),
        categoryId === undefined
          ? eq(categories.key, UNCATEGORIZED_KEY)
          : eq(categories.id, categoryId),
      ),
    )
    .get();
  if (!selected || (selected.type !== 'Ambos' && selected.type !== row.type)) {
    throw new TransactionError('Choose a matching category', 'CATEGORY_REQUIRED');
  }
  return { categoryId: selected.id, categorySource };
}

export function importBatch(userId: number, batch: Batch) {
  const db = getDb();
  const sqlite = getSqlite();
  const seen = new Map<string, Row>();
  const similar = new Set<string>();
  function processRow(row: Row, account: Account): Result {
    const externalId = 'api:' + batch.source + ':' + row.externalId;
    const previous =
      seen.get(externalId) ??
      db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, account.id),
            eq(transactions.externalId, externalId),
          ),
        )
        .get();
    if (previous) {
      if (
        previous.amount !== row.amount ||
        previous.type !== row.type ||
        previous.date.slice(0, 10) !== row.date ||
        previous.name !== row.name
      ) {
        return { status: 'review', code: 'REFERENCE_CONFLICT' };
      }
      return { status: 'duplicate' };
    }
    const signature = JSON.stringify([row.date, row.amount, row.type, row.name]);
    if (
      !row.allowSimilar &&
      (similar.has(signature) ||
        ImportService.isDuplicate(userId, row.date, row.amount, row.name, account.id, row.type))
    ) {
      return { status: 'review', code: 'POSSIBLE_DUPLICATE' };
    }
    const category = categorize(userId, account, row, batch.preview);
    const date = row.date + 'T12:00:00';
    if (batch.preview) {
      snapshotRate(userId, account.id, date, row.fxRate);
      seen.set(externalId, row);
      similar.add(signature);
      return { status: 'ready', ...category };
    }
    const created = TransactionService.create(
      userId,
      {
        externalId,
        accountId: account.id,
        categoryId: category.categoryId,
        date,
        type: row.type,
        name: row.name,
        amount: row.amount,
        merchant: row.merchant,
        fxRate: row.fxRate,
      },
      false,
    );
    events.push(created);
    return { status: 'created', id: created.id, ...category };
  }

  const events: (typeof transactions.$inferSelect)[] = [];
  const execute = sqlite.transaction(() => {
    const account = db
      .select()
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, userId),
          eq(accounts.id, batch.accountId),
          eq(accounts.status, 'Activo'),
        ),
      )
      .get();
    if (!account) throw new TransactionError('Choose an active account', 'ACCOUNT_NOT_FOUND');
    if (account.currency !== batch.currency)
      throw new TransactionError('Check account currency', 'CURRENCY_MISMATCH');
    const save = sqlite.transaction((row: Row) => processRow(row, account));
    return batch.transactions.map((raw, index): Result & { index: number; externalId?: string } => {
      const parsed = rowSchema.safeParse(raw);
      if (!parsed.success)
        return {
          index,
          status: 'rejected',
          code: 'INVALID_ROW',
          fields: parsed.error.issues.flatMap((i) =>
            i.code === 'unrecognized_keys' ? i.keys : [String(i.path[0] ?? 'transaction')],
          ),
        };
      const ref = { index, externalId: parsed.data.externalId };
      try {
        return { ...ref, ...save(parsed.data) };
      } catch (error) {
        if (error instanceof TransactionError || error instanceof FxError) {
          return { ...ref, status: 'rejected', code: error.code };
        }
        throw error;
      }
    });
  });
  // Acquire the writer lock before checking references, including across processes.
  const results = batch.preview ? execute.deferred() : execute.immediate();
  for (const event of events) TransactionService.notifyCreated(userId, event);
  const counts = { ready: 0, created: 0, duplicate: 0, review: 0, rejected: 0 };
  for (const row of results) counts[row.status]++;
  return { preview: batch.preview, counts, results };
}
