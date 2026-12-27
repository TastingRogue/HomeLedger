import { userProfile } from '#lib/stores/user.ts';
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
    if (path === '/budgets/overview') return { totalAllocated: 0, totalSpent: 0, categories: [], tags: [] };
    return [];
  });
});

it.each(['normal', 'cyberpunk'] as const)('uses the all-category monthly overview with rollover and uncapped overspending in %s (#39)', async theme => {
  const fallback = vi.mocked(apiGet).getMockImplementation()!;
  vi.mocked(apiGet).mockImplementation(async (path, ...args) => {
    if (path === '/categories') return [{ id: 2, name: 'Salary', type: 'Ingreso' }, { id: 3, name: 'Food', type: 'Gasto' }, { id: 4, name: 'Bills', type: 'Gasto' }];
    if (path === '/budgets/overview') return { totalAllocated: 300, totalSpent: 400, tags: [], categories: [
      { categoryId: 2, allocated: 1000, spent: 1000, rollover: 0 },
      { categoryId: 3, allocated: 100, spent: 150, rollover: 25 },
      { categoryId: 4, allocated: 200, spent: 250, rollover: 25 },
    ] };
    return fallback(path, ...args);
  });
  const { container } = theme === 'normal' ? render(Dashboard) : render(Harness);
  await waitFor(() => expect(container.querySelector('.budget-overview-total')).toHaveTextContent('All Categories'));
  expect(container.querySelector('.budget-overview-total')).toHaveTextContent('400.00');
  expect(container.querySelector('.budget-overview-total')).toHaveTextContent('350.00');
  expect([...container.querySelectorAll('.bi-name')].map(el => el.textContent)).toEqual(['Bills', 'Food']);
  expect(container.querySelectorAll('.sc-value')[4]).toHaveTextContent('-');
  expect(apiGet).toHaveBeenCalledWith('/budgets/overview', { month: expect.stringMatching(/^\d{4}-\d{2}$/) });
  expect(apiGet).not.toHaveBeenCalledWith('/budgets');
  expect(screen.getByRole('checkbox', { name: 'Forecast (dotted)' })).toBeChecked();
  await fireEvent.click(screen.getByRole('checkbox', { name: 'Previous month (dashed)' }));
  expect(screen.getByRole('checkbox', { name: 'Previous month (dashed)' })).toBeChecked();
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

  it.each(['normal','cyberpunk'] as const)('shows each upcoming payment in its account currency in %s (#54)', async theme => {
    const fallback = vi.mocked(apiGet).getMockImplementation()!;
    vi.mocked(apiGet).mockImplementation(async (path, ...args) => {
      if (path === '/accounts') return [{ id: 1, currency: 'EUR', exchangeRate: 0.835, name: 'Euro' }];
      if (path === '/subscriptions/calendar') return [
        { id: 1, accountId: 1, name: 'Euro plan', amount: 10, daysRemaining: 1 },
        { id: 2, accountId: 2, name: 'Euro card', amount: 15, currency: 'EUR', daysRemaining: 2 },
        { id: 3, accountId: 3, name: 'Local plan', amount: 20, daysRemaining: 3 },
      ];
      return fallback(path, ...args);
    });
    localStorage.setItem('sf_preferences', JSON.stringify({ currency: 'GBP' }));
    try {
      const { container } = theme === 'normal' ? render(Dashboard) : render(Harness);
      await screen.findByText('Euro plan');
      expect([...container.querySelectorAll('.pi-amount')].map(el => el.textContent)).toEqual(['€10.00','€15.00','£20.00']);
    } finally {
      localStorage.removeItem('sf_preferences');
    }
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

it.each(['normal', 'cyberpunk'] as const)('orders all 15 upcoming payments before limiting in %s (#28)', async theme => {
  const fallback = vi.mocked(apiGet).getMockImplementation()!;
  const days = [1, 2, 26, 29, 7, 5, 18, 14, 13, 12, 11, 10, 9, 8, 6];
  vi.mocked(apiGet).mockImplementation(async (path, ...args) => path === '/subscriptions/calendar'
    ? days.map((day, i) => ({ id: i + 1, name: `Payment ${day}`, daysRemaining: day, amount: 10 }))
    : fallback(path, ...args));
  const { container } = theme === 'normal' ? render(Dashboard) : render(Harness);
  await waitFor(() => expect(container.querySelectorAll('.payment-item')).toHaveLength(4));
  expect([...container.querySelectorAll('.pi-name')].map(el => el.textContent)).toEqual(['Payment 1', 'Payment 2', 'Payment 5', 'Payment 6']);
});

it.each(['normal', 'cyberpunk'] as const)('excludes investments from available funds in %s (#27)', async theme => {
  const fallback = vi.mocked(apiGet).getMockImplementation()!;
  vi.mocked(apiGet).mockImplementation(async (path, ...args) => path === '/accounts' ? [
    { id: 1, name: 'Checking', type: 'Débito', initialBalance: 100 },
    { id: 2, name: 'Savings', type: 'Inversión', initialBalance: 200, exchangeRate: 2 },
    { id: 3, name: 'Credit', type: 'Crédito', initialBalance: -50 },
  ] : fallback(path, ...args));
  const { container } = theme === 'normal' ? render(Dashboard) : render(Harness);
  await waitFor(() => expect(container.querySelectorAll('.sc-value')[0]).toHaveTextContent('450.00'));
  expect(container.querySelectorAll('.sc-value')[1]).toHaveTextContent('100.00');
});

it('remembers hidden panels and dismissed invitations per profile', async () => {
  const key = 'hl-dashboard-73';
  localStorage.setItem(key + '-first', String(Date.now() - 31 * 86400000));
  userProfile.set({ id: 73, name: 'Sam', role: 'user', email: 'sam@example.test' });
  try {
    const { container } = render(Dashboard);
    const invitation = await screen.findByText(/Has HomeLedger helped/);
    await fireEvent.click(invitation.querySelector('button') as HTMLButtonElement);
    await fireEvent.click(container.querySelector('.dashboard-options summary') as HTMLElement);
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Accounts' }));
    expect(JSON.parse(localStorage.getItem(key) ?? '[]')).toEqual(['invite', 'dashboard.accounts']);
    expect(screen.queryByRole('heading', { name: 'Accounts' })).toBeNull();
    userProfile.set({ id: 74, name: 'Lee', role: 'user', email: 'lee@example.test' });
    expect(await screen.findByRole('heading', { name: 'Accounts' })).toBeVisible();
    expect(screen.queryByText(/Has HomeLedger helped/)).toBeNull();
  } finally {
    userProfile.set(null);
    localStorage.clear();
  }
});
