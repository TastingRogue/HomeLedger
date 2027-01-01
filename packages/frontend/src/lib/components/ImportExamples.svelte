<script lang="ts">
  import { onMount } from 'svelte';
  import { apiGet, apiPost } from '#lib/api/client.ts';
  import { examples, type Sample } from '#lib/api/import-examples.ts';
  import { nowDatetimeLocal } from '#lib/utils/format.ts';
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
  let name = $state('Coffee');
  let date = $state(nowDatetimeLocal().slice(0,10));
  let format = $state<keyof ReturnType<typeof examples>>('JSON');
  let feedback = $state('');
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
    feedback = '';
    try {
      const data = await apiPost<{results: {status:string;categoryId?:number;code?:string}[]}>('/transactions/import', JSON.parse(body));
      if (body !== samples?.JSON) return;
      const result = data.results[0];
      feedback = result?.status === 'ready'
        ? $t('automation.ready') + ' · ' + $t('common.category') + ' — ' + categories.find(c => c.id === result.categoryId)?.name
        : result?.code === 'FX_MISSING' ? $t('fx.missing')
        : result?.code === 'CATEGORY_REQUIRED' ? $t('quick.err_category_required')
        : result?.status === 'duplicate' || result?.status === 'review'
          ? $t('automation.review') + ' · ' + $t('import.status_duplicate')
          : $t('common.error_invalid_input');
    } catch { feedback = $t('common.error'); }
    finally { pending = false; }
  }

  async function copy() {
    if (!samples) return;
    try { await navigator.clipboard.writeText(samples[format]); feedback = $t('automation.copied'); }
    catch { code?.focus(); code?.select(); feedback = $t('automation.select'); }
  }
</script>

<div class="examples">
  <p>{$t('automation.help')}</p>
  <p><code>POST /api/v1/transactions/import</code> · <code>write:transactions</code></p>
  {#if loading}<p>{$t('common.loading')}</p>
  {:else if failed}<p role="alert">{$t('common.error_loading_options')}</p>
  {:else if !account}<a href="/cuentas">{$t('accounts.no_accounts')}</a>
  {:else}
    <div class="fields" onchange={() => feedback = ''} oninput={() => feedback = ''}>
      <label>{$t('common.account')}
        <select bind:value={accountId}>
          {#each accounts as a}<option value={a.id}>{a.name} · {a.currency}</option>{/each}
        </select>
      </label>
      <label>{$t('common.name')}
        <input bind:value={name} maxlength="100" />
      </label>
      <div class="date">{$t('common.date')}
        <DatePicker bind:value={date} label={$t('common.date')} onchange={() => feedback = ''} />
      </div>
      <label>{$t('common.type')}
        <select bind:value={type} onchange={() => categoryId = undefined}>
          <option value="expense">{$t('search.type_expense')}</option>
          <option value="income">{$t('search.type_income')}</option>
        </select>
      </label>
      <label>{$t('common.amount')} · {account.currency}
        <input type="number" min="0.01" step="0.01" max="999999999.99" bind:value={amount} />
      </label>
      <label>{$t('common.category')}
        <select bind:value={categoryId}>
          <option value={undefined}>{$t('automation.rules')}</option>
          {#each available as cat}<option value={cat.id}>{cat.name}</option>{/each}
        </select>
      </label>
    </div>
    {#if samples}
      <div class="bar">
        {#each Object.keys(samples) as name}
          <button aria-pressed={format === name} onclick={() => {format = name as typeof format; feedback = '';}}>{name}</button>
        {/each}
      </div>
      <p>{format === 'n8n' ? $t('automation.n8n') : $t('automation.key')}</p>
      <textarea bind:this={code} readonly aria-label={format} value={samples[format]} rows="7"></textarea>
      <div class="bar">
        <button class="primary" disabled={pending} onclick={test}>{$t('automation.test')}</button>
        <button onclick={copy}>{$t('automation.copy')}</button>
        {#if format === 'n8n'}
          <a download="homeledger-n8n.json" href={'data:application/json;charset=utf-8,'+encodeURIComponent(samples.n8n)}>{$t('common.download')} n8n</a>
        {/if}
        <a href="https://github.com/TastingRogue/HomeLedger/blob/main/docs/AUTOMATION.md" target="_blank" rel="noopener">{$t('automation.guide')} (EN)</a>
      </div>
      <p role="status">{feedback}</p>
    {:else}<p role="alert">{$t('common.error_invalid_input')}</p>{/if}
  {/if}
</div>
<style>
  .examples {container-type:inline-size; min-width:0; font-size:.9rem}
  p {line-height:1.5; margin:.55rem 0; color:var(--text-secondary); overflow-wrap:anywhere}
  code {color:var(--text-primary)}
  .fields {display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:.9rem; margin:1rem 0}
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
  @container(max-width:740px) { .fields {grid-template-columns:repeat(2,minmax(0,1fr))} }
  @container(max-width:410px) { .fields {grid-template-columns:1fr} }
</style>
