<script lang="ts">
  import { onMount } from 'svelte';
  import CurrencyPicker from './CurrencyPicker.svelte';
  import { display, displayQuote } from '#lib/stores/displayCurrency.ts';
  import { userProfile } from '#lib/stores/user.ts';
  import { preferences, SUPPORTED_CURRENCIES } from '#lib/stores/preferences.ts';
  import { getIntlTag } from '#lib/i18n/registry.ts';
  import { t } from '#lib/i18n/index.ts';
  import { loadRates } from '#lib/api/rates.ts';
  import { apiGet } from '#lib/api/client.ts';
  import { formatDateShort } from '#lib/utils/format.ts';

  let ready = $state(false);
  let pending = $state('');
  let busy = $state(false);
  let failed = $state(false);
  const owner = $derived($userProfile?.id);
  const base = $derived($preferences.currency);
  const key = $derived('hl-display-'+owner+'-'+base);
  const tag = $derived(getIntlTag($preferences.locale));
  onMount(() => { ready = true; return () => {ready = false;}; });
  function reset() {
    pending = '';
    failed = false;
    $displayQuote = null;
    try { sessionStorage.removeItem(key); } catch { /* optional preference */ }
  }
  $effect(() => {
    if (!ready || !owner) return;
    const currentKey = key;
    let saved;
    try { saved = JSON.parse(sessionStorage.getItem(currentKey) ?? 'null'); } catch { return; }
    if (!saved || !SUPPORTED_CURRENCIES.includes(saved.currency) || saved.currency === base ||
        saved.owner !== owner || saved.base !== base || !Number.isFinite(saved.rate) || saved.rate<=0) return;
    $displayQuote = saved;
    if (saved.live) return;
    let ignore = false;
    void loadRates().then(book => {
      if (ignore || key !== currentKey || $displayQuote?.currency !== saved.currency || busy) return;
      const row = book.rates.find(r => r.currency===saved.currency);
      if (row) apply(row.currency,row,false);
      else reset();
    }).catch(()=>{ if (!ignore) failed=true; });
    return () => { ignore=true; };
  });
  function apply(currency:string, row:{rate:number;effective:string}, live:boolean) {
    if (!owner) return;
    $displayQuote = {currency,owner,base,rate:row.rate,effective:row.effective,live};
    pending = '';
    try { sessionStorage.setItem(key,JSON.stringify($displayQuote)); } catch { /* optional preference */ }
  }
  async function choose(currency:string, live=false) {
    if (currency === base) return reset();
    const requestKey = key;
    busy = true;
    failed = false;
    pending = '';
    try {
      const row = live
        ? await apiGet<{rate:number;effective:string}>('/accounts/rates/preview',{currency,base})
        : (await loadRates()).rates.find(r=>r.currency===currency);
      if (!ready || key !== requestKey) return;
      if (row) apply(currency,row,live);
      else pending=currency;
    } catch { failed = true; pending=currency; }
    finally { busy=false; }
  }
</script>

<div class="view-money">
  <span>{$t('fx.display')}</span>
  <CurrencyPicker compact label={$t('fx.display')} value={$display.code} {base} disabled={busy || !owner} onchange={code=>choose(code)} />
  {#if busy}<span>{$t('common.loading')}</span>
  {:else if pending}
    <span>{pending} → {base}</span>
    <button onclick={()=>choose(pending,true)}>{$t('fx.lookup')}</button>
    <a href="/configuracion?tab=rates">{$t('fx.title')}</a>
    <button onclick={()=>{pending='';failed=false;}}>{$t('common.cancel')}</button>
  {:else if $display.active}
    {@const quote = $display.active}
    <span>1 {quote.currency} = {quote.rate.toLocaleString(tag,{maximumSignificantDigits:9})} {base} · {formatDateShort(quote.effective)}{quote.live ? ' · Frankfurter' : ''}</span>
    <button onclick={reset}>↩ {base}</button>
  {/if}
  {#if failed}<span role="alert">{$t('fx.offline')}</span>{/if}
  {#if pending}<small>{$t('fx.sandbox')}</small>
  {:else if $display.active}<small>{$t('fx.viewNote',{base})}</small>{/if}
</div>

<style>
  .view-money { display:flex; align-items:center; flex-wrap:wrap; gap:.4rem .7rem; font-size:.85rem; margin:.3rem 0 1rem; color:var(--text-secondary); }
  .view-money > span:first-child { color:var(--text-primary); font-weight:600; }
  .view-money button,.view-money a { color:var(--accent-blue); background:transparent; cursor:pointer; padding:.35rem; border:0; font:inherit; }
  .view-money small { font-size:.8rem; }
  .view-money [role=alert] { color:var(--accent-red); }
</style>
