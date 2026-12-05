import { afterEach, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ browser: true }));

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('lang');
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('updates the document language when preferences change and restores it on reload', async () => {
  const { setLocale } = await import('./preferences');
  expect(document.documentElement.lang).toBe('en');

  setLocale('es');
  expect(document.documentElement.lang).toBe('es');
  setLocale('pt-BR');
  expect(document.documentElement.lang).toBe('pt-BR');

  document.documentElement.lang = 'en';
  vi.resetModules();
  await import('./preferences');
  expect(document.documentElement.lang).toBe('pt-BR');
});

it('applies the host language to the document on first run', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({ defaultLocale: 'pt-BR' }),
  })));
  const { applyInstanceConfig } = await import('./preferences');
  await applyInstanceConfig();
  expect(document.documentElement.lang).toBe('pt-BR');
});

it('exposes the actual server timezone to Settings (#22)', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true, json: async () => ({ timezone: 'Europe/London' }),
  })));
  const { get } = await import('svelte/store');
  const { applyInstanceConfig, instanceTimezone } = await import('./preferences');
  await applyInstanceConfig();
  expect(get(instanceTimezone)).toBe('Europe/London');
});
