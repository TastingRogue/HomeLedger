export type TransactionView = 'gallery' | 'table';
const key = 'sf_transactions_view';

export function readTransactionView(fallback: TransactionView): TransactionView {
  try {
    const value = localStorage.getItem(key);
    return value === 'gallery' || value === 'table' ? value : fallback;
  } catch { return fallback; }
}

export function saveTransactionView(value: TransactionView): void {
  try { localStorage.setItem(key, value); } catch { /* Storage can be blocked. */ }
}
