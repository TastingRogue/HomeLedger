import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import { preferences } from '#lib/stores/preferences.ts';
import InactiveAccounts from './InactiveAccounts.svelte';
import { listInactiveAccounts, reactivateAccount } from '#lib/api/accounts.ts';
vi.mock('#lib/api/accounts.ts', () => ({ listInactiveAccounts: vi.fn(), reactivateAccount: vi.fn() }));
beforeEach(() => { vi.resetAllMocks(); preferences.set({ locale: 'en', currency: 'USD' }); });
describe('Inactive accounts', () => {
  it('loads on demand and reactivates with the editable name', async () => {
    vi.mocked(listInactiveAccounts).mockResolvedValueOnce([{ id: 1, name: 'Old account', initialBalance: 250, currency: 'USD' } as never]).mockResolvedValue([]);
    vi.mocked(reactivateAccount).mockResolvedValue({} as never);
    const onchange = vi.fn().mockResolvedValue(undefined);
    render(InactiveAccounts, { onchange });
    expect(listInactiveAccounts).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: /Inactive accounts/ }));
    await fireEvent.input(await screen.findByDisplayValue('Old account'), { target: { value: 'Restored savings' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Reactivate' }));
    await waitFor(() => expect(reactivateAccount).toHaveBeenCalledWith(1, 'Restored savings'));
    await waitFor(() => expect(onchange).toHaveBeenCalledOnce());
    expect(await screen.findByRole('status')).toHaveTextContent('Account reactivated');
  });
});
