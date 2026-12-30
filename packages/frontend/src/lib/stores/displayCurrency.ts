import { derived, writable } from 'svelte/store';
import { preferences } from './preferences';
import { userProfile } from './user';
import { formatCurrency } from '../utils/format';

export type DisplayQuote = { owner:number; base:string; currency:string; rate:number; effective:string; live:boolean };
export const displayQuote = writable<DisplayQuote|null>(null);

// Never change the currency used by forms, account balances or API payloads.
export const display = derived([preferences, userProfile, displayQuote], ([prefs,user,quote]) => {
  const active = quote?.owner === user?.id && quote?.base === prefs.currency ? quote : null;
  const code = active?.currency ?? prefs.currency;
  const convert = (amount:number) => active ? amount / active.rate : amount;
  const money = (amount:number) => active ? formatCurrency(convert(amount),code) : formatCurrency(amount);
  return { active, code, convert, money, base:prefs.currency };
});
