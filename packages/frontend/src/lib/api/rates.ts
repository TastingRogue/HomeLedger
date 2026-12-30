import { apiGet } from './client';
export interface SyncStatus { currency:string; checked:string|null; failed:number }
export interface Quote { source?: 'manual' | 'Frankfurter'; currency: string; base: string; effective: string; rate: number }
export interface RateBook { sync: SyncStatus[]; base: string; today: string; rates: Quote[] }
export const loadRates = () => apiGet<RateBook>('/accounts/rates');
export function rateOn(rows: Quote[], currency: string, date: string) {
  return rows.find(row => row.currency === currency && row.effective <= date)?.rate;
}

// Quotes are denominated in the installation currency. It cancels in the ratio.
export function crossRate(rows: Quote[], base: string, from: string, to: string) {
  if (from === to) return 1;
  const value = (code: string) => code === base ? 1 : rows.find(row => row.currency === code)?.rate;
  const source = value(from);
  const target = value(to);
  return source && target ? source / target : undefined;
}
