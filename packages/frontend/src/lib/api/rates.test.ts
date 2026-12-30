import { expect, it } from 'vitest';
import { crossRate } from './rates';

it('converts between arbitrary currencies, with or without the base as one side', () => {
  const rows = [
    { currency:'EUR', base:'GBP', rate:0.88, effective:'2026-12-29' },
    { currency:'EUR', base:'GBP', rate:0.85, effective:'2026-12-28' },
    { currency:'USD', base:'GBP', rate:0.8, effective:'2026-12-29' },
  ];
  expect(crossRate(rows,'GBP','EUR','USD')).toBeCloseTo(1.1);
  expect(crossRate(rows,'GBP','USD','EUR')).toBeCloseTo(1/1.1);
  expect(crossRate(rows,'GBP','GBP','USD')).toBeCloseTo(1.25);
  expect(crossRate(rows,'GBP','EUR','GBP')).toBe(0.88);
  expect(crossRate(rows,'GBP','MXN','MXN')).toBe(1);
  expect(crossRate(rows,'GBP','EUR','MXN')).toBeUndefined();
});
