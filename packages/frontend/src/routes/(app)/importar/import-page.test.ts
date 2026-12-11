import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { preferences } from '#lib/stores/preferences.ts';
import type { ImportPreview } from '#lib/api/backup.ts';
import type { ImportPreview as BankPreview } from '#lib/api/imports.ts';
import ImportPage from './+page.svelte';

const previewBackup = vi.hoisted(() => vi.fn());
const apiPost = vi.hoisted(() => vi.fn());
const bank = vi.hoisted(() => ({ upload: vi.fn(), preview: vi.fn(), confirm: vi.fn() }));
vi.mock('$app/env', () => ({ browser: true }));
vi.mock('#lib/api/client.ts', () => ({ apiPost }));
vi.mock('#lib/api/accounts.ts', () => ({ listAccounts: vi.fn(async () => [{ id: 1, name: 'QA account' }]) }));
vi.mock('#lib/api/backup.ts', () => ({ previewImport: previewBackup }));
vi.mock('#lib/api/imports.ts', () => ({
  getImportHistory: vi.fn(async () => []), uploadImport: bank.upload,
  previewImport: bank.preview, confirmImport: bank.confirm, undoImport: vi.fn(),
}));

const payload = { version: '1.2.0', exportedAt: '2026-11-04T12:00:00Z', data: { accounts: [], transactions: [] } };
function jsonFile(value: unknown = payload, name = 'test-backup.json') {
  const file = new File([JSON.stringify(value)], name, { type: 'application/json' });
  Object.defineProperty(file, 'text', { value: async () => JSON.stringify(value) });
  return file;
}
function deferredPreview<T = ImportPreview>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

describe('bank import and backup separation', () => {
  beforeEach(() => {
    preferences.set({ locale: 'en', currency: 'MXN' });
    previewBackup.mockReset();
    apiPost.mockReset().mockResolvedValue({ message: 'Restored' });
    bank.upload.mockReset(); bank.preview.mockReset(); bank.confirm.mockReset();
  });

  it('directs JSON backups to the single backup center without importing them', async () => {
    const { container } = render(ImportPage);
    await fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, { target: { files: [jsonFile()] } });
    expect(await screen.findByText('This is a JSON backup. Open Backups to preview and restore it safely.')).toBeVisible();
    expect(screen.getByRole('link', { name: /Open Backups/ })).toHaveAttribute('href', '/respaldo');
    expect(apiPost).not.toHaveBeenCalled();
    expect(previewBackup).not.toHaveBeenCalled();
    expect(bank.upload).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument();
  });

  it('ignores a stale bank preview and confirms only the current file session', async () => {
    const first = deferredPreview<BankPreview>(), second = deferredPreview<BankPreview>();
    bank.upload.mockResolvedValueOnce({ id: 11 }).mockResolvedValueOnce({ id: 22 });
    bank.preview.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    bank.confirm.mockResolvedValue({ sessionId: 22, importedCount: 1, matchedCount: 0, duplicateCount: 0, skippedCount: 0, transactions: [] });
    const makePreview = (id: number, name: string): BankPreview => ({
      sessionId: id, filename: name + '.csv', parser: 'generic', format: 'csv', detectedAccountId: 1,
      totalCount: 1, duplicateCount: 0, pendingMatchCount: 0, newCount: 1,
      transactions: [{ index: 0, date: '2026-11-04', normalizedDate: '2026-11-04', description: name, normalizedMerchant: name, amount: 10, type: 'expense', status: 'new' }],
    });
    const { container } = render(ImportPage);
    await fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, { target: { files: [new File(['csv'], 'old.csv')] } });
    await waitFor(() => expect(bank.preview).toHaveBeenCalledWith(11));
    await fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    await fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, { target: { files: [new File(['csv'], 'current.csv')] } });
    await waitFor(() => expect(bank.preview).toHaveBeenCalledWith(22));
    first.resolve(makePreview(11, 'Old movement'));
    await waitFor(() => expect(screen.getByRole('button', { name: /Importing|Confirm import/ })).toBeDisabled());
    expect(screen.queryByText('Old movement')).not.toBeInTheDocument();
    second.resolve(makePreview(22, 'Current movement'));
    expect(await screen.findByText('Current movement')).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Confirm import' }));
    await waitFor(() => expect(bank.confirm).toHaveBeenCalledWith(22, { accountId: 1, selectedTransactionIds: [0] }));
  });
});
