<script lang="ts">
  import { display } from '#lib/stores/displayCurrency.ts';
  import DisplayCurrency from '#lib/components/DisplayCurrency.svelte';
  import { listAccounts, listInactiveAccounts, type AccountData } from '#lib/api/accounts.ts';
  import type { TrackingMode } from '#lib/api/goals.ts';
  let trackingMode = $state<TrackingMode>('manual');
  let linkedAccountIds = $state<number[]>([]);
  let availableAccounts = $state<AccountData[]>([]);
  let accountsError = $state('');
  async function loadGoalAccounts() {
    accountsError = '';
    try { availableAccounts = (await Promise.all([listAccounts(), listInactiveAccounts()])).flat().filter(a => a.type !== 'Crédito'); }
    catch (e) { accountsError = e instanceof Error ? e.message : $t('common.error'); }
  }

  import { formatNumber } from '#lib/utils/format.ts';
  import { formatPercentage } from '#lib/utils/format.ts';
  import { exposeViewActions } from '#lib/themes/view-actions.ts';
  import { onMount } from 'svelte';
  import {
    listGoals,
    createGoal,
    updateGoal,
    fundGoal,
    withdrawGoal,
    getGoalForecast,
    type GoalData,
    type GoalType,
    type CreateGoalPayload,
    type GoalForecast,
  } from '#lib/api/goals.ts';
  import { ApiError } from '#lib/api/client.ts';
  import { formatCurrency, formatDateShort } from '#lib/utils/format.ts';
  import DatePicker from '#lib/components/DatePicker.svelte';
  import { t } from '#lib/i18n/index.ts';
  import { enumLabel } from '#lib/i18n/labels.ts';
  import { modalPanel, scrim } from '#lib/motion/index.ts';

  // ─── State ───
  let goals: GoalData[] = $state([]);
  let loading = $state(true);
  let error = $state<string | null>(null);

  // P4.8: goal completion forecasts, keyed by goal id.
  let forecasts = $state<Record<number, GoalForecast>>({});

  // Form state (create/edit)
  let showForm = $state(false);
  let editingGoal: GoalData | null = $state(null);
  let formError = $state('');
  let formSubmitting = $state(false);

  // Form fields
  let formName = $state('');
  let formTargetAmount = $state('');
  let formType: GoalType = $state('Lista de Deseos');
  let formDeadline = $state('');

  // Validation
  let validationErrors: Record<string, string> = $state({});

  // Fund modal
  let fundTarget: GoalData | null = $state(null);
  let fundAmount = $state('');
  let fundError = $state('');
  let fundSubmitting = $state(false);

  // Withdraw modal
  let withdrawTarget: GoalData | null = $state(null);
  let withdrawAmount = $state('');
  let withdrawError = $state('');
  let withdrawSubmitting = $state(false);

  // ─── Constants ───
  const goalTypes: GoalType[] = ['Lista de Deseos', 'Deuda'];

  // ─── Helpers ───
  function getTypeBadgeClass(type: string): string {
    return type === 'Deuda' ? 'badge-deuda' : 'badge-deseos';
  }

  function getProgressBarClass(progress: number, status: string): string {
    if (status === 'Completada') return 'progress-completed';
    if (progress >= 75) return 'progress-high';
    if (progress >= 50) return 'progress-mid';
    return 'progress-low';
  }

  // ─── Data Loading ───
  async function loadGoals() {
    loading = true;
    error = null;
    try {
      goals = await listGoals();
      // P4.8: fetch a completion forecast for each active goal (best-effort).
      const active = goals.filter((g) => g.status !== 'Completada' && (!g.trackingMode || g.trackingMode === 'manual'));
      const results = await Promise.all(
        active.map((g) => getGoalForecast(g.id).then((f) => [g.id, f] as const).catch(() => null)),
      );
      const map: Record<number, GoalForecast> = {};
      for (const r of results) if (r) map[r[0]] = r[1];
      forecasts = map;
    } catch (e: unknown) {
      error = e instanceof ApiError ? e.message : $t('goals.error_loading');
    } finally {
      loading = false;
    }
  }

  // ─── Create/Edit Form ───
  function openCreateForm() {
    editingGoal = null;
    trackingMode = 'manual'; linkedAccountIds = []; void loadGoalAccounts();
    formName = '';
    formTargetAmount = '';
    formType = 'Lista de Deseos';
    formDeadline = '';
    formError = '';
    validationErrors = {};
    showForm = true;
  }

  function openEditForm(goal: GoalData) {
    editingGoal = goal;
    trackingMode = goal.trackingMode ?? 'manual'; linkedAccountIds = goal.linkedAccountIds ?? []; void loadGoalAccounts();
    formName = goal.name;
    formTargetAmount = String(goal.targetAmount);
    formType = goal.type;
    formDeadline = goal.deadline ? goal.deadline.split('T')[0] : '';
    formError = '';
    validationErrors = {};
    showForm = true;
  }

  function closeForm() {
    showForm = false;
    editingGoal = null;
    formError = '';
    validationErrors = {};
  }

  function validateForm(): boolean {
    const errors: Record<string, string> = {};

    if (!String(formName ?? '').trim()) {
      errors.name = $t('goals.name_required');
    } else if (String(formName ?? '').trim().length > 100) {
      errors.name = $t('goals.name_max');
    }

    if (!String(formTargetAmount ?? '').trim()) {
      errors.targetAmount = $t('goals.target_required');
    } else {
      const val = Number(formTargetAmount);
      if (isNaN(val) || val < 0.01) {
        errors.targetAmount = $t('goals.target_min');
      } else if (val > 999999999.99) {
        errors.targetAmount = $t('goals.target_max');
      }
    }

    if (trackingMode === 'accounts' && !linkedAccountIds.length) errors.accounts = $t('goals.select_accounts');
    validationErrors = errors;
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit() {
    if (!validateForm()) return;

    formSubmitting = true;
    formError = '';

    const payload: CreateGoalPayload = {
      name: String(formName ?? '').trim(),
      targetAmount: Number(formTargetAmount),
      type: formType,
      trackingMode, linkedAccountIds,
    };

    if (trackingMode !== 'monthly_expenses' && String(formDeadline ?? '').trim()) {
      payload.deadline = new Date(formDeadline).toISOString();
    }

    try {
      if (editingGoal) {
        await updateGoal(editingGoal.id, { ...payload, deadline: payload.deadline ?? null });
      } else {
        await createGoal(payload);
      }
      closeForm();
      await loadGoals();
    } catch (e: unknown) {
      formError = e instanceof ApiError ? e.message : $t('goals.error_saving');
    } finally {
      formSubmitting = false;
    }
  }

  // ─── Fund Modal ───
  function openFundModal(goal: GoalData) {
    fundTarget = goal;
    fundAmount = '';
    fundError = '';
  }

  function closeFundModal() {
    fundTarget = null;
    fundAmount = '';
    fundError = '';
  }

  async function handleFund() {
    if (!fundTarget) return;

    const val = Number(fundAmount);
    if (isNaN(val) || val <= 0) {
      fundError = $t('goals.fund_invalid');
      return;
    }

    fundSubmitting = true;
    fundError = '';

    try {
      await fundGoal(fundTarget.id, { amount: val });
      closeFundModal();
      await loadGoals();
    } catch (e: unknown) {
      fundError = e instanceof ApiError ? e.message : $t('goals.fund_error');
    } finally {
      fundSubmitting = false;
    }
  }

  // ─── Withdraw Modal ───
  function openWithdrawModal(goal: GoalData) {
    withdrawTarget = goal;
    withdrawAmount = '';
    withdrawError = '';
  }

  function closeWithdrawModal() {
    withdrawTarget = null;
    withdrawAmount = '';
    withdrawError = '';
  }

  async function handleWithdraw() {
    if (!withdrawTarget) return;

    const val = Number(withdrawAmount);
    if (isNaN(val) || val <= 0) {
      withdrawError = $t('goals.withdraw_invalid');
      return;
    }

    withdrawSubmitting = true;
    withdrawError = '';

    try {
      await withdrawGoal(withdrawTarget.id, { amount: val });
      closeWithdrawModal();
      await loadGoals();
    } catch (e: unknown) {
      withdrawError = e instanceof ApiError ? e.message : $t('goals.withdraw_error');
    } finally {
      withdrawSubmitting = false;
    }
  }

  onMount(() => {
    loadGoals();
  });

  exposeViewActions({'view.refresh':()=>loadGoals(),'goals.create':()=>openCreateForm(), 'goals.edit':async r=>{let row=goals.find(x=>x.id===r?.id);if(!row){await loadGoals();row=goals.find(x=>x.id===r?.id);}if(!row)throw new Error('Unable to load this record. Refresh and try again.');openEditForm(row);}, 'fund.edit':async r=>{let row=goals.find(x=>x.id===r?.id);if(!row){await loadGoals();row=goals.find(x=>x.id===r?.id);}if(!row)throw new Error('Unable to load this record. Refresh and try again.');openFundModal(row);}, 'withdraw.edit':async r=>{let row=goals.find(x=>x.id===r?.id);if(!row){await loadGoals();row=goals.find(x=>x.id===r?.id);}if(!row)throw new Error('Unable to load this record. Refresh and try again.');openWithdrawModal(row);}});
</script>

<svelte:head>
  <title>{$t('goals.title')} - HomeLedger</title>
</svelte:head>

<div class="page">
  <header class="page-header">
    <div>
      <h1>{$t('goals.title')}</h1>
      <p class="page-subtitle">{$t('goals.subtitle')}</p>
    </div>
    <button class="btn btn-primary" onclick={openCreateForm}>{$t('goals.new')}</button>
  </header>
  <DisplayCurrency />

  {#if loading}
    <div class="state-msg"><p>{$t('goals.loading')}</p></div>
  {:else if error}
    <div class="state-msg error">
      <p>{error}</p>
      <button class="btn btn-secondary" onclick={loadGoals}>{$t('common.retry')}</button>
    </div>
  {:else if goals.length === 0}
    <div class="state-msg">
      <p>{$t('goals.no_goals')}</p>
      <button class="btn btn-primary" onclick={openCreateForm}>{$t('goals.create_first')}</button>
    </div>
  {:else}
    <div class="goals-list" role="list" aria-label={$t('a11y.goals_list')}>
      {#each goals as goal (goal.id)}
        {@const isCompleted = goal.status === 'Completada'}
        <div class="goal-row" class:completed={isCompleted} role="listitem">
          <div class="goal-main">
            <span class="goal-name">{goal.name}</span>
             {#if goal.trackingMode !== 'monthly_expenses'}<span class="type-tag {getTypeBadgeClass(goal.type)}">{enumLabel($t, goal.type)}</span>{/if}
            {#if isCompleted}
              <span class="completed-tag">{$t('goals.completed_tag')}</span>
            {/if}
          </div>
          <div class="goal-progress-row">
            <div class="progress-bar" role="progressbar" aria-valuenow={goal.progress} aria-valuemin={0} aria-valuemax={100} aria-label={$t('a11y.goal_progress', { pct: formatNumber(goal.progress) })}>
              <div class="progress-fill {getProgressBarClass(goal.progress, goal.status)}" style="width:{Math.min(goal.progress, 100)}%"></div>
            </div>
            <span class="progress-pct {getProgressBarClass(goal.progress, goal.status)}">{formatPercentage(goal.progress)}</span>
          </div>
          <div class="tracking-summary">
            {$t('goals.mode_' + (goal.trackingMode ?? 'manual'))}
            {#if goal.trackingMode === 'monthly_expenses'} · {$t('goals.' + goal.trackingState)} · {goal.period}{/if}
          </div>
          <div class="goal-amounts">
            {#if goal.trackingMode === 'monthly_expenses'}<span>{$t('goals.spent_month')}: </span>{/if}<span class="amount-saved">{$display.money(goal.savedAmount)}</span>
            <span class="amount-sep">/</span>
            <span class="amount-target">{$display.money(goal.targetAmount)}</span>
            {#if goal.deadline}
              <span class="goal-deadline">· {formatDateShort(goal.deadline)}</span>
            {/if}
          </div>
          {#if !isCompleted && forecasts[goal.id]}
            {@const f = forecasts[goal.id]}
            <div class="goal-forecast">
              {#if f.estimatedDate}
                <span class="fc-eta">🎯 {$t('goals.forecast_eta', { date: formatDateShort(f.estimatedDate) })}</span>
                {#if f.onTrackForDeadline === true}
                  <span class="fc-badge fc-ok">{$t('goals.forecast_on_track')}</span>
                {:else if f.onTrackForDeadline === false}
                  <span class="fc-badge fc-late">{$t('goals.forecast_behind')}</span>
                {/if}
                {#if f.estimated}<span class="fc-hint">{$t('goals.forecast_estimated', { amount: $display.money(f.monthlyContribution) })}</span>{/if}
              {:else}
                <span class="fc-hint">{$t('goals.forecast_no_rate')}</span>
              {/if}
            </div>
          {/if}
          <div class="goal-actions">
            {#if (!goal.trackingMode || goal.trackingMode === 'manual') && !isCompleted}
              <button class="btn btn-sm btn-success" onclick={() => openFundModal(goal)}>{$t('goals.fund_btn')}</button>
              <button class="btn btn-sm btn-warning" onclick={() => openWithdrawModal(goal)} disabled={goal.savedAmount <= 0}>{$t('goals.withdraw_btn')}</button>
            {:else if !goal.trackingMode || goal.trackingMode === 'manual'}
              <button class="btn btn-sm btn-warning" onclick={() => openWithdrawModal(goal)} disabled={goal.savedAmount <= 0}>{$t('goals.withdraw_btn')}</button>
            {/if}
            <button class="btn btn-sm btn-secondary" onclick={() => openEditForm(goal)}>{$t('common.edit')}</button>
          </div>
        </div>
      {/each}
    </div>
  {/if}
</div>

<!-- ─── Create / Edit Modal ─── -->
{#if showForm}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div class="overlay" role="dialog" aria-modal="true" aria-label={editingGoal ? $t('goals.edit_title') : $t('goals.new_title')}  onkeydown={(e) => { if (e.key === 'Escape') closeForm(); }} transition:scrim>
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div class="modal" onclick={(e) => e.stopPropagation()} role="document" transition:modalPanel>
      <header class="modal-header">
        <h2>{editingGoal ? $t('goals.edit_title') : $t('goals.new_title')}{#if $display.active} · {$display.base}{/if}</h2>
        <button class="close-btn" onclick={closeForm} aria-label={$t('common.close')}>&times;</button>
      </header>

      {#if formError}
        <div class="form-alert" role="alert">{formError}</div>
      {/if}

      <form onsubmit={(e) => { e.preventDefault(); handleSubmit(); }} novalidate>
        <div class="field">
          <label for="f-name">{$t('goals.form_name')} <span class="req">*</span></label>
          <input id="f-name" type="text" bind:value={formName} maxlength={100} placeholder={$t('goals.form_name_placeholder')} class:invalid={validationErrors.name} aria-invalid={!!validationErrors.name} />
          {#if validationErrors.name}<span class="field-err">{validationErrors.name}</span>{/if}
        </div>

        <div class="field">
          <label for="goal-tracking">{$t('goals.tracking')}</label>
          <select id="goal-tracking" bind:value={trackingMode}>
            {#each ['manual', 'accounts', 'monthly_expenses'] as mode}<option value={mode}>{$t('goals.mode_' + mode)}</option>{/each}
          </select>
          <p class="field-hint">{$t('goals.help_' + trackingMode)}</p>
        </div>
        {#if trackingMode === 'accounts'}
          <fieldset class="goal-accounts"><legend>{$t('goals.select_accounts')}</legend>
            {#if accountsError}<p role="alert">{accountsError}</p>{/if}
            {#each availableAccounts as account}<label><input type="checkbox" bind:group={linkedAccountIds} value={account.id}/><span>{account.name} · {account.currency}{account.status === 'Inactivo' ? ' · ' + $t('accounts.inactive_accounts') : ''}</span></label>{/each}
            {#if validationErrors.accounts}<p role="alert">{validationErrors.accounts}</p>{/if}
          </fieldset>
        {/if}
        <div class="field">
          <label for="f-target">{$t(trackingMode === 'monthly_expenses' ? 'goals.monthly_limit' : 'goals.form_target')} <span class="req">*</span></label>
          <input id="f-target" type="number" step="0.01" min="0.01" bind:value={formTargetAmount} placeholder="0.00" class:invalid={validationErrors.targetAmount} aria-invalid={!!validationErrors.targetAmount} />
          {#if validationErrors.targetAmount}<span class="field-err">{validationErrors.targetAmount}</span>{/if}
        </div>

        {#if trackingMode !== 'monthly_expenses'}
        <div class="field">
          <label for="f-type">{$t('goals.form_type')} <span class="req">*</span></label>
          <select id="f-type" bind:value={formType}>
            {#each goalTypes as gt}
              <option value={gt}>{enumLabel($t, gt)}</option>
            {/each}
          </select>
        </div>

        <div class="field">
          <label for="f-deadline">{$t('goals.form_deadline')} <span class="opt">{$t('goals.form_deadline_optional')}</span></label>
          <DatePicker bind:value={formDeadline} />
        </div>
        {/if}

        <div class="form-buttons">
          <button type="button" class="btn btn-secondary" onclick={closeForm} disabled={formSubmitting}>{$t('common.cancel')}</button>
          <button type="submit" class="btn btn-primary" disabled={formSubmitting}>
            {formSubmitting ? $t('common.saving') : editingGoal ? $t('goals.save_changes') : $t('goals.create_btn')}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}

<!-- ─── Fund Modal ─── -->
{#if fundTarget}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div class="overlay" role="dialog" aria-modal="true" aria-label={$t('a11y.goal_deposit')}  onkeydown={(e) => { if (e.key === 'Escape') closeFundModal(); }} transition:scrim>
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div class="modal modal-sm" onclick={(e) => e.stopPropagation()} role="document" transition:modalPanel>
      <header class="modal-header">
        <h2>{$t('goals.fund_title')}{#if $display.active} · {$display.base}{/if}</h2>
        <button class="close-btn" onclick={closeFundModal} aria-label={$t('common.close')}>&times;</button>
      </header>

      <p class="modal-subtitle">{fundTarget.name}</p>
      <p class="modal-info">{$t('goals.fund_remaining')}: {formatCurrency(fundTarget.targetAmount - fundTarget.savedAmount)}</p>

      {#if fundError}
        <div class="form-alert" role="alert">{fundError}</div>
      {/if}

      <form onsubmit={(e) => { e.preventDefault(); handleFund(); }} novalidate>
        <div class="field">
          <label for="f-fund-amount">{$t('goals.fund_amount')}</label>
          <input id="f-fund-amount" type="number" step="0.01" min="0.01" bind:value={fundAmount} placeholder="0.00" />
          <span class="field-hint">{$t('goals.fund_max')}: {formatCurrency(fundTarget.targetAmount - fundTarget.savedAmount)}</span>
        </div>

        <div class="form-buttons">
          <button type="button" class="btn btn-secondary" onclick={closeFundModal} disabled={fundSubmitting}>{$t('common.cancel')}</button>
          <button type="submit" class="btn btn-success" disabled={fundSubmitting}>
            {fundSubmitting ? $t('goals.funding') : $t('goals.fund_btn')}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}

<!-- ─── Withdraw Modal ─── -->
{#if withdrawTarget}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div class="overlay" role="dialog" aria-modal="true" aria-label={$t('a11y.goal_withdraw')}  onkeydown={(e) => { if (e.key === 'Escape') closeWithdrawModal(); }} transition:scrim>
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div class="modal modal-sm" onclick={(e) => e.stopPropagation()} role="document" transition:modalPanel>
      <header class="modal-header">
        <h2>{$t('goals.withdraw_title')}{#if $display.active} · {$display.base}{/if}</h2>
        <button class="close-btn" onclick={closeWithdrawModal} aria-label={$t('common.close')}>&times;</button>
      </header>

      <p class="modal-subtitle">{withdrawTarget.name}</p>
      <p class="modal-info">{$t('goals.withdraw_available')}: {formatCurrency(withdrawTarget.savedAmount)}</p>

      {#if withdrawError}
        <div class="form-alert" role="alert">{withdrawError}</div>
      {/if}

      <form onsubmit={(e) => { e.preventDefault(); handleWithdraw(); }} novalidate>
        <div class="field">
          <label for="f-withdraw-amount">{$t('goals.withdraw_amount')}</label>
          <input id="f-withdraw-amount" type="number" step="0.01" min="0.01" bind:value={withdrawAmount} placeholder="0.00" />
          <span class="field-hint">{$t('goals.withdraw_max')}: {formatCurrency(withdrawTarget.savedAmount)}</span>
        </div>

        <div class="form-buttons">
          <button type="button" class="btn btn-secondary" onclick={closeWithdrawModal} disabled={withdrawSubmitting}>{$t('common.cancel')}</button>
          <button type="submit" class="btn btn-danger" disabled={withdrawSubmitting}>
            {withdrawSubmitting ? $t('goals.withdrawing') : $t('goals.withdraw_btn')}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}

<style>
  .tracking-summary { grid-column:1 / -1; font-size:.78rem; color:var(--text-secondary); padding:.2rem 0; }
  .goal-accounts { padding:.8rem; border:1px solid var(--border-subtle); margin:1rem 0; max-height:220px; overflow:auto; }
  .goal-accounts label { display:flex; align-items:center; gap:.6rem; padding:.5rem; }
  .goal-accounts input { width:auto; }

  .page { width: 100%; margin: 0; }

  .page-header {
    display: flex; align-items: flex-start; justify-content: space-between;
    margin-bottom: 1.25rem; gap: var(--spacing-sm);
  }
  .page-header h1 { font-size: 1.25rem; font-weight: 700; color: var(--text-primary); }
  .page-subtitle { font-size: 0.8rem; color: var(--text-muted); margin-top: 0.15rem; }

  /* Goals List (compact rows) */
  .goals-list { display: flex; flex-direction: column; gap: 2px; }

  .goal-row {
    display: grid; grid-template-columns: 1fr auto;
    gap: 0.3rem 1rem; padding: 0.5rem 0.7rem;
    background: var(--bg-surface); border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md); align-items: center;
  }
  .goal-row.completed { border-color: var(--accent-green); border-left: 3px solid var(--accent-green); }
  .goal-row:hover { background: var(--bg-hover); }

  .goal-main { display: flex; align-items: center; gap: 0.4rem; grid-column: 1 / -1; }
  .goal-name { font-size: 0.88rem; font-weight: 500; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .type-tag { font-size: 0.65rem; font-weight: 600; padding: 0.1rem 0.35rem; border-radius: var(--radius-sm); }
  .type-tag.badge-deseos { background: var(--tag-blue-bg); color: var(--accent-blue); }
  .type-tag.badge-deuda { background: var(--tag-orange-bg); color: var(--accent-orange); }
  .completed-tag { font-size: 0.65rem; font-weight: 600; color: var(--accent-green); background: var(--tag-green-bg); padding: 0.1rem 0.35rem; border-radius: var(--radius-sm); }

  .goal-progress-row { display: flex; align-items: center; gap: 0.5rem; grid-column: 1; }
  .progress-bar { flex: 1; height: 5px; background: var(--border-default); border-radius: 3px; overflow: hidden; }
  .progress-fill { height: 100%; border-radius: 3px; transition: width 0.3s ease; }
  .progress-fill.progress-low { background: var(--accent-blue); }
  .progress-fill.progress-mid { background: var(--accent-orange); }
  .progress-fill.progress-high { background: var(--accent-orange); }
  .progress-fill.progress-completed { background: var(--accent-green); }
  .progress-pct { font-size: 0.72rem; font-weight: 700; min-width: 3rem; text-align: right; }
  .progress-pct.progress-low { color: var(--accent-blue); }
  .progress-pct.progress-mid { color: var(--accent-orange); }
  .progress-pct.progress-high { color: var(--accent-orange); }
  .progress-pct.progress-completed { color: var(--accent-green); }

  .goal-amounts { font-size: 0.78rem; color: var(--text-secondary); grid-column: 1; display: flex; gap: 0.2rem; align-items: baseline; }
  .amount-saved { font-weight: 600; color: var(--text-primary); }
  .amount-sep { color: var(--text-muted); }
  .amount-target { color: var(--text-secondary); }
  .goal-deadline { color: var(--text-muted); font-size: 0.72rem; }

  /* Goal forecast (P4.8) */
  .goal-forecast { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; grid-column: 1; font-size: 0.7rem; color: var(--text-secondary); margin-top: 0.2rem; }
  .fc-eta { font-weight: 600; color: var(--text-primary); }
  .fc-badge { padding: 0.05rem 0.4rem; border-radius: 999px; font-size: 0.6rem; font-weight: 600; }
  .fc-ok { background: rgba(34, 197, 94, 0.12); color: var(--accent-green); }
  .fc-late { background: rgba(245, 158, 11, 0.12); color: var(--accent-orange); }
  .fc-hint { color: var(--text-muted); }

  .goal-actions { display: flex; gap: 0.3rem; grid-column: 2; grid-row: 2 / 4; align-self: center; }

  /* Buttons */
  .btn {
    display: inline-flex; align-items: center; justify-content: center;
    padding: 0.35rem 0.75rem; border: none; border-radius: var(--radius-sm);
    font-size: 0.8rem; font-weight: 500; cursor: pointer;
  }
  .btn:disabled { opacity: 0.4; cursor: not-allowed; }
  .btn-primary { background: var(--accent-blue); color: #fff; }
  .btn-primary:hover:not(:disabled) { background: var(--color-primary-hover); }
  .btn-secondary { background: var(--bg-elevated); color: var(--text-secondary); border: 1px solid var(--border-default); }
  .btn-secondary:hover:not(:disabled) { background: var(--bg-hover); }
  .btn-success { background: var(--tag-green-bg); color: var(--accent-green); }
  .btn-success:hover:not(:disabled) { background: rgba(77, 170, 87, 0.25); }
  .btn-warning { background: var(--tag-orange-bg); color: var(--accent-orange); }
  .btn-warning:hover:not(:disabled) { background: rgba(212, 128, 61, 0.25); }
  .btn-danger { background: var(--tag-red-bg); color: var(--accent-red); }
  .btn-danger:hover:not(:disabled) { background: rgba(212, 76, 71, 0.25); }
  .btn-sm { padding: 0.25rem 0.5rem; font-size: 0.72rem; }

  /* States */
  .state-msg { text-align: center; padding: var(--spacing-xl); color: var(--text-secondary); font-size: 0.85rem; }
  .state-msg.error { color: var(--accent-red); }
  .state-msg button { margin-top: var(--spacing-sm); }

  /* Modal */
  .overlay {
    position: fixed; inset: 0; background: rgba(0, 0, 0, 0.6);
    display: flex; align-items: center; justify-content: center;
    padding: var(--spacing-md); z-index: 1000;
  }
  .modal {
    background: var(--bg-surface); border: 1px solid var(--border-default);
    border-radius: var(--radius-lg); padding: var(--spacing-lg);
    width: 100%; max-width: 440px; max-height: 90vh; overflow-y: auto;
  }
  .modal-sm { max-width: 360px; }
  .modal-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: var(--spacing-md); }
  .modal-header h2 { font-size: 1rem; font-weight: 600; color: var(--text-primary); }
  .modal-subtitle { font-weight: 600; color: var(--text-primary); margin: 0 0 0.15rem; font-size: 0.88rem; }
  .modal-info { font-size: 0.78rem; color: var(--text-secondary); margin: 0 0 var(--spacing-md); }
  .close-btn { background: none; border: none; font-size: 1.3rem; color: var(--text-muted); cursor: pointer; padding: 0.2rem; }
  .close-btn:hover { color: var(--text-primary); }

  /* Form */
  .form-alert { background: var(--tag-red-bg); color: var(--accent-red); padding: 0.4rem 0.6rem; border-radius: var(--radius-sm); font-size: 0.78rem; margin-bottom: var(--spacing-md); }
  .field { margin-bottom: var(--spacing-md); }
  .field label { display: block; margin-bottom: 0.2rem; font-size: 0.75rem; font-weight: 500; color: var(--text-secondary); }
  .req { color: var(--accent-red); }
  .opt { font-weight: 400; color: var(--text-muted); font-size: 0.7rem; }
  .field input, .field select { width: 100%; }
  .field input.invalid { border-color: var(--accent-red); }
  .field-err { display: block; margin-top: 0.15rem; font-size: 0.7rem; color: var(--accent-red); }
  .field-hint { display: block; margin-top: 0.15rem; font-size: 0.68rem; color: var(--text-muted); }
  .form-buttons { display: flex; gap: var(--spacing-sm); justify-content: flex-end; margin-top: var(--spacing-lg); }

  @media (max-width: 600px) {
    .goal-row { grid-template-columns: 1fr; }
    .goal-actions { grid-column: 1; grid-row: auto; justify-content: flex-start; margin-top: 0.2rem; }
  }
</style>
