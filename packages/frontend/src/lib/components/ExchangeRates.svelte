<script lang="ts">
  import CurrencyPicker from '#lib/components/CurrencyPicker.svelte';
  import { onMount } from 'svelte';
  import { apiGet, apiPut, ApiError } from '#lib/api/client.ts';
  import { crossRate, loadRates, rateOn, type Quote, type RateBook } from '#lib/api/rates.ts';
  import type { AccountData } from '#lib/api/accounts.ts';
  import { t } from '#lib/i18n/index.ts';
  import { getIntlTag } from '#lib/i18n/registry.ts';
  import { preferences, SUPPORTED_CURRENCIES } from '#lib/stores/preferences.ts';
  import { formatCurrency, formatDateShort } from '#lib/utils/format.ts';
  import DatePicker from './DatePicker.svelte';

  let base = $state('');
  let rows = $state<Quote[]>([]);
  let calculator = $state(false);
  let manual = $state(false);
  let proposal = $state<{effective:string;rate:number} | undefined>();
  let editor = $state<HTMLInputElement>();
  let from = $state('');
  let to = $state('');
  let amount = $state<number | undefined>(100);
  let custom = $state<number | undefined>();
  let live = $state<{rate:number;effective:string} | undefined>();
  let querying = $state(false);
  let unavailable = $state(false);
  const saved = $derived(crossRate(rows,base,from,to));
  const conversion = $derived(from === to ? 1 : custom ?? live?.rate ?? saved);
  const result = $derived(amount != null && conversion && conversion > 0 ? amount * conversion : undefined);
  function resetPair() {
    manual = false;
    custom = undefined;
    live = undefined;
    unavailable = false;
  }
  function swap() {
    [from,to] = [to,from];
    if (custom) custom = 1 / custom;
    if (live) live = {...live,rate:1/live.rate};
    unavailable = false;
  }
  async function lookup(forAccounts = false) {
    querying = true;
    unavailable = false;
    try {
      const quote = await apiGet<{rate:number;effective:string}>('/accounts/rates/preview',
        forAccounts ? {currency,base} : {currency:from,base:to});
      if (forAccounts) {
        choose(currency,quote.effective);
        input = quote.rate;
        proposal = quote;
      } else {
        live = quote;
        custom = undefined;
        manual = false;
      }
    } catch { unavailable = true; }
    finally { querying = false; }
  }
  let sync = $state<RateBook['sync']>([]);
  const automatic = $derived(sync.find(row => row.currency === currency));
  let accounts = $state<AccountData[]>([]);
  let currency = $state('');
  let effective = $state('');
  let today = $state('');
  let input = $state<number | undefined>();
  let inverse = $state(false);
  let adopt = $state<number[]>([]);
  let busy = $state(true);
  let message = $state('');
  let failed = $state(false);
  const tag = $derived(getIntlTag($preferences.locale));
  const names = $derived(new Intl.DisplayNames([tag], { type: 'currency' }));
  const selected = $derived(accounts.filter(a => a.currency === currency && a.rateMode === 'general'));
  let original = $state<number | undefined>();
  const rate = $derived(input && inverse ? original ?? Number((1 / input).toFixed(8)) : input);
  const valid = $derived(!!rate && Number(rate.toFixed(8)) === rate && rate >= 1e-8 && rate <= 1e8 && !!effective && effective <= today);
  const current = $derived(rows.filter(row => row.currency === currency));
  const newest = $derived(current[0] && effective < current[0].effective ? current[0].rate : rate);
  const changed = $derived(adopt.length > 0 || (valid && rate !== rateOn(rows,currency,effective)));
  const draft = $derived(adopt.length > 0 || inverse || effective !== today || !!proposal ||
    (input ?? undefined) !== rateOn(rows,currency,today));
  const backdated = $derived(!!current[0] && effective < current[0].effective);
  const affected = $derived([...selected,...accounts.filter(a=>adopt.includes(a.id))]);
  function number(value:number) {
    return value.toLocaleString(tag,{maximumSignificantDigits:9});
  }
  function choose(code: string, date: string) {
    if (currency !== code) adopt = [];
    original = undefined;
    proposal = undefined;
    unavailable = false;
    currency = code;
    effective = date;
    input = rateOn(rows, code, date);
    inverse = false;
    message = '';
  }
  function error(e: unknown) {
    failed = true;
    message = e instanceof ApiError ? e.message : $t('common.error');
  }
  onMount(async () => {
    try {
      const [book, active, inactive] = await Promise.all([loadRates(), apiGet<AccountData[]>('/accounts'),
        apiGet<AccountData[]>('/accounts', {status:'Inactivo'})]);
      accounts = [...active, ...inactive];
      sync = book.sync ?? [];
      rows = book.rates;
      base = book.base;
      today = book.today;
      choose(accounts.find(a => a.currency !== base)?.currency ?? rows[0]?.currency ?? (base === 'EUR' ? 'USD' : 'EUR'), today);
      from = currency;
      to = base;
    } catch (e) { error(e); } finally { busy = false; }
  });
  async function toggleSync() {
    if (busy) return;
    const hadDraft = draft;
    busy = true;
    try {
      const book = await apiPut<Pick<RateBook,'rates'|'sync'>>('/accounts/rates/sync',
        {currency, base, enabled:!automatic});
      sync = book.sync;
      rows = book.rates;
      if (!hadDraft) choose(currency,today);
      failed = false;
      message = $t('admin.saved');
    } catch (e) { error(e); } finally { busy = false; }
  }
  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (!valid || !changed || busy || querying) return;
    busy = true;
    try {
      rows = await apiPut<Quote[]>('/accounts/rates',  {currency, base, rate, effective, adopt});
      accounts = accounts.map(account => (selected.includes(account) || adopt.includes(account.id))
        ? {...account,rateMode:'general',exchangeRate:rateOn(rows,currency,today) ?? account.exchangeRate} : account);
      adopt = [];
      choose(currency, today);
      failed = false;
      message = $t('admin.saved');
    } catch (e) { error(e); } finally { busy = false; }
  }
</script>

<section class="rates">
  {#if base}
    <div class="modes">
      <button aria-pressed={!calculator} disabled={busy || querying} onclick={()=>{calculator=false;unavailable=false;}}>{$t('fx.accountRates')}</button>
      <button aria-pressed={calculator} disabled={busy || querying} onclick={()=>{calculator=true;unavailable=false;}}>{$t('fx.converter')}</button>
    </div>
    {#if calculator}
      <p>{$t('fx.sandbox')}</p>
      <fieldset class="pair" disabled={querying}>
        <label>{$t('common.amount')}
          <input id="convert-amount" type="number" step="any" bind:value={amount} />
        </label>
        <div class="field">{$t('transactions.filter_from')}
          <CurrencyPicker id="convert-from" label={$t('transactions.filter_from')} value={from} onchange={code => { from = code; resetPair(); }} />
        </div>
        <button type="button" class="swap" aria-label={$t('fx.invert')} onclick={swap}>⇄</button>
        <div class="field">{$t('transactions.filter_to')}
          <CurrencyPicker id="convert-to" label={$t('transactions.filter_to')} value={to} onchange={code => { to = code; resetPair(); }} />
        </div>
      </fieldset>
      <div class="preview" aria-live="polite">
        <strong>{amount != null ? formatCurrency(amount,from) : '—'} {from} ≈ {result != null && Number.isFinite(result) ? formatCurrency(result,to) : '—'} {to}</strong>
        {#if conversion && conversion > 0}
          <span>1 {from} = {number(conversion)} {to}
            {#if from !== to}
              {#if custom != null} · {$t('fx.manual')}
              {:else if live} · Frankfurter · {formatDateShort(live.effective)}
              {:else}
                {' · ' }{$t('fx.savedRates')}
                {#each [from,to].filter(code => code !== base) as code}
                  {@const row = rows.find(r => r.currency === code)}
                  {#if row}{' · '}{code} {formatDateShort(row.effective)}{/if}
                {/each}
              {/if}
            {/if}
          </span>
        {:else}<span>{$t('fx.needRate')}</span>{/if}
      </div>
      {#if from !== to}
        <div class="actions">
          <button class="primary" disabled={querying} onclick={()=>lookup()}>{querying ? $t('common.loading') : $t('fx.fetch')}</button>
          <button disabled={querying} aria-pressed={manual} onclick={()=>{manual=!manual;custom=undefined;}}>{$t('fx.manual')}</button>
          {#if (custom != null || live) && saved}<button disabled={querying} onclick={resetPair}>{$t('fx.savedRates')}</button>{/if}
        </div>
        {#if manual}
          <label class="manual">1 {from} =
            <span class="rate-input"><input id="convert-rate" disabled={querying} type="number" min="0" step="any" bind:value={custom}
              placeholder={(live?.rate ?? saved)?.toLocaleString(tag,{maximumSignificantDigits:9}) ?? '—'} /><b>{to}</b></span>
          </label>
        {/if}
        {#if unavailable}<p class="failed" role="alert">{$t('fx.offline')}</p>{/if}
      {/if}
    {:else}
      <p>{$t('fx.purpose',{base})}</p>
      <div class="overview">
        <div class="field">{$t('accounts.form_currency')}
          <CurrencyPicker label={$t('accounts.form_currency')} value={currency} disabled={busy || querying}
            options={SUPPORTED_CURRENCIES.filter(code => code !== base)} onchange={code=>{adopt=[];choose(code,today);}} />
        </div>
        <div class="field">
          <span>{$t('fx.current')}</span>
          {#if current[0]}
            <strong>1 {currency} = {number(current[0].rate)} {base}</strong>
            <small>{formatDateShort(current[0].effective)} · {current[0].source==='Frankfurter'?'Frankfurter':$t('fx.manual')}</small>
          {:else}<strong>—</strong><small>{$t('fx.needRate')}</small>{/if}
        </div>
        <div class="field">
          <span>{$t('admin.currency_title')}</span>
          <strong>{base} · {names.of(base)}</strong>
        </div>
      </div>
      <div class="columns">
        <form id="account-quote" onsubmit={save}>
          <h3>{$t('fx.editRate')}</h3>
          <fieldset disabled={busy || querying}>
            <div class="field">{$t('fx.effective')}
              <DatePicker value={effective} label={$t('fx.effective')} onchange={d => { effective = d; proposal=undefined; message = ''; }} />
            </div>
            <label>1 {inverse ? base : currency} =
              <span class="rate-input">
                <input bind:this={editor} id="account-rate" type="number" required step="0.00000001" min="0.00000001" max="100000000" bind:value={input}
                  oninput={() => { original = undefined; proposal=undefined; message = ''; }}/>
                <b>{inverse ? currency : base}</b>
              </span>
            </label>
          </fieldset>
          <div class="actions">
            <button type="button" disabled={busy || querying} aria-pressed={inverse} onclick={() => {
              if (!inverse) original = input;
              input = inverse ? rate : input ? Number((1/input).toFixed(8)) : undefined;
              inverse = !inverse;
              message = '';
            }}>⇄ {$t('fx.invert')}</button>
            <button type="button" disabled={busy || querying} onclick={()=>lookup(true)}>{querying ? $t('common.loading') : $t('fx.fetch')}</button>
          </div>
          {#if proposal}<p>Frankfurter · {formatDateShort(proposal.effective)}</p>{/if}
          {#if unavailable}<p class="failed" role="alert">{$t('fx.offline')}</p>{/if}
          {#if !valid && (input != null || effective > today)}<p class="failed" role="alert">{$t('fx.invalid')}</p>{/if}
          {#each accounts.filter(a => a.currency === currency && a.rateMode !== 'general') as account}
            <label class="adopt">
              <input type="checkbox" bind:group={adopt} value={account.id} disabled={busy || querying} />
              {account.name} · 1 {currency} = {number(account.exchangeRate)} {base} · {$t('fx.general')}
            </label>
          {/each}
        </form>
        <section class="impact" aria-live="polite">
          <h3>{changed ? $t('fx.preview') : $t('nav.accounts')}</h3>
          <p>{$t('fx.impact',{n:affected.length})}</p>
          {#if backdated}<p>{$t('fx.older')}</p>{/if}
          {#each affected as account}
            {@const balance = account.calculatedBalance ?? account.initialBalance}
            {@const before = account.rateMode === 'general' ? current[0]?.rate ?? account.exchangeRate : account.exchangeRate}
            <div class="balance">
              <div><b>{account.name}</b><small>{formatCurrency(balance,currency)} {currency}</small></div>
              <div class="amount">
                {#if valid && newest && newest !== before}
                  <small>{formatCurrency(balance*before,base)} →</small>
                  <strong>{formatCurrency(balance*newest,base)}</strong>
                {:else}<strong>{formatCurrency(balance*before,base)}</strong>{/if}
              </div>
            </div>
          {:else}
            {#if valid && rate}<p>100 {currency} ≈ {formatCurrency(100*rate,base)} {base}</p>{/if}
          {/each}
        </section>
        <div class="controls">
          <div class="actions bottom">
            <button class="primary" form="account-quote" type="submit" disabled={!valid || busy || querying || !changed}>{$t('fx.saveRate')}</button>
            {#if draft}
              <button type="button" disabled={busy || querying} onclick={()=>{adopt=[];choose(currency,today);}}>{$t('common.cancel')}</button>
            {/if}
          </div>
          {#if message}<p role="status" class:failed>{message}</p>{/if}
        </div>
      </div>
      <section class="provider">
        <label class="adopt">
          <input type="checkbox" checked={!!automatic} disabled={busy || querying} onchange={toggleSync} />
          {$t('fx.auto')} · {currency} → {base}
        </label>
        <p>{$t('fx.privacy')}</p>
        {#if automatic?.failed}<p class="failed" role="alert">{$t('fx.unavailable')}</p>
        {:else if automatic?.checked}<small>{$t('fx.checked')} · {formatDateShort(automatic.checked)}</small>{/if}
      </section>
      {#if rows.length}
        <details>
          <summary>{$t('fx.history')} ({rows.length})</summary>
          {#each rows as row}
            <div class="quote">
              <span>{formatDateShort(row.effective)}</span>
              <b>1 {row.currency} = {number(row.rate)} {base}</b>
              <small>{row.source==='Frankfurter'?'Frankfurter':$t('fx.manual')}</small>
              <button disabled={busy || querying} onclick={() => {adopt=[];choose(row.currency,row.effective);editor?.focus();}}>{$t('common.edit')}</button>
            </div>
          {/each}
        </details>
      {/if}
    {/if}
  {:else if busy}<p>{$t('common.loading')}</p>
  {:else if message}<p role="alert" class="failed">{message}</p>{/if}
</section>
<style>
  .rates { padding:clamp(.85rem,2vw,1.5rem); background:var(--bg-surface); color:var(--text-primary); border:1px solid var(--border-default); border-radius:var(--radius-md); font-size:.9rem; container-type:inline-size; font-variant-numeric:tabular-nums; }
  .modes,.actions,.quote,.balance,.rate-input { display:flex; align-items:center; gap:.65rem; flex-wrap:wrap; }
  .modes { display:inline-flex; padding:.25rem; background:var(--bg-elevated); border-radius:var(--radius-md); gap:.25rem; flex-wrap:nowrap; }
  .modes button { background:transparent; font-weight:600; border-color:transparent; }
  .modes button[aria-pressed=true],.primary { background:#245bc2; color:white; border-color:transparent; font-weight:600; }
  :global([data-ui='cyberpunk']) .modes button[aria-pressed=true],:global([data-ui='cyberpunk']) .primary { background:var(--accent-yellow); color:#100d11; }
  h3 { margin:0; font-size:1rem; }
  p,small { color:var(--text-secondary); line-height:1.5; font-size:.85rem; margin:.6rem 0; }
  small { display:block; margin:0; font-size:.8rem; }
  .overview,.columns,fieldset { display:grid; gap:1rem; margin:1.1rem 0; min-width:0; }
  .overview { grid-template-columns:1.15fr 1fr 1fr; background:var(--bg-elevated); padding:1rem; border-radius:var(--radius-md); align-items:center; }
  .columns { grid-template-columns:1.1fr 1fr; gap:1.4rem; margin-block:1.5rem; }
  .field,label { display:grid; gap:.4rem; min-width:0; font-size:.85rem; }
  .field > span { color:var(--text-secondary); }
  .field strong { font-size:1rem; }
  fieldset { padding:0; border:0; grid-template-columns:1fr 1fr; align-items:end; }
  form,.impact { min-width:0; }
  .impact,.preview { padding:1rem; background:var(--bg-elevated); border-radius:var(--radius-md); border-left:3px solid var(--accent-blue); }
  .balance,.quote { padding:.75rem 0; border-top:1px solid var(--border-default); justify-content:space-between; }
  .balance:last-child { padding-bottom:0; }
  .balance div { overflow-wrap:anywhere; min-width:0; }
  .balance .amount { display:flex; gap:.5rem; align-items:center; flex-wrap:wrap; }
  .amount strong,.preview strong { color:var(--accent-blue); font-size:1.1rem; }
  .preview { display:grid; gap:.55rem; margin-bottom:1rem; overflow-wrap:anywhere; }
  .preview strong { font-size:clamp(1.15rem,3cqw,1.65rem); }
  input,button,fieldset :global(.dp-trigger) { font:inherit; background:var(--bg-elevated); border:1px solid var(--border-default); color:var(--text-primary); border-radius:var(--radius-sm); padding:.55rem .75rem; min-width:0; min-height:2.65rem; }
  button,summary { cursor:pointer; }
  button:hover:not(:disabled) { border-color:var(--accent-blue); }
  button:disabled { opacity:.58; cursor:default; }
  .rate-input { position:relative; }
  .rate-input input { width:100%; padding-right:3.5rem; }
  .rate-input b { position:absolute; right:.8rem; pointer-events:none; color:var(--text-secondary); }
  .actions { gap:.5rem; }
  .actions button { font-size:.85rem; }
  .controls { grid-column:1; }
  .impact { grid-column:2; grid-row:1 / 3; }
  .manual { margin:1rem 0; max-width:20rem; }
  .pair { grid-template-columns:.75fr 1fr auto 1fr; }
  .swap { font-size:1.1rem; }
  .provider,details { border-top:1px solid var(--border-default); padding:1rem 0 .4rem; }
  .rates label.adopt { display:flex; flex-direction:row !important; text-transform:none; align-items:center; cursor:pointer; gap:.6rem; font-weight:600; }
  form .adopt { margin-top:1rem; }
  .adopt input { min-height:auto; width:1rem; height:1rem; flex:none; }
  .provider p { margin:.35rem 0 .35rem 1.6rem; }
  .quote { justify-content:flex-start; }
  .quote button { margin-left:auto; }
  summary { font-weight:600; padding:.25rem 0; }
  .failed { color:var(--accent-red); }
  @container(max-width:760px) {
    .impact { grid-column:1; grid-row:auto; }
    .columns,.overview { grid-template-columns:1fr; }
    .pair { grid-template-columns:minmax(0,1fr) auto minmax(0,1fr); gap:.5rem; }
    .pair label { grid-column:1/-1; }
  }
  @container(max-width:480px) {
    .modes { display:grid; grid-template-columns:1fr 1fr; }
    .modes button { padding:.45rem; font-size:.85rem; }
    fieldset { grid-template-columns:1fr; }
    .pair { grid-template-columns:minmax(0,1fr) auto; }
    .pair .field { grid-column:1; }
    .pair .swap { grid-column:2; grid-row:2/4; align-self:center; }
    .quote button { margin-left:0; }
    .overview { padding:.8rem; }
    .actions button { flex:auto; }
  }
</style>
