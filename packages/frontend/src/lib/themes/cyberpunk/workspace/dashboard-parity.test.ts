import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import Dashboard from '../../../../routes/(app)/dashboard/+page.svelte';
import Harness from './DashboardHarness.test.svelte';
import { apiGet, apiPost } from '#lib/api/client.ts';
import { setLocale } from '#lib/stores/preferences.ts';
vi.mock('$app/env', () => ({ browser: false }));
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/dashboard') } }));
vi.mock('#lib/api/client.ts', () => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn(), apiUpload: vi.fn() }));
beforeEach(() => {
  vi.clearAllMocks(); setLocale('en');
  vi.mocked(apiGet).mockImplementation(async path => {
    if (path === '/reports/dashboard') return { monthlySummary: { totalIncome: 500, totalExpenses: 200 } };
    if (path === '/accounts') return [{ id: 1, name: 'Main account', type: 'Débito', calculatedBalance: 300 }];
    if (path === '/categories') return [{ id: 2, name: 'Salary', type: 'Ingreso' }];
    if (path === '/transactions') return { items: [] };
    if (path === '/reports/trends') return { entries: [] };
    return [];
  });
});
describe('Cyberpunk dashboard functional parity', () => {
  it.each(['normal', 'cyberpunk'] as const)('keeps native EUR cards and converted GBP totals in %s (#24)', async (theme) => {
    localStorage.setItem('sf_preferences', JSON.stringify({ currency: 'GBP' }));
    const fallback = vi.mocked(apiGet).getMockImplementation()!;
    vi.mocked(apiGet).mockImplementation(async (path, ...args) => path === '/accounts'
      ? [{ id: 1, name: 'Euro savings', type: 'D\u00e9bito', currency: 'EUR', initialBalance: 100, calculatedBalance: 100, exchangeRate: 0.835 }]
      : fallback(path, ...args));
    const { container } = theme === 'normal' ? render(Dashboard) : render(Harness);
    await waitFor(() => expect(container.querySelector('.am-balance')).toHaveTextContent('\u20ac100.00'));
    expect(container.querySelector('.sc-value')).toHaveTextContent('\u00a383.50');
    localStorage.clear();
  });

  it('shows original dashboard sections and actions by default, without Tools', async () => {
    render(Harness);
    expect(await screen.findByRole('button', { name: 'Add Expense' })).toBeVisible();
    for (const name of ['Add Income', 'Transfer', 'Add Goal', 'Attach Receipt']) expect(screen.getByRole('button', { name })).toBeVisible();
    for (const name of ['Upcoming Payments', 'Important Alerts', 'Accounts', 'Recent Transactions', 'Budgets', 'Goals', 'Transfers']) expect(screen.getByRole('heading', { name })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Tools' })).not.toBeInTheDocument();
  });
  it('retains quick income saving in the default dashboard', async () => {
    const { container } = render(Harness);
    await fireEvent.click(await screen.findByRole('button', { name: 'Add Income' }));
    expect(screen.getByRole('button', { name: 'Register Income' })).toBeVisible();
    await fireEvent.input(screen.getByLabelText('Source'), { target: { value: 'Test salary' } });
    await fireEvent.input(screen.getByLabelText('Amount'), { target: { value: '125' } });
    const form = container.querySelector('.modal-form');
    if (!form) throw new Error('Quick income form missing');
    await fireEvent.submit(form);
    await waitFor(() => expect(apiPost).toHaveBeenCalledWith('/transactions', expect.objectContaining({ name: 'Test salary', amount: 125, accountId: 1, categoryId: 2, type: 'Ingreso' })));
  });
});
