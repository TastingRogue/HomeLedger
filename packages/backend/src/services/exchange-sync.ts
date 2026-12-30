import { z } from 'zod';
import { getSqlite } from '../db/connection.js';
import { getInstanceCurrency, SUPPORTED_CURRENCIES } from '../config/currency.js';
import { FxError, rateValue, saveQuote, today } from './fx.js';

export const syncSchema = z.object({
  currency: z.enum(SUPPORTED_CURRENCIES),
  base: z.enum(SUPPORTED_CURRENCIES),
  enabled: z.boolean(),
});
type Pair = z.infer<typeof syncSchema>;
type Subscription = { user_id: number; currency: string; base: string };

export function subscriptions(user: number) {
  return getSqlite().prepare('SELECT currency, checked, failed FROM exchange_sync WHERE user_id=? AND base=?')
    .all(user, getInstanceCurrency());
}

// One public request per currency pair, even on a shared installation.
const pending = new Map<string, Promise<{effective: string; rate: number}>>();
async function download(currency: string, base: string, date?: string): Promise<{effective:string; rate:number}> {
  const url = new URL('https://api.frankfurter.dev/v2/rates');
  url.search = new URLSearchParams({base:currency, quotes:base}).toString();
  if (date) url.searchParams.set('date',date);
  const response = await fetch(url, {signal:AbortSignal.timeout(8000), redirect:'error'});
  if (!response.ok) throw new Error('Provider unavailable');
  const [row] = z.array(z.object({
    date:z.iso.date(), base:z.literal(currency), quote:z.literal(base), rate:z.number().positive(),
  })).length(1).parse(await response.json());
  // The provider can be a calendar day ahead of the installation.
  if (row && !date && row.date > today()) return download(currency,base,today());
  if (!row || row.date > today()) throw new Error('Invalid date');
  return {effective:row.date, rate:rateValue.parse(Number(row.rate.toFixed(8)))};
}

export function referenceRate(currency: string, base: string) {
  const key = currency + '/' + base;
  let request = pending.get(key);
  if (!request) {
    request = download(currency, base).finally(() => pending.delete(key));
    pending.set(key, request);
  }
  return request;
}

async function refresh({user_id:user, currency, base}: Subscription) {
  const db = getSqlite();
  const request = referenceRate(currency,base);
  let failed = 0;
  try {
    const quote = await request;
    // An opt-out or restore while the provider was responding must win.
    if (db.open && db.prepare('SELECT 1 FROM exchange_sync WHERE user_id=? AND currency=? AND base=?').get(user,currency,base)) {
      saveQuote(user,{currency,base,...quote},[],'sync');
    }
  } catch {
    failed = 1;
  }
  if (db.open) db.prepare('UPDATE exchange_sync SET checked=?,failed=? WHERE user_id=? AND currency=? AND base=?')
    .run(today(),failed,user,currency,base);
}

export async function configureSync(user: number, pair: Pair) {
  const { currency, base, enabled } = pair;
  if (base !== getInstanceCurrency() || currency === base) throw new FxError('FX_INVALID');
  const db = getSqlite();
  if (!enabled) {
    db.prepare('DELETE FROM exchange_sync WHERE user_id=? AND currency=? AND base=?').run(user,currency,base);
    return;
  }
  db.prepare('INSERT OR IGNORE INTO exchange_sync(user_id,currency,base) VALUES(?,?,?)').run(user,currency,base);
  await refresh({user_id:user,currency,base});
}

export async function refreshDue() {
  const due = getSqlite().prepare(`SELECT s.* FROM exchange_sync s JOIN users u ON u.id=s.user_id
    WHERE u.disabled=0 AND s.base=? AND (s.checked IS NULL OR s.checked<>? OR s.failed=1)`)
    .all(getInstanceCurrency(),today()) as Subscription[];
  await Promise.all(due.map(refresh));
}
