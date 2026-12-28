import { getTransactions, type Transaction, type TransactionFilters } from '#lib/api/transactions.ts';
import { transactionDate } from './dashboard-period';

/** Follow server pagination; a larger pageSize cannot bypass the API's cap. */
export async function allTransactions(filters: TransactionFilters = {}): Promise<Transaction[]> {
  const items: Transaction[] = [];
  for (let page = 1; ; page++) {
    const result = await getTransactions({ ...filters, page, pageSize: 100 });
    items.push(...result.items);
    if (items.length >= result.total || result.items.length === 0) return items;
  }
}

export function inMonth(date: string, year: number, month: number): boolean {
  const value = transactionDate(date);
  return value.getFullYear() === year && value.getMonth() === month;
}

export function inBaseCurrency<T extends { amount: number; accountId?: number; accountExchangeRate?: number }>(
  items: T[], accounts: { id: number; exchangeRate?: unknown }[],
): T[] {
  const rates = new Map(accounts.map(account => [account.id, Number(account.exchangeRate ?? 1)]));
  return items.map(item => ({ ...item, amount: item.amount * (item.accountExchangeRate ?? rates.get(item.accountId ?? 0) ?? 1) }));
}

/** Account balances stay native; use this only for consolidated base-currency totals. */
export function accountBalanceInBase(account: {
  calculatedBalance?: number; balance?: number; initialBalance: number; exchangeRate?: number;
}): number {
  const native = account.calculatedBalance ?? account.balance ?? account.initialBalance;
  return Math.round((native * (account.exchangeRate ?? 1) + Number.EPSILON) * 100) / 100;
}

/** Same totals in Accounts and Dashboard; investments are not spendable funds. */
export function accountSummary(accounts: (Parameters<typeof accountBalanceInBase>[0] & { type: string })[]) {
  return accounts.reduce((totals, account) => {
    const balance = accountBalanceInBase(account);
    totals.equity += balance;
    if (account.type === 'Crédito') totals.debt += Math.max(0, -balance);
    else if (account.type === 'Inversión') totals.investments += balance;
    else totals.available += balance;
    return totals;
  }, { equity: 0, available: 0, investments: 0, debt: 0 });
}
