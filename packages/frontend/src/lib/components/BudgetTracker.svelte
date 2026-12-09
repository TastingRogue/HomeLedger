<script lang="ts">
  import { budgetDialogFocus } from './budget-dialog-focus';
  import { t } from '#lib/i18n/index.ts';
  import { getIntlTag } from '#lib/i18n/registry.ts';
  import { preferences } from '#lib/stores/preferences.ts';
  import { formatCurrency } from '#lib/utils/format.ts';
  import { apiGet } from '#lib/api/client.ts';
  import { listBudgets, updateBudget, type BudgetWithProgress } from '#lib/api/budgets.ts';
  import { modalPanel, scrim } from '#lib/motion/index.ts';

  let { budgets, categories, month, onmonth, oncreate, onedit, ondelete, oncopy, onupdated }: {
    budgets: BudgetWithProgress[]; categories: { id: number; name: string; type?: string }[]; month: string;
    onmonth: (month: string) => void; oncreate: () => void;
    onedit: (budget: BudgetWithProgress) => void; ondelete: (budget: BudgetWithProgress) => void;
    oncopy: (budget: BudgetWithProgress) => void; onupdated: () => Promise<void>;
  } = $props();
  let selectedId = $state<number | undefined>();
  let overview = $state<BudgetWithProgress | null>(null);
  let overviewError = $state('');
  $effect(() => {
    const currentMonth = month;
    void budgets;
    let cancelled = false;
    overview = null; overviewError = '';
    apiGet<BudgetWithProgress>(`/budgets/overview?month=${currentMonth}`).then(value => { if (!cancelled) overview = value; }).catch(e => { if (!cancelled) overviewError = String(e.message ?? e); });
    return () => { cancelled = true; };
  });
  const budget = $derived(budgets.find(row => row.id === selectedId) ?? overview);
  const isOverview = $derived(!selectedId || !budgets.some(row => row.id === selectedId));
  function isIncome(id: number) { return categories.find(cat => cat.id === id)?.type === 'Ingreso'; }
  const rows = $derived(budget ? budget.categories.map(row => ({ ...row, income: isIncome(row.categoryId), label: categories.find(cat => cat.id === row.categoryId)?.name ?? String(row.categoryId) })).sort((a,b) => Number(b.income)-Number(a.income)) : []);
  const rollover = $derived(budget ? [...budget.categories, ...(budget.tags ?? [])].reduce((sum, row) => sum + row.rollover, 0) : 0);
  const remaining = $derived(budget ? budget.totalAllocated + rollover - budget.totalSpent : 0);
  let editId = $state<number | null>(null);
  let amount = $state<string | number>('');
  let busy = $state(false);
  let error = $state('');
  let notice = $state('');
  let previous = $state<BudgetWithProgress[] | null>(null);
  let sourceId = $state<number | undefined>();
  let copyMonth = $state('');
  let copyLoading = $state(false);
  let copyError = $state('');
  let copyVersion = 0;
  function closeCopy() { copyVersion++; previous = null; copyLoading = false; }
  function monthName(value: string) { return new Intl.DateTimeFormat(getIntlTag($preferences.locale), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(value + '-01T12:00:00Z')); }
  type Activity = { transactionId: number; splitId: number | null; name: string; date: string; account: string; amount: number };
  let activity = $state<Activity[] | null>(null);
  let activityTitle = $state('');
  let activityLoading = $state(false);
  let activityError = $state('');
  let activityVersion = 0;
  const money = formatCurrency;
  function adjacent(offset: number) {
    const [year, value] = month.split('-').map(Number);
    return new Date(Date.UTC(year, value - 1 + offset, 1)).toISOString().slice(0, 7);
  }
  function date(value: string) { return new Intl.DateTimeFormat(getIntlTag($preferences.locale), { dateStyle: 'medium' }).format(new Date(value.slice(0, 10) + 'T12:00:00')); }
  function categoryName(id: number) { return categories.find(cat => cat.id === id)?.name ?? String(id); }
  function changeMonth(value: string) { if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) { selectedId = undefined; editId = null; error = ''; notice = ''; onmonth(value); } }
  async function saveAllocation() {
    if (!budget || isOverview || editId === null || busy) return;
    const value = Number(amount);
    if (amount === '' || !Number.isFinite(value) || value <= 0 || value > 999999999.99 || Math.abs(value * 100 - Math.round(value * 100)) > 0.00001) {
      error = $t('budgets.valid_amount'); return;
    }
    busy = true; error = '';
    try {
      await updateBudget(budget.id, { categories: budget.categories.map(row => ({ categoryId: row.categoryId, allocated: row.categoryId === editId ? value : row.allocated })) });
      editId = null; notice = $t('budgets.saved'); await onupdated();
    } catch (e) { error = e instanceof Error ? e.message : $t('budgets.error_saving'); }
    finally { busy = false; }
  }
  async function loadCopyMonth(value: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return;
    const version = ++copyVersion;
    copyMonth = value; previous = []; sourceId = undefined; copyLoading = true; copyError = '';
    try {
      const plans = (await listBudgets(value)).filter(row => row.period === 'Mensual' && row.startDate.slice(0, 7) === value);
      if (version === copyVersion) { previous = plans; sourceId = plans[0]?.id; }
    } catch (e) { if (version === copyVersion) copyError = e instanceof Error ? e.message : $t('budgets.error_loading'); }
    finally { if (version === copyVersion) copyLoading = false; }
  }
  function copyPrevious() { void loadCopyMonth(adjacent(-1)); }
  async function showActivity(label: string, categoryId?: number, tagId?: number) {
    if (!budget) return;
    const version = ++activityVersion;
    activityTitle = label; activity = []; activityLoading = true; activityError = '';
    try {
      const query = categoryId !== undefined ? `?categoryId=${categoryId}` : tagId !== undefined ? `?tagId=${tagId}` : '';
      const result = await apiGet<Activity[]>(isOverview ? `/budgets/overview/activity?month=${month}${categoryId !== undefined ? `&categoryId=${categoryId}` : ''}` : `/budgets/${budget.id}/activity${query}`);
      if (version === activityVersion) activity = result;
    } catch (e) { if (version === activityVersion) activityError = e instanceof Error ? e.message : $t('budgets.error_loading'); }
    finally { if (version === activityVersion) activityLoading = false; }
  }
  function closeActivity() { activityVersion++; activity = null; }
</script>

<section class="budget-tracker" aria-label={$t('budgets.title')}>
  <div class="tracking-toolbar">
    <div class="month-nav">
      <button aria-label={$t('budgets.previous_month')} onclick={() => changeMonth(adjacent(-1))}>←</button>
      <label class="month-label">{$t('budgets.month')}<input type="month" value={month} onchange={e => changeMonth(e.currentTarget.value)} /></label>
      <button aria-label={$t('budgets.next_month')} onclick={() => changeMonth(adjacent(1))}>→</button>
    </div>
    {#if budgets.length > 0}<label class="budget-picker">{$t('budgets.select_budget')}
      <select value={isOverview ? 0 : budget?.id} onchange={e => { selectedId = Number(e.currentTarget.value) || undefined; editId = null; error = ''; }}>
        <option value={0}>{$t('budgets.all_budgets')}</option>{#each budgets as item}<option value={item.id}>{item.name}</option>{/each}
      </select>
    </label>{/if}
    <button class="copy-button" disabled={busy} onclick={copyPrevious}>{$t('budgets.copy_previous')}</button>
  </div>
  {#if overviewError}<p role="alert">{overviewError}</p>{/if}
  {#if error}<p class="error-message" role="alert">{error}</p>{/if}
  {#if notice}<p class="success-message" role="status">{notice}</p>{/if}
  {#if budget}
    <div class="tracking-heading"><div><h2>{isOverview ? $t('budgets.all_budgets') : budget.name}</h2><p>{date(budget.startDate)} — {date(budget.endDate)}</p></div>
      <div class="actions">{#if !isOverview}<button onclick={() => onedit(budget!)}>{$t('budgets.edit_title')}</button><button class="danger" onclick={() => ondelete(budget!)}>{$t('common.delete')}</button>{/if}</div>
    </div>
    <p class="tracking-help">{isOverview ? $t('budgets.overview_help') : $t('budgets.tracking_help')}</p>
    <div class="tracking-summary">
      <section class="plan-card"><h3>{$t('budgets.planned')}</h3>
        <dl><div><dt>{$t('budgets.expected_income')}</dt><dd>{budget.expectedIncome == null ? '—' : money(budget.expectedIncome)}</dd></div>
        <div><dt>{$t('budgets.budgeted_expenses')}</dt><dd>{money(budget.totalAllocated)}</dd></div>
        <div class="summary-total"><dt>{$t('budgets.projected_savings')}</dt><dd class:negative={(budget.expectedIncome ?? 0) - budget.totalAllocated < 0 && budget.expectedIncome != null}>{budget.expectedIncome == null ? '—' : money(budget.expectedIncome - budget.totalAllocated)}</dd></div></dl>
        {#if budget.expectedIncome == null && !isOverview}<button class="text-button" onclick={() => onedit(budget!)}>{$t('budgets.add_expected_income')}</button>{/if}
      </section>
      <section class="actual-card"><h3>{$t('budgets.actual')}</h3>
        <dl><div><dt>{$t('budgets.income')}</dt><dd>{money(budget.totalIncome ?? 0)}</dd></div>
        <div><dt>{$t('budgets.all_expenses')}</dt><dd>{money(budget.totalExpenses ?? 0)}</dd></div>
        <div class="summary-total"><dt>{$t('budgets.actual_savings')}</dt><dd class:negative={(budget.totalIncome ?? 0) - (budget.totalExpenses ?? 0) < 0}>{money((budget.totalIncome ?? 0) - (budget.totalExpenses ?? 0))}</dd></div></dl>
      </section>
      <section class="remaining-card"><h3>{$t('budgets.remaining')}</h3><strong class:negative={remaining < 0}>{money(remaining)}</strong>
        <p>{$t('budgets.remaining_hint')}</p>{#if rollover !== 0}<p>{$t('budgets.carried_over')}: {money(rollover)}</p>{/if}
        <button class="text-button" onclick={() => showActivity($t('budgets.spent'))}>{$t('budgets.view_spending')} →</button>
      </section>
    </div>
    <section class="tracking-table"><h3>{$t('budgets.by_category')}</h3><p>{$t(isOverview ? 'budgets.overview_table_help' : 'budgets.table_help')}</p>
      <div class="table-scroll"><table><thead><tr><th>{$t('common.category')}</th><th>{$t('budgets.budgeted')}</th><th>{$t('budgets.actual')}</th>{#if rollover !== 0}<th>{$t('budgets.carried_over')}</th>{/if}<th>{$t('budgets.balance_column')}</th></tr></thead>
        <tbody>{#each rows as row, index (row.categoryId)}
          {#if index === 0 || rows[index-1].income !== row.income}<tr class="group-row"><th colspan={rollover !== 0 ? 5 : 4}>{row.income ? $t('transactions.income') : $t('transactions.expenses')}</th></tr>{/if}
          {@const available = row.allocated + row.rollover}
          {@const warning = !row.income && available > 0 && row.spent >= available * budget.alertThreshold / 100}
          <tr><th scope="row"><span>{row.label}</span>{#if !row.income}<div class="usage-track" aria-hidden="true"><span class:warning class:over={row.remaining < 0} style:width={`${Math.min(100, available > 0 ? row.spent / available * 100 : 0)}%`}></span></div>{/if}{#if isOverview}<small class="allocation-links">{#each budgets.filter(p => p.categories.some(c => c.categoryId === row.categoryId)) as plan}<button class="text-button" onclick={() => selectedId = plan.id}>{plan.name}</button>{/each}</small>{/if}</th>
            <td>{#if isOverview}{money(row.allocated)}{:else if editId === row.categoryId}<form class="inline-editor" onsubmit={e => { e.preventDefault(); void saveAllocation(); }}>
              <input aria-label={`${$t('budgets.budgeted')} · ${row.label}`} type="number" min="0.01" max="999999999.99" step="0.01" bind:value={amount} disabled={busy} />
              <button type="submit" disabled={busy} aria-label={$t('common.save')}>✓</button><button type="button" disabled={busy} onclick={() => editId = null} aria-label={$t('common.cancel')}>×</button>
            </form>{:else}<button class="amount-button" aria-label={`${$t('common.edit')} · ${row.label}`} onclick={() => { editId = row.categoryId; amount = row.allocated; }}>{money(row.allocated)} <span aria-hidden="true">✎</span></button>{/if}</td>
            <td><button class="text-button" aria-label={`${$t('budgets.view_activity')} · ${row.label}`} onclick={() => showActivity(row.label, row.categoryId)}>{money(row.spent)}</button></td>
            {#if rollover !== 0}<td>{money(row.rollover)}</td>{/if}
            <td class:negative={(row.income ? -row.remaining : row.remaining) < 0}><strong>{money(row.income ? -row.remaining : row.remaining)}</strong>{#if row.remaining < 0 && !row.income}<small>{$t('budgets.exceeded')}</small>{:else if warning}<small>{$t('budgets.near_limit')}</small>{/if}</td>
          </tr>
        {/each}</tbody>
      </table></div>
      {#if rows.length === 0}<p>{$t('budgets.no_category_allocations')}</p>{/if}
    </section>
    {#if !isOverview}<details class="tracking-advanced"><summary>{$t('budgets.advanced')}</summary><p>{$t('budgets.advanced_hint')}</p>
      <p>{$t('budgets.form_alert_threshold')}: {budget.alertThreshold}% · {$t('budgets.form_rollover')}: {budget.rolloverEnabled ? $t('common.yes') : $t('common.no')}</p>
      {#each budget.tags ?? [] as row}<div class="tag-allocation"><strong>#{row.tagName ?? row.tagId}</strong><span>{$t('budgets.budgeted')}: {money(row.allocated)}</span><button class="text-button" onclick={() => showActivity(`#${row.tagName ?? row.tagId}`, undefined, row.tagId)}>{$t('budgets.spent')}: {money(row.spent)}</button><span>{$t('budgets.remaining')}: {money(row.remaining)}</span></div>{/each}
      <button onclick={() => onedit(budget!)}>{$t('budgets.edit_title')}</button>
    </details>{/if}
  {:else if !overviewError}<p role="status">{$t('budgets.loading')}</p>{:else}<div class="tracking-empty"><h2>{$t('budgets.no_month_budget')}</h2><p>{$t('budgets.empty_help')}</p><button class="primary" onclick={oncreate}>{$t('budgets.create_first')}</button></div>{/if}
</section>

{#if previous !== null}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div class="tracking-overlay" role="dialog" aria-modal="true" aria-label={$t('budgets.copy_previous')} onkeydown={e => { if (e.key === 'Escape') closeCopy(); }} transition:scrim>
    <section class="tracking-dialog" use:budgetDialogFocus transition:modalPanel><div class="dialog-heading"><h2>{$t('budgets.copy_previous')}</h2><button aria-label={$t('common.close')} onclick={closeCopy}>×</button></div>
      <p>{$t('budgets.copy_help')}</p>
      <div class="copy-periods"><label>{$t('budgets.copy_from')}<input type="month" value={copyMonth} onchange={e => loadCopyMonth(e.currentTarget.value)} /></label><div><span>{$t('budgets.copy_to')}</span><strong>{monthName(month)}</strong></div></div>
      {#if copyLoading}<p role="status">{$t('budgets.loading')}</p>
      {:else if copyError}<p role="alert">{copyError}</p><button onclick={() => loadCopyMonth(copyMonth)}>{$t('budgets.copy_retry')}</button>
      {:else if previous.length}<label>{$t('budgets.select_budget')}<select bind:value={sourceId}>{#each previous as source}<option value={source.id}>{source.name}</option>{/each}</select></label>
        {#if budgets.length}<p class="copy-note">{$t('budgets.copy_existing')}</p>{/if}
        <button class="primary" onclick={() => { const source = previous?.find(row => row.id === Number(sourceId)); if (source) { closeCopy(); oncopy(source); } }}>{$t('budgets.review_copy')}</button>
      {:else}<p class="copy-note">{$t('budgets.no_previous')}</p><button class="primary" onclick={() => { closeCopy(); oncreate(); }}>{$t('budgets.copy_create')}</button>{/if}
        </section>
  </div>
{/if}
{#if activity !== null}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div class="tracking-overlay" role="dialog" aria-modal="true" aria-label={activityTitle} onkeydown={e => { if (e.key === 'Escape') closeActivity(); }} transition:scrim>
    <section class="tracking-dialog activity-dialog" use:budgetDialogFocus transition:modalPanel><div class="dialog-heading"><h2>{activityTitle}</h2><button aria-label={$t('common.close')} onclick={closeActivity}>×</button></div>
      <p>{$t('budgets.activity_help')}</p>
      {#if activityLoading}<p role="status">{$t('budgets.loading')}</p>{:else if activityError}<p role="alert">{activityError}</p>{:else}
        <strong class="activity-total">{$t('budgets.actual')}: {money(activity.reduce((sum, row) => sum + row.amount, 0))}</strong>
        {#each activity as row}<div class="activity-row"><div><strong>{row.name}</strong><small>{date(row.date)} · {row.account}{row.splitId !== null ? ` · ${$t('budgets.split_amount')}` : ''}</small></div><span>{money(row.amount)}</span></div>{/each}
        {#if !activity.length}<p>{$t('budgets.no_activity')}</p>{/if}
      {/if}
    </section>
  </div>
{/if}

<style>
  .copy-periods { display:grid; grid-template-columns:1fr 1fr; gap:1rem; margin:1rem 0; }
  .copy-periods label, .copy-periods > div { display:grid; align-content:start; gap:.4rem; min-width:0; }
  .copy-periods input { min-width:0; width:100%; }
  .copy-note { padding:.75rem; margin:1rem 0; background:var(--bg-elevated); border-left:3px solid var(--accent-blue); }
  .budget-tracker { color:var(--text-primary); }
  button { cursor:pointer; border:1px solid var(--border-default); border-radius:var(--radius-sm); background:var(--bg-elevated); color:var(--text-primary); padding:.35rem .75rem; font-family:inherit; font-size:.8rem; font-weight:500; line-height:1.4; min-height:32px; }
  button:disabled { opacity:.5; cursor:wait; } button:hover:not(:disabled) { border-color:var(--accent-blue); }
  button:focus-visible, input:focus-visible, select:focus-visible { outline:2px solid var(--accent-blue); outline-offset:3px; }
  .primary { background:var(--accent-blue); color:var(--text-on-accent, white); }
  .tracking-toolbar { display:flex; align-items:end; flex-wrap:wrap; gap:1rem; padding:1rem; border:1px solid var(--border-default); border-radius:var(--radius-md); background:var(--bg-surface); }
  .month-nav { display:flex; align-items:end; gap:.5rem; } .month-nav>button { width:34px; height:34px; padding:0; flex-shrink:0; }
  .tracking-toolbar input,.tracking-toolbar select { height:34px; padding:.35rem .65rem; }
  .tracking-toolbar label { margin:0; }
  label { display:grid; gap:.3rem; font-size:.75rem; color:var(--text-secondary); } input,select { min-width:0; font:inherit; }
  .budget-picker { min-width:180px; flex:1; } .copy-button { margin-left:auto; }
  .tracking-heading { display:flex; justify-content:space-between; flex-wrap:wrap; align-items:center; gap:1rem; margin:1.5rem 0 .5rem; }
  h2 { font-size:1.2rem; margin:0; } h3 { font-size:.85rem; margin:0 0 1rem; } p { color:var(--text-secondary); font-size:.85rem; line-height:1.5; }
  .tracking-heading p { margin:.3rem 0 0; } .tracking-help { max-width:85ch; margin:.5rem 0 1.25rem; }
  .actions { display:flex; gap:.5rem; } .danger,.negative,.error-message { color:var(--accent-red); } .success-message { color:var(--accent-green); }
  .tracking-summary { display:grid; grid-template-columns:1fr 1fr .85fr; gap:1rem; margin-bottom:1.25rem; }
  .tracking-summary>section,.tracking-table,.tracking-advanced { border:1px solid var(--border-default); border-radius:var(--radius-md); background:var(--bg-surface); padding:1.15rem; min-width:0; }
  .plan-card { border-top:3px solid var(--accent-blue)!important; } .actual-card { border-top:3px solid var(--accent-green)!important; }
  dl { margin:0; } dl>div { display:flex; justify-content:space-between; gap:1rem; margin:.7rem 0; } dt { font-size:.8rem; color:var(--text-secondary); } dd { margin:0; font-weight:600; font-variant-numeric:tabular-nums; }
  .summary-total { border-top:1px solid var(--border-default); padding-top:.8rem; } .summary-total dd { font-size:1.15rem; }
  .remaining-card>strong { display:block; font-size:1.8rem; font-variant-numeric:tabular-nums; } .remaining-card p { font-size:.75rem; }
  .text-button { background:none; border:0; color:var(--accent-blue); padding:.2rem 0; text-align:inherit; min-height:28px; } .text-button:hover { text-decoration:underline; }
  .tracking-table>p { margin-top:-.4rem; font-size:.75rem; } .table-scroll { overflow-x:auto; }
  table { width:100%; border-collapse:collapse; font-size:.85rem; } th,td { padding:.45rem .65rem; border-bottom:1px solid var(--border-subtle); text-align:right; font-variant-numeric:tabular-nums; }
  th:first-child { text-align:left; min-width:130px; width:34%; } thead th { color:var(--text-secondary); font-size:.75rem; font-weight:500; }
  td small { display:block; font-size:.65rem; margin-top:.25rem; } .amount-button { background:transparent; border-color:transparent; padding:.3rem; font-variant-numeric:tabular-nums; white-space:nowrap; } .amount-button span { color:var(--text-muted); }
  .usage-track { height:2px; max-width:220px; background:var(--border-default); margin-top:.5rem; } .usage-track>span { display:block; height:100%; background:var(--accent-green); } .usage-track>span.warning { background:var(--accent-orange); } .usage-track>span.over { background:var(--accent-red); }
  .inline-editor { display:flex; gap:.2rem; justify-content:end; } .inline-editor input { width:110px; } .inline-editor button { padding:.3rem; }
  .tracking-advanced { margin-top:1rem; } summary { cursor:pointer; font-size:.85rem; font-weight:600; } .tag-allocation { display:flex; gap:1rem; flex-wrap:wrap; align-items:center; padding:.7rem 0; font-size:.8rem; }
  .group-row th { text-align:left; color:var(--text-secondary); font-size:.75rem; background:var(--bg-elevated); }
  .allocation-links { display:flex; gap:.5rem; flex-wrap:wrap; } .allocation-links button { font-size:.7rem; min-height:24px; }
  .tracking-empty { padding:3rem 1rem; text-align:center; }
  .tracking-overlay { position:fixed; inset:0; z-index:1100; background:#0009; display:grid; place-items:center; padding:1rem; }
  .tracking-dialog { width:100%; max-width:480px; max-height:85dvh; overflow:auto; background:var(--bg-surface); border:1px solid var(--border-default); border-radius:var(--radius-lg); padding:1.5rem; }
  .tracking-dialog>label { margin:1rem 0; } .dialog-heading { display:flex; justify-content:space-between; gap:1rem; align-items:center; } .dialog-heading h2 { font-size:1.1rem; }
  .activity-dialog { max-width:650px; } .activity-total { display:block; margin:1rem 0; } .activity-row { display:flex; justify-content:space-between; gap:1rem; padding:.8rem 0; border-top:1px solid var(--border-subtle); font-size:.85rem; } .activity-row small { display:block; margin-top:.3rem; color:var(--text-secondary); }
  :global([data-ui='cyberpunk']) .tracking-summary>section,:global([data-ui='cyberpunk']) .tracking-table,:global([data-ui='cyberpunk']) .tracking-advanced,:global([data-ui='cyberpunk']) .tracking-toolbar { border-radius:0; border-color:#74691e; }
  :global([data-ui='cyberpunk']) .tracking-summary>section,:global([data-ui='cyberpunk']) .tracking-table { position:relative; padding:36px 16px 16px; border-top-width:1px!important; border-radius:0 0 10px 0; }
  :global([data-ui='cyberpunk']) .tracking-toolbar label { margin:0; }
  :global([data-ui='cyberpunk']) h3 { position:absolute; top:-1px; left:-1px; margin:0; max-width:100%; display:inline-flex; color:#100b10; background:#fcee0a; padding:3px 23px 4px 9px; font:600 12px/1.15 'HL Rajdhani',sans-serif; clip-path:polygon(0 0,100% 0,calc(100% - 12px) 100%,0 100%); text-transform:uppercase; letter-spacing:1.3px; }
  :global([data-ui='cyberpunk']) .primary { background:#fcee0a; color:#100b10; }
  @media(max-width:900px) { .tracking-summary { grid-template-columns:1fr 1fr; } .remaining-card { grid-column:1/-1; } }
  @media(max-width:540px) { .tracking-summary { grid-template-columns:1fr; } .tracking-toolbar { padding:.75rem; gap:.75rem; } .month-nav { width:100%; } .month-label { flex:1; } .budget-picker { width:100%; } .copy-button { margin-left:0; } .tracking-table { padding:.75rem; } th,td { padding:.65rem .4rem; } .tracking-heading { margin-top:1rem; } .tracking-dialog { padding:1rem; } }
</style>
