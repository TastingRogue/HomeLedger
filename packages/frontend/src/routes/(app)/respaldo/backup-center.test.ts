import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import BackupPage from './+page.svelte';
import Harness from '#lib/themes/cyberpunk/workspace/BackupHarness.test.svelte';
import { userProfile } from '#lib/stores/user.ts';
import { setLocale } from '#lib/stores/preferences.ts';
const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), blob: vi.fn(), snapshots: vi.fn(), create: vi.fn(), restore: vi.fn(), upload: vi.fn() }));
vi.mock('$app/env', () => ({ browser: false }));
vi.mock('#lib/api/client.ts', async importOriginal => ({ ...(await importOriginal<typeof import('#lib/api/client.ts')>()), apiGet: api.get, apiPut: api.put, apiPost: api.post, apiFetchBlob: api.blob }));
vi.mock('#lib/api/backup.ts', () => ({ getBackupHistory: vi.fn(async () => []), exportBackup: vi.fn(), importBackup: vi.fn(), previewImport: vi.fn(), listSnapshots: api.snapshots, createSnapshot: api.create, restoreSnapshot: api.restore, uploadSnapshot: api.upload }));
beforeEach(() => {
  vi.clearAllMocks(); setLocale('en');
  userProfile.set({ id: 1, name: 'Review', email: 'review@example.com', role: 'admin' });
  api.get.mockResolvedValue({ enabled: true, frequency: 'daily', retention: 7, cron: '0 3 * * *', timezone: 'UTC' });
  api.snapshots.mockResolvedValue([{ name: 'homeledger-test.db.gz', size: 1000, createdAt: '2026-12-11T12:00:00Z' }]);
  api.create.mockResolvedValue({ rotatedOut: 0 });
  api.put.mockImplementation(async (_url, body) => body);
});
describe('single backup center', () => {
  it.each(['normal', 'cyberpunk'] as const)('offers both scopes in %s, with admin tools only after choosing the database', async theme => {
    if (theme === 'normal') render(BackupPage); else render(Harness);
    expect(await screen.findByRole('button', { name: /My data · JSON/ })).toBeVisible();
    expect(api.snapshots).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: /All users · Database/ }));
    expect(await screen.findByText('homeledger-test.db.gz')).toBeVisible();
    expect(screen.getByText(/Does not include receipt files/)).toBeVisible();
    expect(api.get).toHaveBeenCalledWith('/backup/schedule');
    await fireEvent.click(screen.getByRole('button', { name: 'Create backup now' }));
    await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
    await fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('ENTIRE database');
    const confirm = screen.getByRole('dialog').querySelector('.btn-danger-solid') as HTMLButtonElement;
    expect(confirm).toBeDisabled();
    expect(api.restore).not.toHaveBeenCalled();
  });
  it.each(['normal', 'cyberpunk'] as const)('validates uploaded backups before explicit restoration in %s', async theme => {
    api.upload.mockResolvedValue({ snapshot: { name: 'homeledger-upload.db.gz', size: 20, createdAt: '2026-12-11T12:00:00Z' }, users: 2, accounts: 5 });
    api.restore.mockResolvedValue({ message: 'Restored' });
    if (theme === 'normal') render(BackupPage); else render(Harness);
    await fireEvent.click(await screen.findByRole('button', { name: /All users · Database/ }));
    const file = new File(['backup'], 'my-backup.db.gz');
    await fireEvent.change(screen.getByLabelText('Restore from file'), { target: { files: [file] } });
    expect(await screen.findByText('Valid backup: 2 users · 5 accounts.')).toBeVisible();
    expect(api.restore).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    const confirm = dialog.querySelector('.btn-danger-solid') as HTMLButtonElement;
    expect(confirm).toBeDisabled();
    await fireEvent.input(dialog.querySelector('input')!, { target: { value: 'RESTORE' } });
    await fireEvent.click(confirm);
    await waitFor(() => expect(api.restore).toHaveBeenCalledWith('homeledger-upload.db.gz', true));
  });
  it('does not expose or fetch database backups for a regular user', async () => {
    userProfile.set({ id: 2, name: 'User', email: 'user@example.com', role: 'user' });
    render(BackupPage);
    expect(await screen.findByRole('button', { name: /My data · JSON/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: /All users · Database/ })).not.toBeInTheDocument();
    expect(api.snapshots).not.toHaveBeenCalled();
  });
});
