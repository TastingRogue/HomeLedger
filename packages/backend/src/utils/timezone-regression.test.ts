import { afterEach, expect, it, vi } from 'vitest';
import { formatTime } from './dates.js';
afterEach(() => vi.unstubAllEnvs());
it('honors the configured London zone in winter and summer (#22)', () => {
  vi.stubEnv('TZ', 'Europe/London');
  expect(formatTime(new Date('2026-01-15T12:00:00Z'))).toBe('12:00');
  expect(formatTime(new Date('2026-07-15T12:00:00Z'))).toBe('13:00');
});

it('validates and normalizes the configured zone and preserves the default', async () => {
  const { getTimezone, configureTimezone } = await import('../config/timezone.js');
  vi.stubEnv('TZ', 'GB');
  expect(getTimezone()).toBe('Europe/London');
  configureTimezone();
  expect(process.env['TZ']).toBe('Europe/London');
  vi.stubEnv('TZ', '');
  expect(getTimezone()).toBe('America/Mexico_City');
  vi.stubEnv('TZ', 'not/a-zone');
  expect(() => getTimezone()).toThrow('Invalid TZ');
});
