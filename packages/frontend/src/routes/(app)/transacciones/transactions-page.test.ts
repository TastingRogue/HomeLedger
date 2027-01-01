import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { apiGet } from '#lib/api/client.ts';
import { preferences } from '#lib/stores/preferences.ts';
import { supportedLocales, getIntlTag } from '#lib/i18n/registry.ts';
import { formatDateShort, localDateString } from '#lib/utils/format.ts';
import TransactionsPage from './+page.svelte';

const state = vi.hoisted(() => ({ composed: false, deleted: false, failDelete: false, includeIncome: false }));
const apiPost = vi.hoisted(() => vi.fn(async () => ({id:9})));
const apiDelete = vi.hoisted(() => vi.fn());
vi.mock('$app/env', () => ({ browser: true }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('#lib/themes/view-actions.ts', () => ({ hasViewActions: () => state.composed }));
vi.mock('#lib/motion/index.ts', () => ({
  modalPanel: () => ({ duration: 0, css: () => '' }),
  scrim: () => ({ duration: 0, css: () => '' }),
}));
vi.mock('#lib/api/client.ts', async importOriginal => {
  const original = await importOriginal<typeof import('#lib/api/client.ts')>();
  return {
    ...original,
    apiPost,
    apiPut: vi.fn(),
    apiDelete,
    apiGet: vi.fn(async (url: string) => {
      if (url === '/accounts') return [{ id: 1, name: 'Test account' }];
      if (url === '/categories') return [{ id: 1, name: 'Groceries' }];
      if (url === '/transactions') {
        const items = state.deleted ? [] : [{
          id: 7, name: 'Deletion regression fixture', amount: 30, type: 'Gasto',
          date: localDateString() + 'T12:00:00', accountId: 1, categoryId: 1,
          accountName: 'Test account', categoryName: 'Groceries',
          status: 'posted', reconciled: false,
        }];
        if (state.includeIncome) items.push({ ...items[0], id: 8, type: 'Ingreso', name: 'Salary' });
        return { items, total: items.length, page: 1, pageSize: 20, totalPages: 1 };
      }
      throw new Error(`Unexpected API request: ${url}`);
    }),
  };
});

describe('transactions UI', () => {
  beforeEach(() => {
    localStorage.clear();
    state.deleted = false;
    state.includeIncome = false;
    state.failDelete = false;
    preferences.set({ locale: 'en', currency: 'MXN' });
    apiDelete.mockReset().mockImplementation(async () => {
      if (state.failDelete) throw new Error('Offline');
      state.deleted = true;
    });
  });

  it('submits the selected local day and time without converting to UTC', async () => {
    state.composed = false;
    const { container } = render(TransactionsPage);
    await screen.findByText('Deletion regression fixture');
    await fireEvent.click(container.querySelector('.btn-new') as HTMLButtonElement);
    for (const [id,value] of Object.entries({name:'Late income',account:'1',cat:'1',amount:'2000'})) {
      const input = container.querySelector('#fm-'+id) as HTMLInputElement;
      if (input.tagName === 'SELECT') await fireEvent.change(input,{target:{value}});
      else await fireEvent.input(input,{target:{value}});
    }
    await fireEvent.click(container.querySelector('form .dp-trigger') as HTMLButtonElement);
    await fireEvent.change(container.querySelector('input[type=time]') as HTMLInputElement,{target:{value:'23:51'}});
    await fireEvent.submit(container.querySelector('#fm-name')?.closest('form') as HTMLFormElement);
    await waitFor(() => expect(apiPost).toHaveBeenCalledWith('/transactions',
      expect.objectContaining({date:expect.stringMatching(/T23:51:00$/)})));
  });

  it.each([false, true])('loads the entire month, then searches across dates and types (composed=%s)', async composed => {
    state.composed = composed;
    const original = vi.mocked(apiGet).getMockImplementation()!;
    const date = localDateString();
    const mock = vi.mocked(apiGet);
    mock.mockImplementation(async (url, params) => {
      if (url !== '/transactions') return original(url, params);
      const items = Array.from({ length: 101 }, (_, i) => ({
        id: i + 1, name: 'Coffee ' + i, date, accountName: 'Test account', categoryName: 'Groceries',
        accountId: 1, categoryId: 1, amount: 2, accountCurrency: 'EUR', type: i === 100 ? 'Ingreso' : 'Gasto',
      })).filter(row => !params?.type || row.type === params.type);
      const start = Number(params?.page) === 2 ? 100 : 0;
      return { items: items.slice(start, start + 100), total: items.length, totalPages: Math.ceil(items.length / 100),
        monthlyTotals: [{ month: date.slice(0, 7), type: 'Ingreso', amount: 1.67 }] };
    });
    try {
      render(TransactionsPage);
      expect(await screen.findByText('Coffee 100')).toBeVisible();
      expect(screen.getByText('Coffee 0')).toBeVisible();
      expect(screen.getAllByText(/1\.67/).length).toBeGreaterThan(0);
      await fireEvent.click(screen.getByRole('button', { name: /^Income/ }));
      await waitFor(() => expect(screen.queryByText('Coffee 0')).toBeNull());
      await fireEvent.click(screen.getByRole('button', { name: 'All dates' }));
      await fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'coffee' } });
      await waitFor(() => expect(mock).toHaveBeenCalledWith('/transactions', expect.objectContaining({
        type: 'Ingreso', search: 'coffee', startDate: undefined, endDate: undefined, page: 1, summary: 1,
      })));
    } finally {
      mock.mockImplementation(original);
    }
  });

  it.each([false, true])('updates month headings when the language changes (composed=%s)', async composed => {
    state.composed = composed;
    const { container } = render(TransactionsPage);
    await screen.findByText('Deletion regression fixture');
    await fireEvent.click(screen.getByRole('button', { name: 'Gallery View' }));
    for (const locale of supportedLocales) {
      const intl = getIntlTag(locale);
      preferences.set({ locale, currency: 'MXN' });
      const label = new Intl.DateTimeFormat(intl, { month: 'short', year: 'numeric' }).format(new Date());
      await waitFor(() => expect(container.querySelector('.month-label')).toHaveTextContent(label));
    }
  });

  it.each([false, true])('matches table headers to expenses and income (composed=%s)', async composed => {
    state.composed = composed;
    state.includeIncome = true;
    const { container } = render(TransactionsPage);
    await screen.findByText('Deletion regression fixture');
    await fireEvent.click(screen.getByRole('button', { name: 'Table View' }));
    const tables = container.querySelectorAll('table');
    expect(tables).toHaveLength(composed ? 1 : 2);
    const rows = container.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(2);
    for (const [index, row] of Array.from(rows).entries()) {
      const headers = Array.from(row.closest('table')!.querySelectorAll('th'), cell => cell.textContent);
      const cells = row.querySelectorAll('td');
      expect(cells[headers.indexOf('Name')]).toHaveTextContent(index ? 'Salary' : 'Deletion regression fixture');
      expect(cells[headers.indexOf('Date')]).toHaveTextContent(formatDateShort(localDateString() + 'T12:00:00'));
    }
  });

  it.each([false, true])('remembers the selected view after remount (composed=%s)', async composed => {
    state.composed = composed;
    let page = render(TransactionsPage);
    await screen.findByText('Deletion regression fixture');
    const table = screen.getByRole('button', { name: 'Table View' });
    await fireEvent.click(table);
    page.unmount();
    page = render(TransactionsPage);
    await screen.findByText('Deletion regression fixture');
    expect(screen.getByRole('button', { name: 'Table View' })).toHaveClass('active');
    await fireEvent.click(screen.getByRole('button', { name: 'Gallery View' }));
    page.unmount();
    render(TransactionsPage);
    await screen.findByText('Deletion regression fixture');
    expect(screen.getByRole('button', { name: 'Gallery View' })).toHaveClass('active');
  });

  it.each([false, true])('reloads after confirming deletion from the detail popup (composed=%s)', async composed => {
    state.composed = composed;
    render(TransactionsPage);
    await fireEvent.click(await screen.findByRole('button', { name: /Deletion regression fixture/i }));
    await fireEvent.click(screen.getByRole('button', { name: '✕ Delete' }));
    await fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Delete$/ }));
    await waitFor(() => expect(apiDelete).toHaveBeenCalledWith('/transactions/7'));
    await waitFor(() => expect(screen.queryByText('Deletion regression fixture')).not.toBeInTheDocument());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the transaction visible when deletion fails', async () => {
    state.composed = true;
    state.failDelete = true;
    render(TransactionsPage);
    await fireEvent.click(await screen.findByRole('button', { name: /Deletion regression fixture/i }));
    await fireEvent.click(screen.getByRole('button', { name: '✕ Delete' }));
    await fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Delete$/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('Deletion regression fixture')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Could not delete. Please try again.');
    expect(state.deleted).toBe(false);
  });
});
