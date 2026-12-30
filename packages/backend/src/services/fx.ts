import { z } from 'zod';
import { sql } from 'drizzle-orm';
import { getSqlite } from '../db/connection.js';
import { accounts, transactions } from '../db/schema.js';
import { getInstanceCurrency, SUPPORTED_CURRENCIES } from '../config/currency.js';

export const historicalRate = sql<number>`coalesce(${transactions.fxRate}, ${accounts.exchangeRate})`;
export const rateValue = z.number().min(0.00000001).max(100000000)
  .refine(value => Number(value.toFixed(8)) === value);
export const quoteSchema = z.object({
  currency: z.enum(SUPPORTED_CURRENCIES),
  base: z.enum(SUPPORTED_CURRENCIES),
  effective: z.iso.date(),
  rate: rateValue,
  source: z.enum(['manual','Frankfurter']).optional(),
});
type Quote = z.infer<typeof quoteSchema>;

export class FxError extends Error {
  constructor(public code: 'FX_MISSING' | 'FX_LOCKED' | 'FX_INVALID') { super(code); }
}

export function today() {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth()+1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
}

export function history(user: number): Quote[] {
  return getSqlite().prepare('SELECT currency, base, effective, rate, source FROM exchange_rates WHERE user_id=? ORDER BY effective DESC, currency')
    .all(user) as Quote[];
}

export function generalRate(user: number, currency: string, date = today()) {
  const row = getSqlite().prepare(`SELECT rate FROM exchange_rates WHERE user_id=? AND currency=? AND base=?
    AND effective<=? ORDER BY effective DESC LIMIT 1`).get(user, currency, getInstanceCurrency(), date.slice(0,10)) as {rate:number}|undefined;
  if (!row) throw new FxError('FX_MISSING');
  return row.rate;
}

export function saveQuote(user: number, data: unknown, adopt: number[] = [], origin: 'manual' | 'sync' | 'restore' = 'manual') {
  const quote = quoteSchema.parse(data);
  const db = getSqlite();
  db.transaction(() => {
    const {currency, base, effective, rate} = quote;
    if (base !== getInstanceCurrency() || currency === base || effective > today()) throw new FxError('FX_INVALID');
    const source = origin === 'restore' ? quote.source ?? 'manual' : origin === 'sync' ? 'Frankfurter' : 'manual';
    db.prepare(`INSERT INTO exchange_rates(user_id,currency,base,effective,rate,source) VALUES (?,?,?,?,?,?)
      ON CONFLICT(user_id,currency,base,effective) DO UPDATE SET rate=excluded.rate,source=excluded.source
      WHERE excluded.source='manual' OR exchange_rates.source='Frankfurter'`)
      .run(user,currency,base,effective,rate,source);
    for (const id of new Set(adopt)) {
      const result = db.prepare("UPDATE accounts SET rate_mode='general' WHERE user_id=? AND currency=? AND id=?")
        .run(user, currency, id);
      if (!result.changes) throw new FxError('FX_INVALID');
    }
    // Backdated quotes must not replace the latest valuation.
    db.prepare("UPDATE accounts SET exchange_rate=?,updated_at=? WHERE user_id=? AND currency=? AND rate_mode='general'")
      .run(generalRate(user,currency),new Date().toISOString(),user,currency);
  })();
}

export function snapshotRate(user: number, accountId: number, date: string, override?: number|null) {
  const row = getSqlite().prepare('SELECT currency, exchange_rate, rate_mode FROM accounts WHERE id=? AND user_id=?')
    .get(accountId,user) as {currency:string; exchange_rate:number; rate_mode:string}|undefined;
  if (!row) throw new FxError('FX_INVALID');
  if (override != null) {
    if (row.currency === getInstanceCurrency()) throw new FxError('FX_INVALID');
    return { fxRate: rateValue.parse(override), fxSource: 'manual' };
  }
  if (row.rate_mode === 'general') return { fxRate: generalRate(user,row.currency,date), fxSource: 'general' };
  if (!(row.exchange_rate > 0)) throw new FxError('FX_MISSING');
  return { fxRate: row.exchange_rate, fxSource: 'account' };
}

// Revalue only the same posted cash flows. This is not realized trading P&L.
export function exchangeImpact(user: number) {
  const end = today();
  const start = end.slice(0,7) + '-01';
  const base = getInstanceCurrency();
  const rows = getSqlite().prepare(`
    WITH flows AS (
      SELECT a.currency, a.exchange_rate, t.fx_rate, t.fx_source,
        CASE WHEN t.type='Ingreso' THEN t.amount ELSE -t.amount END AS amount
      FROM transactions t JOIN accounts a ON a.id=t.account_id AND a.user_id=t.user_id
      WHERE t.user_id=? AND a.currency<>? AND t.status='posted'
        AND t.date>=? AND t.date<=?
    )
    SELECT currency, round(sum(amount * coalesce(fx_rate,exchange_rate)),2) AS booked,
      round(sum(amount * exchange_rate),2) AS current,
      sum(CASE WHEN fx_source='migrated' OR fx_rate IS NULL THEN 1 ELSE 0 END) AS estimated
    FROM flows GROUP BY currency ORDER BY currency
  `).all(user,base,start,end+'T23:59:59.999Z');
  return {base,start,end,rows};
}
