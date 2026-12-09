import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import BudgetTracker from './BudgetTracker.svelte';
import { preferences } from '#lib/stores/preferences.ts';
import type { BudgetWithProgress } from '#lib/api/budgets.ts';
const mocks = vi.hoisted(() => ({ update: vi.fn(), list: vi.fn(), get: vi.fn() }));
vi.mock('#lib/api/budgets.ts', () => ({ updateBudget: mocks.update, listBudgets: mocks.list }));
vi.mock('#lib/api/client.ts', () => ({ apiGet: mocks.get }));
vi.mock('#lib/motion/index.ts', () => ({ modalPanel: () => ({ duration: 0 }), scrim: () => ({ duration: 0 }) }));
const budget: BudgetWithProgress = { id: 1, userId: 1, name: 'Household', period: 'Mensual', startDate: '2026-12-01', endDate: '2026-12-31', totalAllocated: 300, totalSpent: 90, expectedIncome: 1000, totalIncome: 900, totalExpenses: 120, rolloverEnabled: true, alertThreshold: 80, createdAt: '', updatedAt: '', percentUsed: 30, categories: [{ id: 1, budgetId: 1, categoryId: 1, allocated: 100, spent: 40, rollover: 25, remaining: 85 }], tags: [{ id: 2, budgetId: 1, tagId: 8, tagName: 'Home', allocated: 200, spent: 50, rollover: 0, remaining: 150 }] };
function props() { return { budgets: [structuredClone(budget), { ...structuredClone(budget), id: 2, name: 'Separate plan', totalAllocated: 500 }], categories: [{ id: 1, name: 'Groceries' }], month: '2026-12', onmonth: vi.fn(), oncreate: vi.fn(), onedit: vi.fn(), ondelete: vi.fn(), oncopy: vi.fn(), onupdated: vi.fn().mockResolvedValue(undefined) }; }
beforeEach(() => { vi.clearAllMocks(); preferences.set({ locale: 'en', currency: 'USD' }); mocks.update.mockResolvedValue(budget); mocks.list.mockResolvedValue([{ ...budget, startDate: '2026-11-01' }]); mocks.get.mockImplementation((url: string) => Promise.resolve(url.startsWith('/budgets/overview?') ? { ...structuredClone(budget), id: 0 } : [{ transactionId: 9, splitId: null, name: 'Market', date: '2026-12-07', account: 'Cash', amount: 40 }])); });
describe('shared budget tracking', () => {
  it.each(['normal', 'cyberpunk'])('shows one budget, remaining and advanced tag allocations in %s', async theme => {
    document.documentElement.dataset.ui = theme;
    render(BudgetTracker, props());
    await fireEvent.change(screen.getByRole('combobox', { name: 'Budget' }), { target: { value: '1' } });
    expect(screen.getByRole('heading', { name: 'Household' })).toBeInTheDocument();
    expect(within(screen.getByRole('row', { name: /Groceries/ })).getByText('$85.00')).toBeInTheDocument();
    expect(screen.getByText('$235.00')).toBeInTheDocument();
    await fireEvent.click(screen.getByText('Advanced options'));
    expect(screen.getByText('#Home')).toBeInTheDocument();
    await fireEvent.change(screen.getByRole('combobox', { name: 'Budget' }), { target: { value: '2' } });
    expect(screen.getByRole('heading', { name: 'Separate plan' })).toBeInTheDocument();
    expect(screen.getByText('Planned expenses').parentElement).toHaveTextContent('$500.00');
  });
  it('opens the combined monthly overview by default and uses monthly activity', async () => {
    render(BudgetTracker, props());
    expect(await screen.findByRole('heading', { name: 'All categories · monthly overview' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit · Groceries' })).not.toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'View transactions · Groceries' }));
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/budgets/overview/activity?month=2026-12&categoryId=1'));
  });
  it('updates only the selected allocation and retains the selected budget after refresh', async () => {
    const p = props(); const view = render(BudgetTracker, p);
    await fireEvent.change(screen.getByRole('combobox', { name: 'Budget' }), { target: { value: '2' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Edit · Groceries' }));
    await fireEvent.input(screen.getByRole('spinbutton', { name: 'Budgeted · Groceries' }), { target: { value: '125.50' } });
    await fireEvent.submit(screen.getByRole('button', { name: 'Save' }).closest('form')!);
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(2, { categories: [{ categoryId: 1, allocated: 125.5 }] }));
    await view.rerender({ ...p, budgets: structuredClone(p.budgets) });
    expect(screen.getByRole('heading', { name: 'Separate plan' })).toBeInTheDocument();
  });
  it('keeps unsaved values visible on failure and rejects invalid amounts', async () => {
    mocks.update.mockRejectedValueOnce(new Error('Save failed'));
    render(BudgetTracker, props());
    await fireEvent.change(screen.getByRole('combobox', { name: 'Budget' }), { target: { value: '1' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Edit · Groceries' }));
    const input = screen.getByRole('spinbutton', { name: 'Budgeted · Groceries' });
    await fireEvent.input(input, { target: { value: '-5' } });
    await fireEvent.submit(input.closest('form')!);
    expect(mocks.update).not.toHaveBeenCalled();
    await fireEvent.input(input, { target: { value: '150' } });
    await fireEvent.submit(input.closest('form')!);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Save failed'));
    expect(input).toHaveValue(150);
  });
  it('loads category activity and reviews a copy without creating or overwriting budgets', async () => {
    const p = props(); render(BudgetTracker, p);
    await fireEvent.change(screen.getByRole('combobox', { name: 'Budget' }), { target: { value: '1' } });
    await fireEvent.click(screen.getByRole('button', { name: 'View transactions · Groceries' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent('Market'));
    expect(mocks.get).toHaveBeenCalledWith('/budgets/1/activity?categoryId=1');
    await fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Copy previous month' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Review copy' })).toBeInTheDocument());
    expect(mocks.list).toHaveBeenCalledWith('2026-11');
    await fireEvent.click(screen.getByRole('button', { name: 'Review copy' }));
    expect(p.oncopy).toHaveBeenCalledWith(expect.objectContaining({ startDate: '2026-11-01' }));
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('opens copy immediately, explains an empty source and allows creating from scratch', async () => {
    let resolve!: (value: BudgetWithProgress[]) => void;
    mocks.list.mockReturnValueOnce(new Promise<BudgetWithProgress[]>(done => { resolve = done; }));
    const p = props(); render(BudgetTracker, p);
    await fireEvent.click(screen.getByRole('button', { name: 'Copy previous month' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByRole('status')).toBeInTheDocument();
    resolve([]);
    await waitFor(() => expect(screen.getByText(/There are no monthly budgets starting/)).toBeInTheDocument());
    await fireEvent.click(screen.getByRole('button', { name: 'Create from scratch' }));
    expect(p.oncreate).toHaveBeenCalledOnce();
    expect(p.oncopy).not.toHaveBeenCalled();
  });
  it('keeps copy errors in the dialog and retries the requested source month', async () => {
    mocks.list.mockRejectedValueOnce(new Error('Connection failed'));
    render(BudgetTracker, props());
    await fireEvent.click(screen.getByRole('button', { name: 'Copy previous month' }));
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('Connection failed'));
    await fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Review copy' })).toBeInTheDocument());
    await fireEvent.change(screen.getByLabelText('Copy from month'), { target: { value: '2026-10' } });
    await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith('2026-10'));
  });
  it('does not reopen a dismissed copy dialog when its request finishes', async () => {
    let resolve!: (value: BudgetWithProgress[]) => void;
    mocks.list.mockReturnValueOnce(new Promise<BudgetWithProgress[]>(done => { resolve = done; }));
    render(BudgetTracker, props());
    await fireEvent.click(screen.getByRole('button', { name: 'Copy previous month' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    resolve([budget]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
  it('allows navigating an empty month across a year boundary', async () => {
    const p = { ...props(), budgets: [], month: '2027-01' }; render(BudgetTracker, p);
    await fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(p.onmonth).toHaveBeenCalledWith('2026-12');
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/budgets/overview?month=2027-01'));
  });
});
