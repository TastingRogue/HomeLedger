import { fireEvent, render, screen } from '@testing-library/svelte';
import { expect, it, vi } from 'vitest';
import { setLocale } from '#lib/stores/preferences.ts';
import MobileHeader from './MobileHeader.svelte';

it.each([false, true])('keeps search beside alerts and supports menu toggling (cyberpunk=%s)', async cyberpunk => {
  setLocale('en');
  const toggle = vi.fn();
  const { rerender } = render(MobileHeader, { open: false, toggle, cyberpunk });
  const search = screen.getByRole('link', { name: 'Search' });
  const alerts = screen.getByRole('link', { name: 'Alerts' });
  expect(search).toHaveAttribute('href', '/buscar');
  expect(alerts).toHaveAttribute('href', '/alertas');
  expect(search.nextElementSibling).toBe(alerts);
  await fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
  expect(toggle).toHaveBeenCalledOnce();
  await rerender({ open: true, toggle, cyberpunk });
  expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true');
});
