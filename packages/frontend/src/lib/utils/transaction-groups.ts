import type { Transaction } from '@homeledger/shared';

import { getIntlTag, DEFAULT_LOCALE, type SupportedLocale } from '../i18n/registry';
import { transactionDate } from './dashboard-period';

export interface MonthGroup {
  key: string;
  label: string;
  total: number;
  transactions: Transaction[];
}

/** Group local calendar months, newest first, without changing transaction order. */
export function groupTransactionsByMonth(
  transactions: Transaction[],
  amountForTotal: (transaction: Transaction) => number = tx => Math.abs(tx.amount),
  locale: SupportedLocale = DEFAULT_LOCALE,
): MonthGroup[] {
  const groups = new Map<string, Transaction[]>();
  for (const transaction of transactions) {
    const date = transactionDate(transaction.date);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const group = groups.get(key) ?? [];
    group.push(transaction);
    groups.set(key, group);
  }
  return Array.from(groups.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, items]) => {
      const [year, month = '1'] = key.split('-');
      return {
        key,
        label: new Intl.DateTimeFormat(getIntlTag(locale), { month: 'short', year: 'numeric' }).format(new Date(Number(year), Number(month) - 1, 1)),
        total: items.reduce((sum, tx) => sum + amountForTotal(tx), 0),
        transactions: items,
      };
    });
}
