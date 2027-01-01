<script lang="ts">
  import { onMount } from 'svelte';
  import { apiGet, apiPost } from '#lib/api/client.ts';
  import { examples, type Sample } from '#lib/api/import-examples.ts';
  import Icon from './Icon.svelte';
  import { formatCurrency, formatDate, nowDatetimeLocal } from '#lib/utils/format.ts';
  import { t } from '#lib/i18n/index.ts';
  import DatePicker from './DatePicker.svelte';
  import type { Account, Category } from '@homeledger/shared';

  let accounts = $state<Account[]>([]);
  let categories = $state<(Category & {type?: string})[]>([]);
  let loading = $state(true);
  let failed = $state(false);
  let accountId = $state<number>();
  let categoryId = $state<number>();
  let type = $state<Sample['type']>('expense');
  let amount = $state<number | undefined>(25);
  let name = $state('');
  let date = $state(nowDatetimeLocal().slice(0,10));
  let format = $state<keyof ReturnType<typeof examples>>('JSON');
  let feedback = $state('');
  let outcome = $state<'ready' | 'review' | 'error'>();
  let matched = $state<number>();
  let copyMessage = $state('');
  const category = $derived(categories.find(c => c.id === (matched ?? categoryId)));
  function resetResult() {
    feedback = '';
    outcome = undefined;
    matched = undefined;
    copyMessage = '';
  }
  let pending = $state(false);
  let code = $state<HTMLTextAreaElement>();
  const account = $derived(accounts.find(a => a.id === accountId));
  const available = $derived(categories.filter(c => !c.type || c.type === 'Ambos' ||
    c.type === (type === 'expense' ? 'Gasto' : 'Ingreso')));
  const samples = $derived(account && name.trim() && date && amount && amount > 0 && amount <= 999999999.99 &&
    Number(amount.toFixed(2)) === amount ? examples(window.location.origin, {
      accountId:account.id, currency:account.currency, categoryId, amount, type, date, name:name.trim()
    }) : null);
  onMount(async () => {
    name = $t('automation.sample');
    try {
      const [all,cats] = await Promise.all([apiGet<Account[]>('/accounts'),apiGet<typeof categories>('/categories')]);
      accounts = all.filter(a => a.status === 'Activo');
      accountId = accounts[0]?.id;
      categories = cats;
    } catch { failed = true; }
    finally { loading = false; }
  });

  async function test() {
    if (!samples) return;
    const body = samples.JSON;
    pending = true;
    resetResult();
    try {
      const data = await apiPost<{results: {status:string;categoryId?:number;code?:string}[]}>('/transactions/import', JSON.parse(body));
      if (body !== samples?.JSON) return;
      const result = data.results[0];
      if (result?.status === 'ready') {
        matched = result.categoryId;
        outcome = 'ready';
        feedback = $t('automation.ready');
      } else if (result?.status === 'duplicate' || result?.status === 'review') {
        outcome = 'review';
        feedback = result.status === 'duplicate' ? $t('automation.duplicate')
          : result.code === 'REFERENCE_CONFLICT' ? $t('automation.conflict') : $t('automation.similar');
      } else {
        outcome = 'error';
        feedback = result?.code === 'FX_MISSING' ? $t('fx.missing')
          : result?.code === 'CATEGORY_REQUIRED' ? $t('quick.err_category_required')
          : $t('common.error_invalid_input');
      }
    } catch {
      if (body === samples?.JSON) {
        outcome = 'error';
        feedback = $t('common.error');
      }
    } finally { pending = false; }
  }

  async function copy() {
    if (!samples) return;
    const text = samples[format];
    try {
      await navigator.clipboard.writeText(text);
      if (text === samples?.[format]) copyMessage = $t('automation.copied');
    } catch {
      code?.focus();
      code?.select();
      copyMessage = $t('automation.select');
    }
  }
</script>

<div class="examples">
  <p class="hint">{$t('automation.help')}</p>
  {#if loading}<p>{$t('common.loading')}</p>
  {:else if failed}<p role="alert">{$t('common.error_loading_options')}</p>
  {:else if !account}<a href="/cuentas">{$t('accounts.no_accounts')}</a>
  {:else}
    <div class="layout">
    <div class="fields" onchange={resetResult} oninput={resetResult}>
      <label>{$t('common.account')}
        <select bind:value={accountId}>
          {#each accounts as a}<option value={a.id}>{a.name} · {a.currency}</option>{/each}
        </select>
      </label>
      <label>{$t('common.name')}
        <input bind:value={name} maxlength="100" required />
      </label>
      <div class="date">{$t('common.date')}
        <DatePicker bind:value={date} label={$t('common.date')} onchange={resetResult} />
      </div>
      <label>{$t('common.type')}
        <select bind:value={type} onchange={() => categoryId = undefined}>
          <option value="expense">{$t('search.type_expense')}</option>
          <option value="income">{$t('search.type_income')}</option>
        </select>
      </label>
      <label>{$t('common.amount')} · {account.currency}
        <input type="number" required min="0.01" step="0.01" max="999999999.99" bind:value={amount} />
      </label>
      <label>{$t('common.category')}
        <select bind:value={categoryId}>
          <option value={undefined}>{$t('automation.rules')}</option>
          {#each available as cat}<option value={cat.id}>{cat.name}</option>{/each}
        </select>
      </label>
    </div>

      <section class="preview" aria-label={$t('backup.preview_title')}>
        <div class="heading"><Icon name="wallet" size={17} /> {$t('backup.preview_title')}</div>
        <div class="summary">
          <strong>{name.trim() || '—'}</strong>
          <b class:expense={type === 'expense'}>{#if samples && amount}{type === 'expense' ? '−' : '+'}{formatCurrency(amount,account.currency)}{:else}—{/if}</b>
        </div>
        <p>{account.name} · {date ? formatDate(date+'T12:00:00') : '—'}</p>
        <p class="category"><Icon name="tag" size={15} /> {category?.name ?? $t('automation.rules')}</p>
        <button type="button" class="primary" disabled={!samples || pending} onclick={test}>
          {pending ? $t('common.loading') : $t('automation.test')}
        </button>
        <div class="status" role="status" data-state={outcome}>
          {#if !samples}
            {!name.trim() ? $t('accounts.name_required') : !date ? $t('datepicker.select_date') : $t('quick.err_amount_invalid')}
          {:else if feedback}
            <Icon name={outcome === 'ready' ? 'check' : 'alert-triangle'} size={17} />
            {feedback}
          {/if}
        </div>
      </section>
    </div>
    {#if samples}
      <div class="tools">
        <a class="download" download="homeledger-n8n.json" href={'data:application/json;charset=utf-8,'+encodeURIComponent(samples.n8n)}>
          <Icon name="download" size={17} /> {$t('automation.template')}
        </a>
        <a href="https://github.com/TastingRogue/HomeLedger/blob/main/docs/AUTOMATION.md" target="_blank" rel="noopener">{$t('automation.guide')} (EN) ↗</a>
      </div>
      <details>
        <summary>{$t('automation.examples')}</summary>
        <div class="bar">
          {#each Object.keys(samples) as lang}
            <button type="button" aria-pressed={format === lang} onclick={() => {format = lang as typeof format; copyMessage = '';}}>{lang}</button>
          {/each}
        </div>
        <p><code>POST /api/v1/transactions/import</code> · <code>write:transactions</code></p>
        <p>{format === 'n8n' ? $t('automation.n8n') : $t('automation.key')}</p>
        <p>{$t('automation.helpCode')}</p>
        <textarea bind:this={code} readonly aria-label={format} value={samples[format]} rows="8"></textarea>
        <div class="tools">
          <button type="button" onclick={copy}>{$t('automation.copy')}</button>
          <span role="status">{copyMessage}</span>
        </div>
      </details>
    {/if}
  {/if}
</div>

<style>
  .examples {container-type:inline-size; min-width:0; font-size:.9rem; overflow-wrap:anywhere}
  p {line-height:1.5; margin:.4rem 0; color:var(--text-secondary)}
  .hint {margin-bottom:1rem}
  .layout {display:grid; grid-template-columns:minmax(0,1.55fr) minmax(18rem,1fr); gap:1.4rem; align-items:start}
  .fields {display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:1rem}
  .preview {background:var(--bg-deep); border:1px solid var(--border-default); border-radius:var(--radius-md); padding:1rem; min-width:0}
  .heading,.category,.status,.download {display:flex; align-items:center; gap:.5rem}
  .heading {font-weight:600; margin-bottom:1rem}
  .summary {display:flex; justify-content:space-between; align-items:baseline; flex-wrap:wrap; gap:.4rem; font-size:1.05rem}
  .summary b {color:var(--accent-green); font-size:1.25rem; font-variant-numeric:tabular-nums}
  .summary b.expense {color:color-mix(in srgb,var(--accent-red) 75%,var(--text-primary))}
  .primary {width:100%; margin-top:.75rem; font-weight:600}
  .status {color:var(--accent-red); font-weight:600}
  .status:not(:empty) {margin-top:.7rem}
  .status[data-state=ready] {color:var(--accent-green)}
  .status[data-state=review] {color:var(--accent-orange)}
  .tools {display:flex; align-items:center; gap:1rem; flex-wrap:wrap; margin-top:1rem}
  .download {padding:.6rem .85rem; justify-content:center; border:1px solid var(--border-default); color:var(--text-primary); text-decoration:none; background:var(--bg-elevated); border-radius:var(--radius-sm); font-weight:600}
  details {border-top:1px solid var(--border-default); margin-top:1rem}
  summary {padding:1rem 0 .25rem; cursor:pointer; font-weight:600}
  button:disabled {opacity:.6; cursor:default}
  button:not(:disabled):hover,.download:hover {filter:brightness(1.15)}
  @media(prefers-reduced-motion:no-preference) {
    button {transition:transform 150ms ease-out}
    button:active:not(:disabled) {transform:scale(.96)}
  }
  .fields label,.date {display:grid; gap:.4rem; min-width:0; align-content:end; margin:0}
  :global([data-ui='cyberpunk']) .date {font:600 11px/1.4 'HL Rajdhani',sans-serif; text-transform:uppercase; letter-spacing:1px}
  .date :global(.dp-trigger) {min-height:2.6rem}
  input,select,button,textarea {min-width:0; min-height:2.6rem; border:1px solid var(--border-default); border-radius:var(--radius-sm); background:var(--bg-elevated); color:var(--text-primary); font:inherit; padding:.5rem .7rem}
  input,select,textarea {width:100%;box-sizing:border-box}
  textarea {font: .82rem/1.5 monospace; resize:vertical}
  .bar {display:flex; flex-wrap:wrap; align-items:center; gap:.5rem; margin:.7rem 0}
  button {cursor:pointer}
  button[aria-pressed=true],.primary {background:#245bc2; color:white; border-color:transparent}
  :global([data-ui='cyberpunk']) button[aria-pressed=true], :global([data-ui='cyberpunk']) .primary {background:var(--accent-yellow);color:#100d11}
  a {color:var(--accent-blue);text-decoration:underline;text-underline-offset:.2em}

  @container(max-width:770px) {
    .layout {grid-template-columns:minmax(0,1fr); gap:1rem}
  }
  @container(max-width:500px) {
    .bar {display:grid;grid-template-columns:repeat(6,minmax(0,1fr))}
    .bar button {grid-column:span 2; padding:.35rem}
    .bar button:nth-child(-n+2) {grid-column:span 3}
    .fields {gap:.8rem}
    .fields label:first-child,.fields label:nth-child(2),.fields label:last-child,.date {grid-column:1/-1}
    .tools {gap:.7rem;justify-content:center}
    .download {width:100%;box-sizing:border-box}
  }
</style>
