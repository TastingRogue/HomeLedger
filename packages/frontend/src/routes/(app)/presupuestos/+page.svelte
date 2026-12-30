<script lang="ts">
  import { display } from '#lib/stores/displayCurrency.ts';
  import DisplayCurrency from '#lib/components/DisplayCurrency.svelte';
  import BudgetTracker from '#lib/components/BudgetTracker.svelte';
  import { localDateString } from '#lib/utils/format.ts';
  import { exposeViewActions } from '#lib/themes/view-actions.ts';
  import { onMount } from 'svelte';
  import {
    listBudgets,
    createBudget,
    updateBudget,
    deleteBudget,
    type BudgetWithProgress,
    type BudgetPeriod,
    type CategoryAllocation,
    type TagAllocation,
    type CreateBudgetPayload,
  } from '#lib/api/budgets.ts';
  import { apiGet, ApiError } from '#lib/api/client.ts';
  import DatePicker from '#lib/components/DatePicker.svelte';
  import { t } from '#lib/i18n/index.ts';
  import { enumLabel } from '#lib/i18n/labels.ts';
  import { modalPanel, scrim } from '#lib/motion/index.ts';

  // ─── Types ───
  interface Category {
    id: number;
    name: string;
    type?: string;
  }

  interface Tag { id: number; name: string; }

  // ─── State ───
  let budgets: BudgetWithProgress[] = $state([]);
  let month = $state(localDateString().slice(0, 7));
  let initialCategoryId = $state<number | undefined>();
  let loadVersion = 0;
  let categories: Category[] = $state([]);
  let tags: Tag[] = $state([]);  // P4.3 Phase C: tag catalog for allocations
  let loading = $state(true);
  let error = $state<string | null>(null);

  // Form state
  let showForm = $state(false);
  let editingBudget: BudgetWithProgress | null = $state(null);
  let formError = $state('');
  let formSubmitting = $state(false);

  // Form fields
  let formName = $state('');
  let formExpectedIncome = $state<string | number>('');
  let formPeriod: BudgetPeriod = $state('Mensual');
  let formStartDate = $state('');
  let formAllocations: { categoryId: number | ''; allocated: string }[] = $state([]);
  // ── P4.3 Phase C: tag allocations ──
  let formTagAllocations: { tagId: number | ''; allocated: string }[] = $state([]);
  // ── P4.3 envelope settings ──
  let formRolloverEnabled = $state(false);
  let formAlertThreshold = $state('80');

  // Validation
  let validationErrors: Record<string, string> = $state({});

  // Delete confirmation
  let deleteTarget: BudgetWithProgress | null = $state(null);
  let deleteSubmitting = $state(false);

  // ─── Constants ───
  const periods: BudgetPeriod[] = ['Mensual', 'Semanal'];

  // ─── Helpers ───
  function getCategoryName(categoryId: number): string {
    return categories.find((c) => c.id === categoryId)?.name ?? `Categoría ${categoryId}`;
  }

  // ─── Data Loading ───
  async function loadData() {
    const version = ++loadVersion;
    if (budgets.length === 0) loading = true;
    error = null;
    try {
      const [b, cats, tgs] = await Promise.all([
        listBudgets(month),
        apiGet<Category[]>('/categories'),
        apiGet<Tag[]>('/tags'),
      ]);
      if (version !== loadVersion) return;
      budgets = b;
      categories = cats;
      tags = tgs;
    } catch (e: unknown) {
      if (version === loadVersion) error = e instanceof ApiError ? e.message : $t('budgets.error_loading');
    } finally {
      if (version === loadVersion) loading = false;
    }
  }

  // ─── Create / Edit Form ───
  function openCreateForm() {
    editingBudget = null;
    formName = '';
    formExpectedIncome = '';
    formPeriod = 'Mensual';
    formStartDate = `${month}-01`;
    formAllocations = [{ categoryId: '', allocated: '' }];
    formTagAllocations = [];
    formRolloverEnabled = false;
    formAlertThreshold = '80';
    formError = '';
    validationErrors = {};
    showForm = true;
  }

  function openEditForm(budget: BudgetWithProgress) {
    editingBudget = budget;
    formName = budget.name;
    formExpectedIncome = budget.expectedIncome ?? '';
    formPeriod = budget.period;
    formStartDate = budget.startDate;
    formAllocations = budget.categories.map((c) => ({
      categoryId: c.categoryId,
      allocated: String(c.allocated),
    }));
    if (formAllocations.length === 0) {
      formAllocations = [{ categoryId: '', allocated: '' }];
    }
    formTagAllocations = (budget.tags ?? []).map((t) => ({ tagId: t.tagId, allocated: String(t.allocated) }));
    formRolloverEnabled = budget.rolloverEnabled ?? false;
    formAlertThreshold = String(budget.alertThreshold ?? 80);
    formError = '';
    validationErrors = {};
    showForm = true;
  }

  function getTagName(tagId: number): string {
    return tags.find((t) => t.id === tagId)?.name ?? `#${tagId}`;
  }
  function addTagAllocation() {
    formTagAllocations = [...formTagAllocations, { tagId: '', allocated: '' }];
  }
  function removeTagAllocation(index: number) {
    formTagAllocations = formTagAllocations.filter((_, i) => i !== index);
  }

  function closeForm() {
    showForm = false;
    editingBudget = null;
    formError = '';
    validationErrors = {};
  }

  function addAllocation() {
    formAllocations = [...formAllocations, { categoryId: '', allocated: '' }];
  }

  function removeAllocation(index: number) {
    formAllocations = formAllocations.filter((_, i) => i !== index);
  }

  function validateForm(): boolean {
    const errors: Record<string, string> = {};
    if (formExpectedIncome !== '' && (!Number.isFinite(Number(formExpectedIncome)) || Number(formExpectedIncome) < 0 || Number(formExpectedIncome) > 999999999.99)) errors.expectedIncome = $t('budgets.amount_max');

    if (!String(formName ?? '').trim()) {
      errors.name = $t('budgets.name_required');
    } else if (String(formName ?? '').trim().length > 100) {
      errors.name = $t('budgets.name_max');
    }

    if (!formStartDate) {
      errors.startDate = $t('budgets.start_required');
    }

    if (!formAllocations.some(row => row.categoryId !== '') && !formTagAllocations.some(row => row.tagId !== '')) {
      errors.categories = $t('budgets.min_one_category');
    } else {
      for (let i = 0; i < formAllocations.length; i++) {
        const alloc = formAllocations[i];
        if (alloc.categoryId === '' && !String(alloc.allocated ?? '').trim() && formTagAllocations.some(row => row.tagId !== '')) continue;
        if (!alloc.categoryId) {
          errors[`cat_${i}`] = $t('budgets.select_category');
        }
        if (!String(alloc.allocated ?? '').trim() || Number(alloc.allocated) <= 0) {
          errors[`amt_${i}`] = $t('budgets.amount_positive');
        } else if (Number(alloc.allocated) > 999999999.99) {
          errors[`amt_${i}`] = $t('budgets.amount_max');
        }
      }
    }

    for (let i = 0; i < formTagAllocations.length; i++) {
      const row = formTagAllocations[i];
      if (!row.tagId || !Number.isFinite(Number(row.allocated)) || Number(row.allocated) <= 0) errors.tags = $t('budgets.valid_amount');
    }
    validationErrors = errors;
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit() {
    if (!validateForm()) return;

    formSubmitting = true;
    formError = '';

    const catAllocations: CategoryAllocation[] = formAllocations
      .filter((a) => a.categoryId !== '' && String(a.allocated).trim())
      .map((a) => ({
        categoryId: Number(a.categoryId),
        allocated: Number(Number(a.allocated).toFixed(2)),
      }));

    // P4.3 Phase C: tag allocations (skip incomplete rows).
    const tagAllocations: TagAllocation[] = formTagAllocations
      .filter((a) => a.tagId !== '' && String(a.allocated).trim())
      .map((a) => ({
        tagId: Number(a.tagId),
        allocated: Number(Number(a.allocated).toFixed(2)),
      }));

    const rolloverEnabled = formRolloverEnabled;
    const alertThreshold = Math.min(100, Math.max(0, formAlertThreshold === '' ? 80 : Number(formAlertThreshold)));
    try {
      if (editingBudget) {
        await updateBudget(editingBudget.id, {
          name: String(formName ?? '').trim(),
          period: formPeriod,
          startDate: formStartDate,
          categories: catAllocations,
          tags: tagAllocations,
          rolloverEnabled,
          alertThreshold,
          expectedIncome: formExpectedIncome === '' ? null : Number(Number(formExpectedIncome).toFixed(2)),
        });
      } else {
        const payload: CreateBudgetPayload = {
          name: String(formName ?? '').trim(),
          period: formPeriod,
          startDate: formStartDate,
          categories: catAllocations,
          tags: tagAllocations,
          rolloverEnabled,
          alertThreshold,
          expectedIncome: formExpectedIncome === '' ? null : Number(Number(formExpectedIncome).toFixed(2)),
        };
        await createBudget(payload);
      }
      closeForm();
      await loadData();
    } catch (e: unknown) {
      formError = e instanceof ApiError ? e.message : $t('budgets.error_saving');
    } finally {
      formSubmitting = false;
    }
  }

  // ─── Delete ───
  function openDeleteConfirm(budget: BudgetWithProgress) {
    deleteTarget = budget;
  }

  function closeDeleteConfirm() {
    deleteTarget = null;
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    deleteSubmitting = true;
    try {
      await deleteBudget(deleteTarget.id);
      closeDeleteConfirm();
      await loadData();
    } catch (e: unknown) {
      error = e instanceof ApiError ? e.message : $t('budgets.error_deleting');
      closeDeleteConfirm();
    } finally {
      deleteSubmitting = false;
    }
  }

  onMount(() => {
    const query = new URLSearchParams(window.location.search);
    const requestedMonth = query.get('month') ?? '';
    if (/^(20\d{2}|21\d{2})-(0[1-9]|1[0-2])$/.test(requestedMonth)) month = requestedMonth;
    const requestedCategory = Number(query.get('categoryId'));
    if (Number.isSafeInteger(requestedCategory) && requestedCategory > 0) initialCategoryId = requestedCategory;
    loadData();
  });

  exposeViewActions({'view.refresh':()=>loadData(),'budget-delete.edit':r=>{deleteTarget=budgets.find(x=>x.id===r?.id)??null;},'budgets.create':()=>openCreateForm(), 'budgets.edit':async r=>{let row=budgets.find(x=>x.id===r?.id);if(!row){await loadData();row=budgets.find(x=>x.id===r?.id);}if(!row)throw new Error('Unable to load this record. Refresh and try again.');openEditForm(row);}});
</script>

<svelte:head>
  <title>{$t('budgets.title')} - HomeLedger</title>
</svelte:head>

<div class="page">
  <header class="page-header">
    <div>
      <h1>{$t('budgets.title')}</h1>
      <p class="page-subtitle">{$t('budgets.subtitle')}</p>
    </div>
    <button class="btn btn-primary" onclick={openCreateForm}>{$t('budgets.new')}</button>
  </header>
  <DisplayCurrency />

  {#if loading}
    <div class="state-msg"><p>{$t('budgets.loading')}</p></div>
  {:else if error}
    <div class="state-msg error">
      <p>{error}</p>
      <button class="btn btn-secondary" onclick={loadData}>{$t('common.retry')}</button>
    </div>
  {:else}
    <BudgetTracker {budgets} {categories} {month} {initialCategoryId} oninitialcategoryopen={() => { initialCategoryId = undefined; }}
      onmonth={(value) => { month = value; void loadData(); }}
      oncreate={openCreateForm} onedit={openEditForm} ondelete={openDeleteConfirm} onupdated={loadData}
      oncopy={(source) => { openEditForm(source); editingBudget = null; formStartDate = `${month}-01`; formPeriod = 'Mensual'; }} />

  {/if}
</div>

<!-- ─── Create / Edit Modal ─── -->
{#if showForm}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div class="overlay" role="dialog" aria-modal="true" aria-label={editingBudget ? $t('budgets.edit_title') : $t('budgets.new_title')}  onkeydown={(e) => { if (e.key === 'Escape') closeForm(); }} transition:scrim>
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div class="modal" onclick={(e) => e.stopPropagation()} role="document" transition:modalPanel>
      <header class="modal-header">
        <h2>{editingBudget ? $t('budgets.edit_title') : $t('budgets.new_title')}{#if $display.active} · {$display.base}{/if}</h2>
        <button class="close-btn" onclick={closeForm} aria-label={$t('common.close')}>&times;</button>
      </header>

      {#if formError}
        <div class="form-alert" role="alert">{formError}</div>
      {/if}

      <form onsubmit={(e) => { e.preventDefault(); handleSubmit(); }} novalidate>
        <div class="field">
          <label for="f-name">{$t('budgets.form_name')} <span class="req">*</span></label>
          <input id="f-name" type="text" bind:value={formName} maxlength={100} placeholder={$t('budgets.form_name_placeholder')} class:invalid={!!validationErrors.name} aria-invalid={!!validationErrors.name} />
          {#if validationErrors.name}<span class="field-err">{validationErrors.name}</span>{/if}
        </div>

        <div class="field">
          <label for="f-income">{$t('budgets.expected_income')} {$t('budgets.optional')}</label>
          <input id="f-income" type="number" min="0" max="999999999.99" step="0.01" bind:value={formExpectedIncome} />
          <span class="field-hint">{$t('budgets.expected_income_hint')}</span>
          {#if validationErrors.expectedIncome}<span class="field-err">{validationErrors.expectedIncome}</span>{/if}
        </div>
        <div class="field-row">
          <div class="field">
            <label for="f-period">{$t('budgets.form_period')} <span class="req">*</span></label>
            <select id="f-period" bind:value={formPeriod}>
              {#each periods as p}
                <option value={p}>{enumLabel($t, p)}</option>
              {/each}
            </select>
          </div>

          <div class="field">
            <label for="f-start">{$t('budgets.form_start_date')} <span class="req">*</span></label>
            <DatePicker bind:value={formStartDate} />
            {#if validationErrors.startDate}<span class="field-err">{validationErrors.startDate}</span>{/if}
          </div>
        </div>

        <!-- Category Allocations -->
        <div class="allocations-section">
          <div class="alloc-header">
            <span class="alloc-label">{$t('budgets.form_allocations')} <span class="req">*</span></span>
            <button type="button" class="btn btn-sm btn-secondary" onclick={addAllocation}>{$t('budgets.add_allocation')}</button>
          </div>
          {#if validationErrors.categories}<span class="field-err">{validationErrors.categories}</span>{/if}

          {#each formAllocations as alloc, i}
            <div class="alloc-row">
              <select bind:value={alloc.categoryId} class:invalid={!!validationErrors[`cat_${i}`]} aria-label={$t('a11y.budget_category_n', { n: i + 1 })}>
                <option value="">{$t('budgets.category_placeholder')}</option>
                {#each categories as cat (cat.id)}
                  <option value={cat.id}>{cat.name}</option>
                {/each}
              </select>
              <input type="number" step="0.01" min="0.01" bind:value={alloc.allocated} placeholder={$t('budgets.amount_placeholder')} class:invalid={!!validationErrors[`amt_${i}`]} aria-label={$t('a11y.budget_amount_n', { n: i + 1 })} />
              {#if formAllocations.length > 1}
                <button type="button" class="btn-remove" onclick={() => removeAllocation(i)} aria-label={$t('common.delete')}>&times;</button>
              {/if}
            </div>
            {#if validationErrors[`cat_${i}`]}<span class="field-err">{validationErrors[`cat_${i}`]}</span>{/if}
            {#if validationErrors[`amt_${i}`]}<span class="field-err">{validationErrors[`amt_${i}`]}</span>{/if}
          {/each}
        </div>

        <details class="advanced-settings"><summary>{$t('budgets.advanced')}</summary>
        <p class="field-hint">{$t('budgets.advanced_hint')}</p>
        <!-- P4.3 Phase C: allocate by tag (optional). Shown only if tags exist. -->
        {#if tags.length > 0}
          <div class="allocations-section">
            <div class="alloc-header">
              <span class="alloc-label">{$t('budgets.form_tag_allocations')} <span class="opt">{$t('budgets.optional')}</span></span>
              <button type="button" class="btn btn-sm btn-secondary" onclick={addTagAllocation}>{$t('budgets.add_allocation')}</button>
            </div>
            {#each formTagAllocations as talloc, i (i)}
              <div class="alloc-row">
                <select bind:value={talloc.tagId}>
                  <option value="">{$t('budgets.tag_placeholder')}</option>
                  {#each tags as tag (tag.id)}
                    <option value={tag.id}>{tag.name}</option>
                  {/each}
                </select>
                <input type="number" step="0.01" min="0.01" bind:value={talloc.allocated} placeholder={$t('budgets.amount_placeholder')} />
                <button type="button" class="btn-remove" onclick={() => removeTagAllocation(i)} aria-label={$t('common.delete')}>&times;</button>
              </div>
            {/each}
          </div>
        {/if}

        {#if validationErrors.tags}<p class="field-err">{validationErrors.tags}</p>{/if}
        <!-- P4.3 envelope settings -->
        <div class="field-row">
          <div class="field">
            <label for="f-threshold">{$t('budgets.form_alert_threshold')}</label>
            <input id="f-threshold" type="number" min="0" max="100" step="1" bind:value={formAlertThreshold} placeholder="80" />
            <span class="field-hint">{$t('budgets.alert_threshold_hint')}</span>
          </div>
          <div class="field">
            <span class="field-label">{$t('budgets.form_rollover')}</span>
            <label class="toggle-field">
              <input type="checkbox" bind:checked={formRolloverEnabled} />
              <span>{$t('budgets.rollover_label')}</span>
            </label>
            <span class="field-hint">{$t('budgets.rollover_hint')}</span>
          </div>
        </div>

        </details>
        <div class="form-buttons">
          <button type="button" class="btn btn-secondary" onclick={closeForm} disabled={formSubmitting}>{$t('common.cancel')}</button>
          <button type="submit" class="btn btn-primary" disabled={formSubmitting}>
            {formSubmitting ? $t('common.saving') : editingBudget ? $t('budgets.save_changes') : $t('budgets.create_btn')}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}

<!-- ─── Delete Confirmation Modal ─── -->
{#if deleteTarget}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div class="overlay" role="dialog" aria-modal="true" aria-label={$t('a11y.confirm_deletion')}  onkeydown={(e) => { if (e.key === 'Escape') closeDeleteConfirm(); }} transition:scrim>
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div class="modal modal-sm" onclick={(e) => e.stopPropagation()} role="document" transition:modalPanel>
      <header class="modal-header">
        <h2>{$t('budgets.delete_title')}{#if $display.active} · {$display.base}{/if}</h2>
        <button class="close-btn" onclick={closeDeleteConfirm} aria-label={$t('common.close')}>&times;</button>
      </header>

      <p class="modal-subtitle">{$t('budgets.delete_confirm', { name: deleteTarget.name })}</p>
      <p class="modal-info">{$t('budgets.delete_irreversible')}</p>

      <div class="form-buttons">
        <button type="button" class="btn btn-secondary" onclick={closeDeleteConfirm} disabled={deleteSubmitting}>{$t('common.cancel')}</button>
        <button type="button" class="btn btn-danger" onclick={handleDelete} disabled={deleteSubmitting}>
          {deleteSubmitting ? $t('budgets.deleting') : $t('common.delete')}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .page { width: 100%; margin: 0; }

  .page-header {
    display: flex; align-items: flex-start; justify-content: space-between;
    margin-bottom: 1.25rem; gap: var(--spacing-sm);
  }
  .page-header h1 { font-size: 1.25rem; font-weight: 700; color: var(--text-primary); }
  .page-subtitle { font-size: 0.8rem; color: var(--text-muted); margin-top: 0.15rem; }

  /* P4.3 envelope settings form controls */
  .field-hint { font-size: 0.62rem; color: var(--text-muted); margin-top: 0.15rem; }
  .field-label { font-size: 0.7rem; font-weight: 500; color: var(--text-secondary); margin-bottom: 0.3rem; display: block; }
  .toggle-field { display: flex; align-items: center; gap: 0.4rem; font-size: 0.8rem; color: var(--text-secondary); cursor: pointer; }
  .toggle-field input { width: auto; margin: 0; cursor: pointer; }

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
    width: 100%; max-width: 500px; max-height: 90vh; overflow-y: auto;
  }
  .modal-sm { max-width: 380px; }
  .modal-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: var(--spacing-md); }
  .modal-header h2 { font-size: 1rem; font-weight: 600; color: var(--text-primary); }
  .modal-subtitle { font-weight: 600; color: var(--text-primary); margin: 0 0 0.15rem; font-size: 0.88rem; }
  .modal-info { font-size: 0.78rem; color: var(--text-secondary); margin: 0 0 var(--spacing-md); }
  .close-btn { background: none; border: none; font-size: 1.3rem; color: var(--text-muted); cursor: pointer; padding: 0.2rem; }
  .close-btn:hover { color: var(--text-primary); }

  /* Form */
  .form-alert { background: var(--tag-red-bg); color: var(--accent-red); padding: 0.4rem 0.6rem; border-radius: var(--radius-sm); font-size: 0.78rem; margin-bottom: var(--spacing-md); }
  .field { margin-bottom: var(--spacing-md); flex: 1; }
  .field-row { display: flex; gap: var(--spacing-md); }
  .field label { display: block; margin-bottom: 0.2rem; font-size: 0.75rem; font-weight: 500; color: var(--text-secondary); }
  .req { color: var(--accent-red); }
  .field input, .field select { width: 100%; }
  .field input.invalid { border-color: var(--accent-red); }
  .field-err { display: block; margin-top: 0.15rem; font-size: 0.7rem; color: var(--accent-red); }

  /* Allocations */
  .allocations-section { border: 1px solid var(--border-default); border-radius: var(--radius-sm); padding: var(--spacing-md); margin-bottom: var(--spacing-md); }
  .alloc-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: var(--spacing-sm); }
  .alloc-header .alloc-label { font-size: 0.75rem; font-weight: 500; color: var(--text-secondary); }
  .alloc-label .opt { font-weight: 400; color: var(--text-muted); font-size: 0.7rem; }
  .alloc-row { display: flex; gap: var(--spacing-sm); align-items: center; margin-bottom: var(--spacing-sm); }
  .alloc-row select { flex: 2; }
  .alloc-row input { flex: 1; }
  .alloc-row select.invalid, .alloc-row input.invalid { border-color: var(--accent-red); }
  .btn-remove { background: none; border: none; font-size: 1.2rem; color: var(--accent-red); cursor: pointer; padding: 0 0.3rem; }
  .btn-remove:hover { opacity: 0.7; }

  .form-buttons { display: flex; gap: var(--spacing-sm); justify-content: flex-end; margin-top: var(--spacing-lg); }

  @media (max-width: 600px) {
    .field-row { flex-direction: column; gap: var(--spacing-sm); }
  }
</style>
