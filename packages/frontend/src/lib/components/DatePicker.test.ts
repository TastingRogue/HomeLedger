import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/svelte';
import { preferences } from '#lib/stores/preferences.ts';
import DatePicker from './DatePicker.svelte';

describe('DatePicker local calendar values', () => {
  it('opens from the month text, navigates years, and returns a month value', async () => {
    preferences.set({ locale: 'en', currency: 'USD' });
    const onchange = vi.fn();
    render(DatePicker, { value: '2026-12', mode: 'month', label: 'Month', onchange });
    await fireEvent.click(screen.getByText('December 2026'));
    await fireEvent.click(screen.getByRole('button', { name: 'Previous year' }));
    await fireEvent.click(screen.getByRole('button', { name: 'September' }));
    expect(onchange).toHaveBeenCalledWith('2025-09');
    expect(screen.getByRole('button', { name: 'Month' })).toHaveAttribute('aria-expanded', 'false');
  });
  it('closes only the calendar on Escape and restores trigger focus', async () => {
    render(DatePicker, { value: '2026-12', mode: 'month', label: 'Month' });
    const trigger = screen.getByRole('button', { name: 'Month' });
    await fireEvent.click(trigger);
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    const parent = vi.fn();
    document.addEventListener('keydown', parent);
    await fireEvent(trigger, escape);
    expect(parent).not.toHaveBeenCalled();
    expect(trigger).toHaveFocus();
    document.removeEventListener('keydown', parent);
  });
  it('displays a date-only record on the same calendar day', () => {
    render(DatePicker, { value: '2026-11-01' });
    expect(screen.getByRole('button', { name: '01/11/2026' })).toBeInTheDocument();
  });

  it('keeps the chosen local time when selecting another day', async () => {
    const { container } = render(DatePicker, { value: '2026-11-01T18:30', showTime: true });
    await fireEvent.click(screen.getByRole('button', { name: '01/11/2026 18:30' }));
    const day = Array.from(container.querySelectorAll<HTMLButtonElement>('.dp-day:not(.other-month)'))
      .find(button => button.textContent?.trim() === '2')!;
    await fireEvent.click(day);
    expect(screen.getByRole('button', { name: '02/11/2026 18:30' })).toBeInTheDocument();
    await fireEvent.change(container.querySelector('input[type="time"]')!, { target: { value: '22:15' } });
    expect(screen.getByRole('button', { name: '02/11/2026 22:15' })).toBeInTheDocument();
  });
});
