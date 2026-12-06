import { afterEach, expect, it, vi } from 'vitest';
import { readTransactionView, saveTransactionView } from './transaction-view';
afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

it('validates saved values and preserves a theme default when storage is invalid', () => {
  localStorage.setItem('sf_transactions_view', 'invalid');
  expect(readTransactionView('gallery')).toBe('gallery');
  expect(readTransactionView('table')).toBe('table');
  saveTransactionView('gallery');
  expect(readTransactionView('table')).toBe('gallery');
});

it('keeps the page usable when browser storage is blocked', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Blocked'); });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Blocked'); });
  expect(readTransactionView('table')).toBe('table');
  expect(() => saveTransactionView('gallery')).not.toThrow();
});
