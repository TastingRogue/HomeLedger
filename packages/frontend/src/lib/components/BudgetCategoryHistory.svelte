<script lang="ts">
  import { display } from '#lib/stores/displayCurrency.ts';
  import { t } from '#lib/i18n/index.ts';
  import { apiGet, apiPut } from '#lib/api/client.ts';
  import type { CategoryHistory, ComparisonRule } from '#lib/api/budget-comparison.ts';
  import { formatCurrency as money } from '#lib/utils/format.ts';
  import { preferences } from '#lib/stores/preferences.ts';
  import { getIntlTag } from '#lib/i18n/registry.ts';
  import { budgetDialogFocus } from './budget-dialog-focus';
  let { categoryId, label, income, month, onclose, onactivity }: { categoryId: number; label: string; income: boolean; month: string; onclose: () => void; onactivity: (month: string, until: string) => void } = $props();
  let history = $state<CategoryHistory>([]);
  let loading = $state(true);
  let error = $state('');
  let enabled = $state(false);
  let percent = $state(20);
  let minimum = $state(10);
  let saving = $state(false);
  let saved = $state(false);
  let activeTab = $state<'history' | 'alerts'>('history');
  let version = 0;
  async function load() {
    const request = ++version;
    loading = true; error = '';
    try {
      const [items, rules] = await Promise.all([
        apiGet<CategoryHistory>(`/budgets/comparison/history?month=${month}&categoryId=${categoryId}`),
        income ? Promise.resolve([]) : apiGet<ComparisonRule[]>('/budgets/comparison/rules'),
      ]);
      if (request !== version) return;
      history = items;
      const rule = rules.find(r => r.categoryId === categoryId);
      enabled = rule?.enabled ?? false; percent = rule?.percentThreshold ?? 20; minimum = rule?.minimumDifference ?? 10;
    } catch (e) { if (request === version) error = e instanceof Error ? e.message : String(e); }
    finally { if (request === version) loading = false; }
  }
  $effect(() => { void categoryId; void month; void load(); return () => { version++; }; });
  async function save() {
    saving = true; saved = false; error = '';
    try {
      await apiPut('/budgets/comparison/rules', { categoryId, enabled, percentThreshold: Number(percent), minimumDifference: Number(minimum) });
      saved = true;
    } catch (e) { error = e instanceof Error ? e.message : String(e); }
    finally { saving = false; }
  }
  const maximum = $derived(Math.max(1, ...history.map(row => row.actual)));
  function monthLabel(value: string) { return new Intl.DateTimeFormat(getIntlTag($preferences.locale), { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(value + '-01T12:00:00Z')); }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<!-- svelte-ignore a11y_interactive_supports_focus -->
<div class="history-overlay" role="dialog" aria-modal="true" aria-labelledby="budget-history-title" onkeydown={e => { if (e.key === 'Escape' && !saving) onclose(); }}>
  <section class="history-panel" use:budgetDialogFocus>
    <header><div><span class="eyebrow">{$t('budgets.compare_history')}</span><h2 id="budget-history-title">{label}</h2></div><button aria-label={$t('common.close')} disabled={saving} onclick={onclose}>×</button></header>
    {#if error}<p role="alert">{error}</p>{/if}
    {#if loading}<p role="status">{$t('budgets.loading')}</p>
    {:else if !history.length}<button onclick={load}>{$t('budgets.copy_retry')}</button>
    {:else}
      {#if !income}<nav class="history-tabs" aria-label={label}><button aria-pressed={activeTab === 'history'} onclick={() => activeTab = 'history'}>{$t('budgets.compare_history_tab')}</button><button aria-pressed={activeTab === 'alerts'} onclick={() => activeTab = 'alerts'}>{$t('budgets.compare_watch')}</button></nav>{/if}
      {#if activeTab === 'history'}
      <p class="hint">{$t('budgets.compare_history_help')}</p>
      <div class="history-chart">
        {#each history as row}<button class="history-row" disabled={row.isFuture} aria-label={`${monthLabel(row.month)}: ${row.isFuture ? $t('budgets.compare_future') : $display.money(row.actual)}`} onclick={() => onactivity(row.month, row.end)}>
          <span>{monthLabel(row.month)}</span><span class="bar-track" aria-hidden="true"><span class="bar" style:width={`${row.actual / maximum * 100}%`}></span></span><strong>{row.isFuture ? '—' : $display.money(row.actual)}</strong>
          <small>{row.isFuture ? $t('budgets.compare_future') : row.isCurrent ? $t('budgets.compare_until', { date: new Intl.DateTimeFormat(getIntlTag($preferences.locale), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(row.end + 'T12:00:00Z')) }) : $t('budgets.compare_complete')}</small>{#if !row.isFuture}<small class="difference">{row.difference > 0 ? '+' : ''}{$display.money(row.difference)} · {row.percent === null ? $t('budgets.compare_no_baseline') : `${row.percent > 0 ? '+' : ''}${row.percent}%`}</small>{/if}
        </button>{/each}
      </div>
      {:else if !income}<form onsubmit={e => { e.preventDefault(); void save(); }}>

          <p class="hint">{$t('budgets.compare_watch_help')}</p>
          <label class="toggle"><input type="checkbox" bind:checked={enabled} disabled={saving} onchange={() => saved = false} />{$t('budgets.compare_enable')}</label>
          <div class="rule-fields"><label>{$t('budgets.compare_percent')}<input type="number" min="0.01" max="10000" step="0.01" required bind:value={percent} disabled={saving} oninput={() => saved = false} /></label>
          <label>{$t('budgets.compare_minimum')} ({$preferences.currency})<input type="number" min="0.01" max="999999999.99" step="0.01" required bind:value={minimum} disabled={saving} oninput={() => saved = false} /></label></div>
          <p class="example">{$t('budgets.compare_example', { previous: money(100), next: money(100 + Math.max(Number(minimum) || 0, Number(percent) || 0)) })}</p>
          <p class="hint">{$t('budgets.compare_watch_periods')}</p>
          <footer><button class="primary" type="submit" disabled={saving}>{saving ? $t('budgets.loading') : $t('common.save')}</button>
          {#if saved}<p role="status">{$t('budgets.saved')}</p>{/if}
        </footer>
      </form>{/if}
    {/if}
  </section>
</div>

<style>
  .history-overlay { position:fixed; inset:0; z-index:1090; background:#0009; display:grid; place-items:center; padding:1rem; }
  .history-panel { width:100%; max-width:650px; max-height:88dvh; overflow:auto; overscroll-behavior:contain; padding:1.5rem; border:1px solid var(--border-default); border-radius:var(--radius-lg); background:var(--bg-surface); color:var(--text-primary); }
  header { display:flex; align-items:center; justify-content:space-between; gap:1rem; margin-bottom:1rem; }
  h2 { margin:.3rem 0 0; font-size:1.2rem; } .eyebrow { font-size:.75rem; color:var(--text-secondary); } .hint { color:var(--text-secondary); font-size:.8rem; line-height:1.6; }
  button { font:inherit; font-size:.8rem; color:var(--text-primary); border:1px solid var(--border-default); border-radius:var(--radius-sm); background:var(--bg-elevated); padding:.45rem .8rem; cursor:pointer; }
  button:disabled { opacity:.5; cursor:wait; } button:focus-visible,input:focus-visible { outline:2px solid var(--accent-blue); outline-offset:3px; }
  .history-row { display:grid; grid-template-columns:95px 1fr auto; gap:.4rem .75rem; width:100%; text-align:left; padding:.75rem 0; border:0; border-bottom:1px solid var(--border-subtle); background:transparent; border-radius:0; align-items:center; font-variant-numeric:tabular-nums; }
  .history-row small { grid-column:1/3; color:var(--text-secondary); font-size:.7rem; } .history-row .difference { grid-column:3; text-align:right; }
  .bar-track { background:var(--border-subtle); height:8px; overflow:hidden; border-radius:2px; } .bar { display:block; height:100%; background:var(--accent-blue); }
  .history-tabs { display:flex; gap:.5rem; padding-bottom:1rem; border-bottom:1px solid var(--border-default); } .history-tabs button { min-height:40px; } .history-tabs [aria-pressed=true] { background:var(--accent-blue); color:var(--text-on-accent,white); } footer { display:flex; align-items:center; gap:1rem; margin-top:1.5rem; padding-top:1rem; border-top:1px solid var(--border-default); } footer .primary { min-height:40px; min-width:110px; } .history-row:disabled { opacity:1; cursor:default; }

  label { display:grid; gap:.5rem; font-size:.8rem; } .toggle { display:flex; align-items:center; margin:1rem 0; } .rule-fields { display:grid; grid-template-columns:1fr 1fr; gap:1rem; } input { min-width:0; width:100%; } input[type=checkbox] { width:auto; } .example { margin:1rem 0 .75rem; padding:.75rem; background:var(--bg-elevated); font-size:.8rem; line-height:1.5; } .primary { background:var(--accent-blue); color:var(--text-on-accent,white); }
  :global([data-ui='cyberpunk']) .history-panel .toggle { flex-direction:row; justify-content:flex-start; text-align:left; gap:.6rem; }
  :global([data-ui='cyberpunk']) .history-panel { border-color:#74691e; border-radius:0 0 12px 0; } :global([data-ui='cyberpunk']) .eyebrow { display:inline-block; background:#fcee0a; color:#100b10; padding:4px 20px 4px 8px; clip-path:polygon(0 0,100% 0,calc(100% - 10px) 100%,0 100%); } :global([data-ui='cyberpunk']) .primary, :global([data-ui='cyberpunk']) .history-tabs [aria-pressed=true] { background:#fcee0a; color:#100b10; }
  @media(hover:hover) { .history-row:hover { background:var(--bg-elevated); } }
  @media(max-width:540px) { .history-panel { padding:1rem; } .history-row { grid-template-columns:75px 1fr auto; gap:.4rem; } .history-row .difference { grid-column:1/-1; } .rule-fields { grid-template-columns:1fr; } }
</style>
