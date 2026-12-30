<script lang="ts">
  import { hasViewActions } from '#lib/themes/view-actions.ts';
  import Icon from '#lib/components/Icon.svelte';
  import TransactionLog from '#lib/components/TransactionLog.svelte';
  const composedView=hasViewActions();
  import { onMount, onDestroy } from 'svelte';
  import { groupTransactionsByMonth } from '#lib/utils/transaction-groups.ts';
  import { goto } from '$app/navigation';
  import { apiGet, apiPost, apiPut, apiDelete, ApiError } from '#lib/api/client.ts';
  import { getTransactionById, splitTransaction, clearSplits, exportTransactionsCsv, setTransactionTags, getTransactionAudit, type TransactionSplit, type TransactionAudit } from '#lib/api/transactions.ts';
  import { suggestRule, createRule, applyRules, type RuleSuggestion } from '#lib/api/rules.ts';
  import { localDateString, formatCurrency, formatDateShort, toDatetimeLocal, nowDatetimeLocal } from '#lib/utils/format.ts';
  import type { Transaction, Account, Category, PaginatedResult, TransactionType as TxType } from '@homeledger/shared';
  import Dropdown from '#lib/components/Dropdown.svelte';
  import DatePicker from '#lib/components/DatePicker.svelte';
  import { t } from '#lib/i18n/index.ts';
  import { enumLabel } from '#lib/i18n/labels.ts';
  import { getIntlTag } from '#lib/i18n/registry.ts';
  import { preferences } from '#lib/stores/preferences.ts';
  import { modalPanel, scrim } from '#lib/motion/index.ts';

  // --- State ---
  let transactions = $state<Transaction[]>([]);
  let accounts = $state<Account[]>([]);
  let categories = $state<Category[]>([]);
  let loading = $state(true);
  let error = $state('');

  // Rule-learning suggestion (P4.5): shown after a category change.
  let ruleSuggestion = $state<RuleSuggestion | null>(null);
  let suggestionCreating = $state(false);
  let suggestionDone = $state(false);

  let currentPage = $state(1);
  let totalPages = $state(1);
  let total = $state(0);
  const pageSize = 100;
  const thisMonth = localDateString().slice(0, 7);
  let month = $state(thisMonth);
  let search = $state('');
  let inactive = $state<Account[]>([]);
  let requestId = 0;
  let debounce: ReturnType<typeof setTimeout>;
  onDestroy(() => { clearTimeout(debounce); requestId++; });

  interface MonthlyTotal { month: string; type: string; amount: number }
  let totals = $state<MonthlyTotal[]>([]);

  function monthEnd(key: string) {
    return localDateString(new Date(Number(key.slice(0, 4)), Number(key.slice(5)), 0));
  }

  function selectMonth(key: string) {
    month = key;
    filterStartDate = key ? key + '-01' : '';
    filterEndDate = key ? monthEnd(key) : '';
    applyFilters();
  }

  function stepMonth(delta: number) {
    const key = month || filterStartDate.slice(0, 7) || thisMonth;
    selectMonth(localDateString(new Date(Number(key.slice(0, 4)), Number(key.slice(5)) - 1 + delta, 1)).slice(0, 7));
  }

  function searchChanged(value: string) {
    search = value;
    clearTimeout(debounce);
    debounce = setTimeout(applyFilters, 250);
  }

  // Filters
  let filterAccountId = $state('');
  let filterCategoryId = $state('');
  let filterType = $state('');
  let filterStartDate = $state(thisMonth + '-01');
  let filterEndDate = $state(monthEnd(thisMonth));
  let filtersExpanded = $state(false);
  let selectedFilterCount = $derived([filterAccountId, filterCategoryId, !month && filterStartDate, !month && filterEndDate].filter(Boolean).length);

  // Dropdown options
  let accountOptions = $derived([{ value: '', label: $t('common.all') }, ...accounts.map(a => ({ value: String(a.id), label: a.name })),
    ...inactive.map(a => ({ value: String(a.id), label: a.name + ' · ' + $t('enum.status.inactive') }))]);
  let categoryOptions = $derived([{ value: '', label: $t('common.all') }, ...categories.map(c => ({ value: String(c.id), label: c.name }))]);

  import { readTransactionView, saveTransactionView } from '#lib/utils/transaction-view.ts';

  // View toggle
  let viewMode = $state<'gallery' | 'table'>(composedView ? 'table' : 'gallery');

  function selectView(value: 'gallery' | 'table') {
    viewMode = value;
    saveTransactionView(value);
  }

  // Detail popup
  let selectedTransaction = $state<Transaction | null>(null);

  // Split editor
  interface SplitRow { categoryId: string; amount: string; note: string }
  let showSplitModal = $state(false);
  let splitTx = $state<Transaction | null>(null);
  let splitRows = $state<SplitRow[]>([]);
  let splitError = $state('');
  let splitSubmitting = $state(false);
  let existingSplitCount = $state(0);

  // Live sum of the split rows and how much is left to allocate.
  let splitSum = $derived(
    splitRows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0)
  );
  let splitRemaining = $derived(
    splitTx ? Math.round((splitTx.amount - splitSum) * 100) / 100 : 0
  );

  // Collapsible month groups
  let collapsedMonths = $state<Set<string>>(new Set());

  // Form modal
  let showFormModal = $state(false);
  let showNoAccountsModal = $state(false);
  let showDeleteModal = $state(false);
  let editingTransaction = $state<Transaction | null>(null);
  let deletingTransaction = $state<Transaction | null>(null);

  let formName = $state('');
  let formAccountId = $state('');
  let formCategoryId = $state('');
  let formSubcategoryId = $state('');
  import { loadRates, rateOn, type Quote } from '#lib/api/rates.ts';
  let quotes = $state<Quote[]>([]);
  let override = $state<number | undefined>();
  let overrideAccount = $state('');
  const account = $derived(accounts.find(a => String(a.id) === formAccountId));
  const foreign = $derived(account?.currency && account.currency !== $preferences.currency);
  const effectiveRate = $derived.by(() => {
    if (!account) return;
    if (overrideAccount === formAccountId && override != null) return override;
    if (!formDate) return;
    const day = transactionDate().slice(0,10);
    if (editingTransaction?.accountId === account.id && editingTransaction.fxSource !== 'manual' &&
        (editingTransaction.fxSource !== 'general' || editingTransaction.date.slice(0,10) === day)) {
      return editingTransaction.fxRate ?? editingTransaction.accountExchangeRate;
    }
    return account.rateMode === 'general' ? rateOn(quotes, account.currency, day) : account.exchangeRate;
  });
  let formAmount = $state('');
  let formType = $state<'Ingreso' | 'Gasto'>('Gasto');
  let formDate = $state('');
  // Reports and dated rates use the stored calendar day. Preserve the user's
  // choice across midnight and keep the original timestamp on unrelated edits.
  function transactionDate() {
    if (editingTransaction && toDatetimeLocal(editingTransaction.date) === formDate) {
      return editingTransaction.date;
    }
    return formDate.length === 16 ? formDate + ':00' : formDate;
  }
  // ── P4.1 richer transaction model form fields ──
  let formMerchant = $state('');
  let formSubtype = $state('');           // '' = none | refund | reimbursement | adjustment
  let formReconciled = $state(false);
  let formStatus = $state<'pending' | 'posted'>('posted');
  let formTags = $state<string[]>([]);    // tag names attached to this transaction
  let formTagInput = $state('');          // the in-progress tag being typed
  let formDetailsOpen = $state(false);    // collapsible "more details" section
  let formErrors = $state<Record<string, string>>({});
  let formSubmitting = $state(false);

  // Subcategories available for the category currently selected in the form.
  let formSubcategories = $derived(
    categories.find((c) => String(c.id) === formCategoryId)?.subcategories ?? []
  );

  let isEditing = $derived(editingTransaction !== null);

  function sumFor(type: string, key?: string) {
    return totals.reduce((sum, row) => row.type === type && (!key || row.month === key) ? sum + row.amount : sum, 0);
  }
  let totalGastos = $derived(sumFor('Gasto'));
  let totalIngresos = $derived(sumFor('Ingreso'));
  function grouped(type: string) {
    return groupTransactionsByMonth(transactions.filter(tx => tx.type === type), undefined, $preferences.locale)
      .map(group => ({ ...group, total: sumFor(type, group.key) }));
  }
  let gastosByMonth = $derived(grouped('Gasto'));
  let ingresosByMonth = $derived(grouped('Ingreso'));

  function isMonthExpanded(key: string) { return !collapsedMonths.has(key); }
  function toggleMonthExpand(key: string) {
    if (collapsedMonths.has(key)) collapsedMonths.delete(key);
    else collapsedMonths.add(key);
    collapsedMonths = new Set(collapsedMonths);
  }

  function filters() {
    return {
      search: search.trim() || undefined,
      accountId: filterAccountId ? Number(filterAccountId) : undefined,
      categoryId: filterCategoryId ? Number(filterCategoryId) : undefined,
      type: (filterType || undefined) as TxType | undefined,
      startDate: filterStartDate || undefined,
      endDate: filterEndDate || undefined,
    };
  }

  let applied = $state<ReturnType<typeof filters>>();
  async function loadTransactions() {
    const id = ++requestId;
    loading = true;
    error = '';
    const wholeMonth = Boolean(month);
    const query = currentPage > 1 && applied ? applied : filters();
    type Results = PaginatedResult<Transaction> & { monthlyTotals: MonthlyTotal[] };
    try {
      const result = await apiGet<Results>('/transactions', { ...query, page: currentPage, pageSize, summary: 1 });
      if (id !== requestId) return;
      if (currentPage > Math.max(1, result.totalPages)) {
        currentPage = Math.max(1, result.totalPages);
        await loadTransactions();
        return;
      }
      const rows = [...result.items];
      // A month is one logical page. Keep custom ranges and all-history bounded.
      for (let page = 2; wholeMonth && page <= result.totalPages; page++) {
        const next = await apiGet<PaginatedResult<Transaction>>('/transactions', { ...query, page, pageSize });
        if (id !== requestId) return;
        rows.push(...next.items);
      }
      applied = query;
      transactions = rows;
      totals = result.monthlyTotals ?? [];
      totalPages = wholeMonth ? 1 : result.totalPages;
      total = result.total;
    } catch (e) {
      if (id !== requestId) return;
      transactions = [];
      totals = [];
      total = totalPages = 0;
      error = e instanceof ApiError ? e.message : $t('transactions.error_loading');
    } finally {
      if (id === requestId) loading = false;
    }
  }

  async function loadAccounts() {
    try {
      accounts = await apiGet<Account[]>('/accounts');
      inactive = await apiGet<Account[]>('/accounts', { status: 'Inactivo' });
    } catch { error = $t('common.error_loading_options'); }
  }
  async function loadCategories() { try { categories = await apiGet<Category[]>('/categories'); } catch { error = $t('common.error_loading_options'); } }

  function goToPage(page: number) {
    if (page >= 1 && page <= totalPages && !loading) {
      currentPage = page;
      loadTransactions();
    }
  }
  function applyFilters() {
    clearTimeout(debounce);
    month = filterStartDate.endsWith('-01') && filterEndDate === monthEnd(filterStartDate.slice(0, 7))
      ? filterStartDate.slice(0, 7) : '';
    collapsedMonths = new Set();
    currentPage = 1;
    loadTransactions();
  }
  function clearFilters() {
    filterAccountId = filterCategoryId = filterType = search = '';
    selectMonth(thisMonth);
  }

  // --- CSV export (respects the current filters; exports the full dataset) ---
  let exporting = $state(false);
  async function handleExportCsv() {
    exporting = true;
    error = '';
    try {
      const blob = await exportTransactionsCsv(applied);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `homeledger-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      error = e instanceof ApiError ? e.message : $t('transactions.export_error');
    } finally {
      exporting = false;
    }
  }

  // --- Detail Popup ---
  // Audit history (P4.1 Phase 3): lazily loaded when the user expands it.
  let auditOpen = $state(false);
  let auditRows = $state<TransactionAudit[]>([]);
  let auditLoading = $state(false);
  let auditLoaded = $state(false);

  function openDetail(tx: Transaction) {
    selectedTransaction = { ...tx, accountCurrency: tx.accountCurrency ??
      [...accounts, ...inactive].find(a => a.id === tx.accountId)?.currency };
    auditOpen = false; auditRows = []; auditLoaded = false;
  }

  function closePanel() {
    selectedTransaction = null;
    auditOpen = false; auditRows = []; auditLoaded = false;
  }

  async function toggleAudit() {
    auditOpen = !auditOpen;
    if (auditOpen && !auditLoaded && selectedTransaction) {
      auditLoading = true;
      try {
        auditRows = await getTransactionAudit(selectedTransaction.id);
        auditLoaded = true;
      } catch {
        auditRows = [];
      } finally {
        auditLoading = false;
      }
    }
  }

  // Human-readable label for a changed field key.
  function auditFieldLabel(key: string): string {
    const map: Record<string, string> = {
      name: $t('transactions.form_name'), amount: $t('transactions.form_amount'),
      type: $t('transactions.form_type'), date: $t('transactions.form_date'),
      categoryId: $t('common.category'), subcategoryId: $t('transactions.form_subcategory'),
      accountId: $t('common.account'), notes: $t('transactions.form_notes'),
      merchant: $t('transactions.merchant'), subtype: $t('transactions.subtype'),
      reconciled: $t('transactions.reconciled'), status: $t('transactions.status'),
      externalId: 'externalId',
    };
    return map[key] ?? key;
  }

  // Render an audit value compactly (booleans/nulls/dates → readable text).
  function auditValue(v: unknown): string {
    if (v === null || v === undefined || v === '') return '—';
    if (typeof v === 'boolean') return v ? $t('common.yes') : $t('common.no');
    return String(v);
  }

  // For an 'updated' entry, the list of changed fields; for created/deleted, [].
  function auditChangedFields(row: TransactionAudit): string[] {
    if (row.action !== 'updated' || !row.changes) return [];
    return Object.keys(row.changes);
  }

  function toggleMonth(key: string) {
    const next = new Set(collapsedMonths);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    collapsedMonths = next;
  }

  // --- Form ---
  function openCreateForm() {
    if (accounts.length === 0) {
      showNoAccountsModal = true;
      return;
    }
    editingTransaction = null;
    override = undefined; overrideAccount = '';
    formName = ''; formAccountId = accounts.length > 0 ? String(accounts[0].id) : '';
    formCategoryId = categories.length > 0 ? String(categories[0].id) : '';
    formSubcategoryId = '';
    formAmount = ''; formType = 'Gasto'; formDate = nowDatetimeLocal();
    formMerchant = ''; formSubtype = ''; formReconciled = false; formStatus = 'posted';
    formTags = []; formTagInput = ''; formDetailsOpen = false;
    formErrors = {};
    showFormModal = true;
  }

  function openEditForm(tx: Transaction) {
    editingTransaction = tx;
    override = tx.fxSource === 'manual' ? tx.fxRate ?? undefined : undefined;
    overrideAccount = String(tx.accountId);
    formName = tx.name; formAccountId = String(tx.accountId); formCategoryId = String(tx.categoryId);
    formSubcategoryId = tx.subcategoryId != null ? String(tx.subcategoryId) : '';
    formAmount = String(tx.amount); formType = tx.type as 'Ingreso' | 'Gasto'; formDate = toDatetimeLocal(tx.date);
    formMerchant = tx.merchant ?? '';
    formSubtype = tx.subtype ?? '';
    formReconciled = tx.reconciled ?? false;
    formStatus = tx.status ?? 'posted';
    formTags = (tx.tags ?? []).map((t) => t.name);
    formTagInput = '';
    // Auto-expand the details section when the tx already carries any richer data.
    formDetailsOpen = !!(tx.merchant || tx.subtype || tx.reconciled || (tx.status && tx.status !== 'posted') || formTags.length > 0);
    formErrors = {}; showFormModal = true;
  }

  // --- Tag chip helpers (form) ---
  function addFormTag() {
    const raw = formTagInput.trim();
    if (!raw) return;
    // Allow comma-separated bulk entry.
    for (const part of raw.split(',')) {
      const n = part.trim();
      if (n && !formTags.some((t) => t.toLowerCase() === n.toLowerCase())) {
        formTags = [...formTags, n];
      }
    }
    formTagInput = '';
  }
  function removeFormTag(name: string) {
    formTags = formTags.filter((t) => t !== name);
  }
  function onTagKeydown(e: KeyboardEvent) {
    // Enter or comma commits the current tag; Backspace on empty removes the last.
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addFormTag();
    } else if (e.key === 'Backspace' && formTagInput === '' && formTags.length > 0) {
      formTags = formTags.slice(0, -1);
    }
  }

  function closeFormModal() { showFormModal = false; editingTransaction = null; formErrors = {}; }
  function closeNoAccountsModal() { showNoAccountsModal = false; }
  function goToCreateAccount() { showNoAccountsModal = false; goto('/cuentas'); }

  function validateForm(): boolean {
    const errors: Record<string, string> = {};
    if (!String(formName ?? '').trim()) errors.name = $t('common.required');
    if (!formAccountId) errors.accountId = $t('common.required');
    if (!formCategoryId) errors.categoryId = $t('common.required');
    const amount = parseFloat(String(formAmount ?? ''));
    if (!String(formAmount ?? '').trim() || isNaN(amount)) errors.amount = $t('common.required');
    else if (amount <= 0) errors.amount = $t('transactions.must_be_positive');
    if (!formDate) errors.date = $t('common.required');
    formErrors = errors;
    return Object.keys(errors).length === 0;
  }

  async function submitForm() {
    if (!validateForm()) return;
    formSubmitting = true;
    try {
      const payload = {
        fxRate: foreign && overrideAccount === formAccountId && override != null ? override
          : editingTransaction?.fxSource === 'manual' ? null : undefined,
        name: String(formName ?? '').trim(),
        accountId: parseInt(formAccountId, 10),
        categoryId: parseInt(formCategoryId, 10),
        subcategoryId: formSubcategoryId ? parseInt(formSubcategoryId, 10) : null,
        amount: parseFloat(parseFloat(String(formAmount ?? '')).toFixed(2)),
        type: formType,
        date: transactionDate(),
        // P4.1 richer fields. Empty strings normalize to null / defaults.
        merchant: formMerchant.trim() || null,
        subtype: (formSubtype || null) as 'refund' | 'reimbursement' | 'adjustment' | null,
        reconciled: formReconciled,
        status: formStatus,
      };
      // Fold any tag still in the input box into the list before saving.
      if (formTagInput.trim()) addFormTag();
      // Track whether the category actually changed (drives rule-learning).
      const prevCategoryId = isEditing && editingTransaction ? editingTransaction.categoryId : null;
      const categoryChanged = payload.categoryId !== prevCategoryId;
      let txId: number;
      if (isEditing && editingTransaction) {
        await apiPut<Transaction>(`/transactions/${editingTransaction.id}`, payload);
        txId = editingTransaction.id;
      } else {
        const created = await apiPost<Transaction>('/transactions', payload);
        txId = created.id;
      }
      // Persist tags via the dedicated endpoint (creates missing ones). (P4.1 Phase 2)
      await setTransactionTags(txId, formTags);
      closeFormModal(); await loadTransactions();
      // Rule learning (P4.5): if the category changed, ask the backend whether a
      // rule is worth suggesting for this merchant. Best-effort, never blocks.
      if (categoryChanged) void maybeSuggestRule(txId);
    } catch (e) {
      if (e instanceof ApiError) {
        formErrors = e.details
          ? Object.fromEntries(Object.entries(e.details).map(([key, msgs]) => [key, msgs[0]]))
          : { general: e.message };
      } else formErrors = { general: $t('transactions.error_saving') };
    } finally { formSubmitting = false; }
  }

  // --- Rule learning (P4.5) ---
  async function maybeSuggestRule(txId: number) {
    try {
      const s = await suggestRule(txId);
      if (s.suggested) { ruleSuggestion = s; suggestionDone = false; }
    } catch { /* suggestions are best-effort */ }
  }

  async function createSuggestedRule() {
    if (!ruleSuggestion || !ruleSuggestion.categoryId || !ruleSuggestion.value) return;
    suggestionCreating = true;
    try {
      await createRule({
        name: `${ruleSuggestion.categoryName ?? 'Auto'}: ${ruleSuggestion.value}`.slice(0, 100),
        priority: 100,
        conditions: [{ field: ruleSuggestion.field ?? 'merchant', operator: 'contains', value: ruleSuggestion.value }],
        actions: [{ type: 'setCategory', value: ruleSuggestion.categoryId }],
        enabled: true,
      });
      // Apply immediately to the user's uncategorized transactions.
      await applyRules();
      suggestionDone = true;
      await loadTransactions();
    } catch {
      /* leave the prompt open on failure */
    } finally {
      suggestionCreating = false;
    }
  }

  function dismissSuggestion() { ruleSuggestion = null; }

  function openDeleteModal(tx: Transaction) { deletingTransaction = tx; showDeleteModal = true; }
  function closeDeleteModal() { showDeleteModal = false; deletingTransaction = null; }
  async function confirmDelete() {
    if (!deletingTransaction) return;
    const deletedId = deletingTransaction.id;
    try {
      await apiDelete(`/transactions/${deletedId}`);
      closeDeleteModal();
      if (selectedTransaction?.id === deletedId) closePanel();
      await loadTransactions();
    } catch (e) {
      error = e instanceof ApiError ? e.message : $t('common.error_deleting');
      closeDeleteModal();
    }
  }

  // --- Helpers ---
  function getAccountName(id: number): string { return [...accounts, ...inactive].find(a => a.id === id)?.name ?? '—'; }
  function getCategoryName(id: number): string { return categories.find(c => c.id === id)?.name ?? '—'; }

  function formatCardDate(dateStr: string): string {
    // Parse as local date parts to avoid UTC timezone shift
    const parts = dateStr.split('T')[0]!.split('-');
    // Month names follow the active language (Intl) instead of a fixed Spanish list.
    const fmt = new Intl.DateTimeFormat(getIntlTag($preferences.locale), { month: 'short', day: 'numeric', year: 'numeric' });
    if (parts.length === 3) {
      return fmt.format(new Date(parseInt(parts[0]!, 10), parseInt(parts[1]!, 10) - 1, parseInt(parts[2]!, 10)));
    }
    return fmt.format(new Date(dateStr));
  }

  function handlePanelEditClick() {
    if (selectedTransaction) {
      openEditForm(selectedTransaction);
      closePanel();
    }
  }

  function handlePanelDeleteClick() {
    if (selectedTransaction) {
      openDeleteModal(selectedTransaction);
      closePanel();
    }
  }

  // --- Split editor ---
  async function openSplitModal() {
    if (!selectedTransaction) return;
    splitTx = selectedTransaction;
    splitError = '';
    existingSplitCount = 0;
    // Load any existing splits for this transaction.
    try {
      const detail = await getTransactionById(splitTx.id);
      const existing: TransactionSplit[] = detail.splits ?? [];
      existingSplitCount = existing.length;
      splitRows = existing.length > 0
        ? existing.map((s) => ({ categoryId: String(s.categoryId), amount: String(s.amount), note: s.note ?? '' }))
        : [
            { categoryId: String(splitTx.categoryId), amount: '', note: '' },
            { categoryId: String(splitTx.categoryId), amount: '', note: '' },
          ];
    } catch {
      splitRows = [
        { categoryId: String(splitTx.categoryId), amount: '', note: '' },
        { categoryId: String(splitTx.categoryId), amount: '', note: '' },
      ];
    }
    closePanel();
    showSplitModal = true;
  }
  function closeSplitModal() { showSplitModal = false; splitTx = null; }
  // Close whichever modal is open on Escape (keyboard accessibility).
  function handleSplitKeydown(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    if (showSplitModal) closeSplitModal();
    else if (selectedTransaction) closePanel();
    else if (showFormModal) closeFormModal();
    else if (showDeleteModal) closeDeleteModal();
    else if (showNoAccountsModal) closeNoAccountsModal();
  }
  function addSplitRow() { splitRows = [...splitRows, { categoryId: splitTx ? String(splitTx.categoryId) : '', amount: '', note: '' }]; }
  function removeSplitRow(i: number) { splitRows = splitRows.filter((_, idx) => idx !== i); }

  async function saveSplits() {
    if (!splitTx) return;
    splitError = '';
    if (splitRows.length === 0) { splitError = $t('transactions.split_min'); return; }
    if (Math.abs(splitRemaining) > 0.001) { splitError = $t('transactions.split_mismatch'); return; }
    const splits = splitRows.map((r) => ({
      categoryId: parseInt(r.categoryId, 10),
      amount: parseFloat(parseFloat(r.amount).toFixed(2)),
      note: r.note.trim() || undefined,
    }));
    splitSubmitting = true;
    try {
      await splitTransaction(splitTx.id, splits);
      closeSplitModal();
      await loadTransactions();
    } catch (e) {
      splitError = e instanceof ApiError ? e.message : $t('transactions.error_saving');
    } finally {
      splitSubmitting = false;
    }
  }

  async function removeSplits() {
    if (!splitTx) return;
    splitSubmitting = true;
    try {
      await clearSplits(splitTx.id);
      closeSplitModal();
      await loadTransactions();
    } catch (e) {
      splitError = e instanceof ApiError ? e.message : $t('transactions.error_saving');
    } finally {
      splitSubmitting = false;
    }
  }

  onMount(() => {
    loadRates().then(book => { quotes = book.rates; }).catch(() => { quotes = []; });
  });
  onMount(async () => { viewMode = readTransactionView(viewMode); await Promise.all([loadAccounts(), loadCategories()]); await loadTransactions();
    const id = Number(new URLSearchParams(window.location.search).get('transaction'));
    if (Number.isInteger(id) && id > 0) { try { openDetail(await apiGet<Transaction>(`/transactions/${id}`)); } catch(e) { error=e instanceof Error?e.message:$t('common.error'); } }
  });
</script>

<svelte:head><title>{$t('transactions.title')} | HomeLedger</title></svelte:head>
<svelte:window onkeydown={handleSplitKeydown} />

<div class="page transactions-page">
  <header class="page-header">
    <div>
      <h1>{$t('transactions.title')}</h1>
      <p class="page-subtitle">{$t('transactions.subtitle')}</p>
    </div>
    <div class="header-actions">
      <div class="view-toggle">
        <button class="toggle-btn" class:active={viewMode === 'table'} onclick={() => selectView('table')} title={$t('transactions.view_table')} aria-label={$t('transactions.view_table')}><Icon name="file-text" size={17}/></button>
        <button class="toggle-btn" class:active={viewMode === 'gallery'} onclick={() => selectView('gallery')} title={$t('transactions.view_gallery')} aria-label={$t('transactions.view_gallery')}><Icon name="layout-grid" size={17}/></button>
      </div>
      <button class="btn-new" onclick={openCreateForm}>{$t('common.new')}</button>
    </div>
  </header>

  <!-- Rule-learning prompt (P4.5) -->
  {#if ruleSuggestion}
    <div class="rule-suggest" role="status">
      <span class="rs-icon">✨</span>
      <div class="rs-body">
        <strong>{$t('rules.suggest_title')}</strong>
        {#if suggestionDone}
          <span class="rs-done">{$t('rules.suggest_created')}</span>
        {:else}
          <span class="rs-text">{$t('rules.suggest_body', { category: ruleSuggestion.categoryName ?? '', n: ruleSuggestion.matchingCount ?? 0, merchant: ruleSuggestion.value ?? '' })}</span>
        {/if}
      </div>
      {#if suggestionDone}
        <button class="rs-btn rs-dismiss" onclick={dismissSuggestion}>{$t('common.close')}</button>
      {:else}
        <button class="rs-btn rs-create" onclick={createSuggestedRule} disabled={suggestionCreating}>{$t('rules.suggest_create')}</button>
        <button class="rs-btn rs-dismiss" onclick={dismissSuggestion}>{$t('rules.suggest_dismiss')}</button>
      {/if}
    </div>
  {/if}

  <div class="history-controls">
    <div class="period-controls">
      <button aria-label={$t('budgets.previous_month')} onclick={() => stepMonth(-1)}>‹</button>
      <DatePicker mode="month" compactMonth value={month} label={$t('budgets.month')} onchange={selectMonth} />
      <button aria-label={$t('budgets.next_month')} onclick={() => stepMonth(1)}>›</button>
      <button aria-pressed={!filterStartDate && !filterEndDate} onclick={() => selectMonth('')}>{$t('transactions.all_dates')}</button>
    </div>
    <input type="search" aria-label={$t('transactions.search_text')} placeholder={$t('transactions.search_text')}
      value={search} oninput={event => searchChanged(event.currentTarget.value)}
      onkeydown={event => { if (event.key === 'Enter') applyFilters(); }} />
    <div class="type-controls">
      {#each [['', 'common.all'], ['Gasto', 'transactions.expenses'], ['Ingreso', 'transactions.income']] as [type, label]}
        <button aria-pressed={filterType === type} onclick={() => { filterType = type; applyFilters(); }}>
          {$t(label)}
          {#if composedView && viewMode === 'table' && type && (!filterType || filterType === type) && !loading}
            <strong>{formatCurrency(type === 'Gasto' ? totalGastos : totalIngresos)}</strong>
          {/if}
        </button>
      {/each}
    </div>
  </div>
  <button class="filters-toggle" class:has-filters={selectedFilterCount > 0} aria-expanded={filtersExpanded} aria-controls="transaction-filters" onclick={() => (filtersExpanded = !filtersExpanded)}>
      <Icon name="filter" size={16} />
      {$t('transactions.filters')}
      {#if selectedFilterCount > 0}<span class="filter-count">{selectedFilterCount}</span>{/if}
      <span class="filter-chevron" aria-hidden="true">{filtersExpanded ? '−' : '+'}</span>
  </button>
  <div id="transaction-filters" class="filters-bar" class:filters-collapsed={!filtersExpanded}>
    <div class="filter-item">
      <span class="filter-label">{$t('transactions.filter_account')}</span>
      <Dropdown bind:value={filterAccountId} options={accountOptions} />
    </div>
    <div class="filter-item">
      <span class="filter-label">{$t('transactions.filter_category')}</span>
      <Dropdown bind:value={filterCategoryId} options={categoryOptions} />
    </div>
    <div class="filter-item">
      <span class="filter-label">{$t('transactions.filter_from')}</span>
      <DatePicker bind:value={filterStartDate} />
    </div>
    <div class="filter-item">
      <span class="filter-label">{$t('transactions.filter_to')}</span>
      <DatePicker bind:value={filterEndDate} />
    </div>
    <button class="btn-filter" onclick={applyFilters}>{$t('common.filter')}</button>
    {#if filterAccountId || filterCategoryId || filterType || search || month !== thisMonth}
      <button class="btn-clear" onclick={clearFilters}>{$t('transactions.clear_filters')}</button>
    {/if}
    <button class="btn-export" onclick={handleExportCsv} disabled={loading || exporting || total === 0} title={$t('transactions.export_csv')}>
      {exporting ? $t('common.loading') : $t('transactions.export_csv')}
    </button>
  </div>

  {#if error}
    <div class="alert-error" role="alert"><span>{error}</span><button onclick={() => (error = '')} aria-label={$t('common.close')}>×</button></div>
  {/if}

  {#if loading}
    <div class="state-msg"><div class="spinner"></div><span>{$t('common.loading')}</span></div>
  {:else if transactions.length === 0}
    <div class="state-msg"><p>{$t('transactions.no_results')}</p></div>
  {:else if composedView && viewMode === 'table'}
    <TransactionLog items={transactions} open={row=>{const item=transactions.find(tx=>tx.id===row.id);if(item)openDetail(item);}} edit={row=>{const item=transactions.find(tx=>tx.id===row.id);if(item)openEditForm(item);}} remove={row=>{const item=transactions.find(tx=>tx.id===row.id);if(item)openDeleteModal(item);}}/>
  {:else if viewMode === 'gallery'}
    <!-- Split View: Gastos | Ingresos grouped by month -->
    <div class="split-view" class:expensesOnly={filterType === 'Gasto'} class:incomeOnly={filterType === 'Ingreso'}>
      <!-- Gastos Column -->
      <div class="split-col">
        <div class="split-header expense">
          <h3>{$t('transactions.expenses')}</h3>
          <span class="split-total">-{formatCurrency(totalGastos)}</span>
        </div>
        {#each gastosByMonth as group (group.key)}
          <button class="month-toggle" onclick={() => toggleMonthExpand('g-' + group.key)} type="button">
            <span class="month-chevron">{isMonthExpanded('g-' + group.key) ? '▾' : '▸'}</span>
            <span class="month-label">{group.label}</span>
            <span class="month-total expense">{formatCurrency(group.total)}</span>
          </button>
          {#if isMonthExpanded('g-' + group.key)}
            <div class="split-grid">
              {#each group.transactions as tx (tx.id)}
                <button class="tx-card card-gasto" type="button" onclick={() => openDetail(tx)}>
                  <span class="tx-visual" aria-hidden="true"><Icon name={tx.type === 'Ingreso' ? 'trending-up' : 'coins'} size={18}/></span><span class="card-name">{tx.name}</span>
                  <span class="card-amount amount-red">-{formatCurrency(tx.amount, tx.accountCurrency)}</span>
                  <span class="card-meta"><span class="meta-dot expense"></span> {getCategoryName(tx.categoryId)}</span>
                  <span class="card-meta"><span class="meta-dot account"></span> {getAccountName(tx.accountId)}</span>
                  <span class="card-date">{formatCardDate(tx.date)}</span>
                </button>
              {/each}
            </div>
          {/if}
        {:else}
          <p class="empty-text">{$t('transactions.no_expenses')}</p>
        {/each}
      </div>

      <!-- Ingresos Column -->
      <div class="split-col">
        <div class="split-header income">
          <h3>{$t('transactions.income')}</h3>
          <span class="split-total">+{formatCurrency(totalIngresos)}</span>
        </div>
        {#each ingresosByMonth as group (group.key)}
          <button class="month-toggle" onclick={() => toggleMonthExpand('i-' + group.key)} type="button">
            <span class="month-chevron">{isMonthExpanded('i-' + group.key) ? '▾' : '▸'}</span>
            <span class="month-label">{group.label}</span>
            <span class="month-total income">{formatCurrency(group.total)}</span>
          </button>
          {#if isMonthExpanded('i-' + group.key)}
            <div class="split-grid">
              {#each group.transactions as tx (tx.id)}
                <button class="tx-card card-ingreso" type="button" onclick={() => openDetail(tx)}>
                  <span class="tx-visual" aria-hidden="true"><Icon name={tx.type === 'Ingreso' ? 'trending-up' : 'coins'} size={18}/></span><span class="card-name">{tx.name}</span>
                  <span class="card-amount amount-green">+{formatCurrency(tx.amount, tx.accountCurrency)}</span>
                  <span class="card-meta"><span class="meta-dot income"></span> {getCategoryName(tx.categoryId)}</span>
                  <span class="card-meta"><span class="meta-dot account"></span> {getAccountName(tx.accountId)}</span>
                  <span class="card-date">{formatCardDate(tx.date)}</span>
                </button>
              {/each}
            </div>
          {/if}
        {:else}
          <p class="empty-text">{$t('transactions.no_income')}</p>
        {/each}
      </div>
    </div>
  {:else}
    <!-- Table View — split by type with month groups -->
    <div class="split-view" class:expensesOnly={filterType === 'Gasto'} class:incomeOnly={filterType === 'Ingreso'}>
      <!-- Gastos Table -->
      <div class="split-col">
        <div class="split-header expense">
          <h3>{$t('transactions.expenses')}</h3>
          <span class="split-total">-{formatCurrency(totalGastos)}</span>
        </div>
        {#each gastosByMonth as group (group.key)}
          <button class="month-toggle" onclick={() => toggleMonthExpand('gt-' + group.key)} type="button">
            <span class="month-chevron">{isMonthExpanded('gt-' + group.key) ? '▾' : '▸'}</span>
            <span class="month-label">{group.label}</span>
            <span class="month-total expense">{formatCurrency(group.total)}</span>
          </button>
          {#if isMonthExpanded('gt-' + group.key)}
            <table class="data-table responsive-cards">
              <thead><tr><th>{$t('transactions.col_name')}</th><th>{$t('transactions.col_date')}</th><th>{$t('transactions.col_category')}</th><th class="text-right">{$t('transactions.col_amount')}</th><th>{$t('transactions.col_account')}</th><th></th></tr></thead>
              <tbody>
                {#each group.transactions as tx (tx.id)}
                  <tr onclick={() => openDetail(tx)} class="clickable-row">
                    <td class="col-name card-title-cell">{tx.name}</td>
                    <td class="col-date" data-label={$t('transactions.col_date')}>{formatDateShort(tx.date)}</td>
                    <td data-label={$t('transactions.col_category')}><span class="tag tag-blue">{getCategoryName(tx.categoryId)}</span></td>
                    <td class="text-right expense" data-label={$t('transactions.col_amount')}>-{formatCurrency(tx.amount, tx.accountCurrency)}</td>
                    <td class="col-account" data-label={$t('transactions.col_account')}>{getAccountName(tx.accountId)}</td>
                    <td class="col-actions">
                      <button class="btn-action" onclick={(e) => { e.stopPropagation(); openEditForm(tx); }}>✎</button>
                      <button class="btn-action danger" onclick={(e) => { e.stopPropagation(); openDeleteModal(tx); }}>✕</button>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          {/if}
        {:else}
          <p class="empty-text">{$t('transactions.no_expenses')}</p>
        {/each}
      </div>

      <!-- Ingresos Table -->
      <div class="split-col">
        <div class="split-header income">
          <h3>{$t('transactions.income')}</h3>
          <span class="split-total">+{formatCurrency(totalIngresos)}</span>
        </div>
        {#each ingresosByMonth as group (group.key)}
          <button class="month-toggle" onclick={() => toggleMonthExpand('it-' + group.key)} type="button">
            <span class="month-chevron">{isMonthExpanded('it-' + group.key) ? '▾' : '▸'}</span>
            <span class="month-label">{group.label}</span>
            <span class="month-total income">{formatCurrency(group.total)}</span>
          </button>
          {#if isMonthExpanded('it-' + group.key)}
            <table class="data-table responsive-cards">
              <thead><tr><th>{$t('transactions.col_name')}</th><th>{$t('transactions.col_date')}</th><th>{$t('transactions.col_category')}</th><th class="text-right">{$t('transactions.col_amount')}</th><th>{$t('transactions.col_account')}</th><th></th></tr></thead>
              <tbody>
                {#each group.transactions as tx (tx.id)}
                  <tr onclick={() => openDetail(tx)} class="clickable-row">
                    <td class="col-name card-title-cell">{tx.name}</td>
                    <td class="col-date" data-label={$t('transactions.col_date')}>{formatDateShort(tx.date)}</td>
                    <td data-label={$t('transactions.col_category')}><span class="tag tag-blue">{getCategoryName(tx.categoryId)}</span></td>
                    <td class="text-right income" data-label={$t('transactions.col_amount')}>+{formatCurrency(tx.amount, tx.accountCurrency)}</td>
                    <td class="col-account" data-label={$t('transactions.col_account')}>{getAccountName(tx.accountId)}</td>
                    <td class="col-actions">
                      <button class="btn-action" onclick={(e) => { e.stopPropagation(); openEditForm(tx); }}>✎</button>
                      <button class="btn-action danger" onclick={(e) => { e.stopPropagation(); openDeleteModal(tx); }}>✕</button>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          {/if}
        {:else}
          <p class="empty-text">{$t('transactions.no_income')}</p>
        {/each}
      </div>
    </div>
  {/if}

  {#if totalPages > 1}
    <nav class="pagination">
      <button class="btn-page" disabled={currentPage <= 1} onclick={() => goToPage(currentPage - 1)}>{$t('transactions.prev_page')}</button>
      <span class="page-info">{$t('common.page_info', { current: currentPage, total: totalPages, count: total })}</span>
      <button class="btn-page" disabled={currentPage >= totalPages} onclick={() => goToPage(currentPage + 1)}>{$t('transactions.next_page')}</button>
    </nav>
  {/if}
</div>

<!-- Detail Popup Modal -->
{#if selectedTransaction}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div class="overlay" role="dialog" aria-modal="true" onclick={closePanel} tabindex="-1" transition:scrim>
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div class="modal modal-detail transaction-detail" onclick={(e) => e.stopPropagation()} role="document" transition:modalPanel>
      <header class="modal-header">
        <h2>{selectedTransaction.name}</h2>
        <button class="close-btn" onclick={closePanel} aria-label={$t('common.close')}>×</button>
      </header>
      <div class="detail-body">
        <div class="detail-amount" class:amount-red={selectedTransaction.type === 'Gasto'} class:amount-green={selectedTransaction.type === 'Ingreso'}>
          {selectedTransaction.type === 'Ingreso' ? '+' : '-'}{formatCurrency(selectedTransaction.amount, selectedTransaction.accountCurrency)}
        </div>
        <div class="detail-props">
          <div class="detail-prop">
            <span class="prop-label">{$t('common.date')}</span>
            <span class="prop-value">{formatCardDate(selectedTransaction.date)}</span>
          </div>
          <div class="detail-prop">
            <span class="prop-label">{$t('common.type')}</span>
            <span class="prop-value"><span class="tag {selectedTransaction.type === 'Ingreso' ? 'tag-green' : 'tag-red'}">{enumLabel($t, selectedTransaction.type)}</span></span>
          </div>
          <div class="detail-prop">
            <span class="prop-label">{$t('common.category')}</span>
            <span class="prop-value">{getCategoryName(selectedTransaction.categoryId)}</span>
          </div>
          <div class="detail-prop">
            <span class="prop-label">{$t('common.account')}</span>
            <span class="prop-value">{getAccountName(selectedTransaction.accountId)}</span>
          </div>
          {#if selectedTransaction.fxRate && selectedTransaction.accountCurrency !== $preferences.currency}
            <div class="prop-row">
              <span>1 {selectedTransaction.accountCurrency} = {selectedTransaction.fxRate} {$preferences.currency}</span>
              <strong>{formatCurrency(selectedTransaction.amount * selectedTransaction.fxRate)}</strong>
            </div>
            {#if selectedTransaction.fxSource === 'migrated'}<small>{$t('fx.migrated')}</small>{/if}
          {/if}

          {#if selectedTransaction.merchant}
            <div class="detail-prop">
              <span class="prop-label">{$t('transactions.merchant')}</span>
              <span class="prop-value">{selectedTransaction.merchant}</span>
            </div>
          {/if}
          {#if selectedTransaction.subtype}
            <div class="detail-prop">
              <span class="prop-label">{$t('transactions.subtype')}</span>
              <span class="prop-value"><span class="tag tag-blue">{$t('transactions.subtype_' + selectedTransaction.subtype)}</span></span>
            </div>
          {/if}
          <div class="detail-prop">
            <span class="prop-label">{$t('transactions.status')}</span>
            <span class="prop-value">
              <span class="tag {selectedTransaction.status === 'pending' ? 'tag-amber' : 'tag-green'}">
                {$t('transactions.status_' + (selectedTransaction.status ?? 'posted'))}
              </span>
            </span>
          </div>
          <div class="detail-prop">
            <span class="prop-label">{$t('transactions.reconciled')}</span>
            <span class="prop-value">{selectedTransaction.reconciled ? $t('common.yes') : $t('common.no')}</span>
          </div>
          {#if selectedTransaction.tags && selectedTransaction.tags.length > 0}
            <div class="detail-prop">
              <span class="prop-label">{$t('transactions.tags')}</span>
              <span class="prop-value tag-chips">
                {#each selectedTransaction.tags as tag (tag.id)}
                  <span class="tag-chip readonly">{tag.name}</span>
                {/each}
              </span>
            </div>
          {/if}
          {#if selectedTransaction.notes}
            <div class="detail-prop">
              <span class="prop-label">{$t('transactions.form_notes')}</span>
              <span class="prop-value">{selectedTransaction.notes}</span>
            </div>
          {/if}
        </div>

        <!-- P4.1 Phase 3: change history -->
        <button type="button" class="audit-toggle" onclick={toggleAudit} aria-expanded={auditOpen}>
          {auditOpen ? '−' : '+'} {$t('transactions.history')}
        </button>
        {#if auditOpen}
          <div class="audit-list">
            {#if auditLoading}
              <p class="audit-empty">{$t('common.loading')}</p>
            {:else if auditRows.length === 0}
              <p class="audit-empty">{$t('transactions.history_empty')}</p>
            {:else}
              {#each auditRows as row (row.id)}
                <div class="audit-row">
                  <div class="audit-head">
                    <span class="audit-action audit-{row.action}">{$t('transactions.audit_' + row.action)}</span>
                    <span class="audit-date">{formatCardDate(row.createdAt)}</span>
                  </div>
                  {#if row.action === 'updated'}
                    <ul class="audit-changes">
                      {#each auditChangedFields(row) as field}
                        {@const change = (row.changes as Record<string, { from: unknown; to: unknown }>)[field]}
                        <li>
                          <span class="audit-field">{auditFieldLabel(field)}:</span>
                          <span class="audit-from">{auditValue(change.from)}</span>
                          <span class="audit-arrow">→</span>
                          <span class="audit-to">{auditValue(change.to)}</span>
                        </li>
                      {/each}
                    </ul>
                  {/if}
                </div>
              {/each}
            {/if}
          </div>
        {/if}
      </div>
      <footer class="modal-footer-actions">
        <button class="btn-edit" onclick={handlePanelEditClick}>✎ {$t('common.edit')}</button>
        <button class="btn-edit" onclick={openSplitModal}>◧ {$t('transactions.split')}</button>
        <button class="btn-delete" onclick={handlePanelDeleteClick}>✕ {$t('common.delete')}</button>
      </footer>
    </div>
  </div>
{/if}

<!-- No Accounts Modal -->
{#if showNoAccountsModal}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div class="overlay" role="dialog" aria-modal="true" onclick={closeNoAccountsModal} tabindex="-1" transition:scrim>
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div class="modal modal-sm" onclick={(e) => e.stopPropagation()} role="document" transition:modalPanel>
      <header class="modal-header">
        <h2>{$t('transactions.no_accounts_title')}</h2>
        <button class="close-btn" onclick={closeNoAccountsModal} aria-label={$t('common.close')}>×</button>
      </header>
      <div class="no-accounts-body">
        <p class="no-accounts-msg">{$t('transactions.no_accounts_message')}</p>
        <p class="no-accounts-examples-label">{$t('transactions.no_accounts_examples_label')}</p>
        <ul class="no-accounts-examples">
          <li>{$t('transactions.no_accounts_example_cash')}</li>
          <li>{$t('transactions.no_accounts_example_debit')}</li>
          <li>{$t('transactions.no_accounts_example_credit')}</li>
        </ul>
      </div>
      <div class="form-buttons">
        <button type="button" class="btn-cancel" onclick={closeNoAccountsModal}>{$t('common.cancel')}</button>
        <button type="button" class="btn-submit" onclick={goToCreateAccount}>{$t('transactions.no_accounts_cta')}</button>
      </div>
    </div>
  </div>
{/if}

<!-- Form Modal -->
{#if showFormModal}
  <div class="overlay" role="dialog" aria-modal="true" transition:scrim>
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div class="modal" onclick={(e) => e.stopPropagation()} role="document" transition:modalPanel>
      <header class="modal-header">
        <h2>{isEditing ? $t('transactions.edit_transaction') : $t('transactions.new_transaction')}</h2>
        <button class="close-btn" onclick={closeFormModal} aria-label={$t('common.close')}>×</button>
      </header>
      <form onsubmit={(e) => { e.preventDefault(); submitForm(); }}>
        {#if formErrors.general}<div class="form-alert">{formErrors.general}</div>{/if}
        <div class="field">
          <label for="fm-name">{$t('transactions.form_name')}</label>
          <input id="fm-name" type="text" bind:value={formName} maxlength={100} class:invalid={!!formErrors.name} />
          {#if formErrors.name}<span class="field-err">{formErrors.name}</span>{/if}
        </div>
        <div class="field-row">
          <div class="field">
            <label for="fm-account">{$t('transactions.form_account')}</label>
            <select id="fm-account" bind:value={formAccountId} class:invalid={!!formErrors.accountId}>
              <option value="">—</option>{#each accounts as a}<option value={String(a.id)}>{a.name}</option>{/each}
            </select>
          </div>
          <div class="field">
            <label for="fm-cat">{$t('transactions.form_category')}</label>
            <select id="fm-cat" bind:value={formCategoryId} onchange={() => (formSubcategoryId = '')} class:invalid={!!formErrors.categoryId}>
              <option value="">—</option>{#each categories as c}<option value={String(c.id)}>{c.name}</option>{/each}
            </select>
          </div>
        </div>
        {#if formSubcategories.length > 0}
          <div class="field">
            <label for="fm-subcat">{$t('transactions.form_subcategory')}</label>
            <select id="fm-subcat" bind:value={formSubcategoryId}>
              <option value="">{$t('transactions.no_subcategory')}</option>
              {#each formSubcategories as sub (sub.id)}<option value={String(sub.id)}>{sub.name}</option>{/each}
            </select>
          </div>
        {/if}
        <div class="field-row">
          <div class="field">
            <label for="fm-amount">{$t('transactions.form_amount')} {account?.currency ?? ''}</label>
            <input id="fm-amount" type="number" step="0.01" bind:value={formAmount} class:invalid={!!formErrors.amount} />
            {#if foreign}
              <label for="fx-rate">{$t('fx.override')} · {account?.currency} → {$preferences.currency}</label>
              <input id="fx-rate" type="number" step="0.00000001" min="0.00000001"
                placeholder={effectiveRate?.toString() ?? '—'} value={overrideAccount === formAccountId ? override : undefined}
                oninput={e => { overrideAccount = formAccountId; override = e.currentTarget.valueAsNumber || undefined; }} />
              <small>{effectiveRate ? formatCurrency(Number(formAmount || 0) * effectiveRate) : $t('fx.missing')}</small>
            {/if}
          </div>
          <div class="field">
            <label for="fm-type">{$t('transactions.form_type')}</label>
            <select id="fm-type" bind:value={formType}>
              <option value="Gasto">{$t('enum.tx.expense')}</option>
              <option value="Ingreso">{$t('enum.tx.income')}</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label for="fm-date">{$t('transactions.form_date')}</label>
          <DatePicker bind:value={formDate} showTime={true} />
        </div>

        <!-- P4.1: collapsible richer-model section (all optional) -->
        <button type="button" class="details-toggle" onclick={() => (formDetailsOpen = !formDetailsOpen)} aria-expanded={formDetailsOpen}>
          {formDetailsOpen ? '−' : '+'} {$t('transactions.more_details')}
        </button>
        {#if formDetailsOpen}
          <div class="details-section">
            <div class="field">
              <label for="fm-merchant">{$t('transactions.merchant')} <span class="opt">{$t('transactions.optional')}</span></label>
              <input id="fm-merchant" type="text" bind:value={formMerchant} maxlength={100} placeholder={$t('transactions.merchant_placeholder')} />
            </div>
            <div class="field-row">
              <div class="field">
                <label for="fm-subtype">{$t('transactions.subtype')} <span class="opt">{$t('transactions.optional')}</span></label>
                <select id="fm-subtype" bind:value={formSubtype}>
                  <option value="">{$t('transactions.subtype_none')}</option>
                  <option value="refund">{$t('transactions.subtype_refund')}</option>
                  <option value="reimbursement">{$t('transactions.subtype_reimbursement')}</option>
                  <option value="adjustment">{$t('transactions.subtype_adjustment')}</option>
                </select>
              </div>
              <div class="field">
                <label for="fm-status">{$t('transactions.status')}</label>
                <select id="fm-status" bind:value={formStatus}>
                  <option value="posted">{$t('transactions.status_posted')}</option>
                  <option value="pending">{$t('transactions.status_pending')}</option>
                </select>
              </div>
            </div>
            <label class="check-field">
              <input type="checkbox" bind:checked={formReconciled} />
              <span>{$t('transactions.reconciled_label')}</span>
            </label>
            <div class="field">
              <label for="fm-tags">{$t('transactions.tags')} <span class="opt">{$t('transactions.optional')}</span></label>
              <div class="tag-input">
                {#each formTags as tag (tag)}
                  <span class="tag-chip">
                    {tag}
                    <button type="button" class="tag-chip-x" onclick={() => removeFormTag(tag)} aria-label={$t('common.delete')}>×</button>
                  </span>
                {/each}
                <input
                  id="fm-tags"
                  type="text"
                  bind:value={formTagInput}
                  onkeydown={onTagKeydown}
                  onblur={addFormTag}
                  placeholder={formTags.length === 0 ? $t('transactions.tags_placeholder') : ''}
                />
              </div>
            </div>
          </div>
        {/if}

        <div class="form-buttons">
          <button type="button" class="btn-cancel" onclick={closeFormModal}>{$t('common.cancel')}</button>
          <button type="submit" class="btn-submit" disabled={formSubmitting}>
            {formSubmitting ? $t('common.saving') : isEditing ? $t('common.update') : $t('common.create')}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}

<!-- Delete Modal -->
{#if showDeleteModal && deletingTransaction}
  <div class="overlay" role="dialog" aria-modal="true" transition:scrim>
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div class="modal modal-sm" onclick={(e) => e.stopPropagation()} role="document" transition:modalPanel>
      <header class="modal-header">
        <h2>{$t('transactions.delete_title')}</h2>
        <button class="close-btn" onclick={closeDeleteModal} aria-label={$t('common.close')}>×</button>
      </header>
      <p class="confirm-text">{$t('transactions.delete_confirm', { name: deletingTransaction.name })}</p>
      <div class="form-buttons">
        <button class="btn-cancel" onclick={closeDeleteModal}>{$t('common.cancel')}</button>
        <button class="btn-danger-solid" onclick={confirmDelete}>{$t('common.delete')}</button>
      </div>
    </div>
  </div>
{/if}

<!-- Split Editor Modal -->
{#if showSplitModal && splitTx}
  <div class="overlay" role="presentation" onclick={closeSplitModal} transition:scrim>
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div class="modal" role="dialog" aria-modal="true" tabindex="-1" onclick={(e) => e.stopPropagation()} transition:modalPanel>
      <header class="modal-header">
        <h2>{$t('transactions.split_title')}</h2>
        <button class="close-btn" onclick={closeSplitModal} aria-label={$t('common.close')}>×</button>
      </header>
      <div class="split-body">
        <p class="split-total">{$t('transactions.split_total')}: <strong>{formatCurrency(splitTx.amount, splitTx.accountCurrency)}</strong></p>
        {#if splitError}<p class="form-alert">{splitError}</p>{/if}

        {#each splitRows as row, i}
          <div class="split-row">
            <select bind:value={row.categoryId} aria-label={$t('transactions.form_category')}>
              {#each categories as c}<option value={String(c.id)}>{c.name}</option>{/each}
            </select>
            <input type="number" step="0.01" min="0" placeholder="0.00" bind:value={row.amount} class="split-amount" />
            <input type="text" placeholder={$t('transactions.split_note')} bind:value={row.note} maxlength={200} class="split-note" />
            {#if splitRows.length > 1}
              <button type="button" class="split-remove" onclick={() => removeSplitRow(i)} aria-label={$t('common.delete')}>&times;</button>
            {/if}
          </div>
        {/each}

        <button type="button" class="split-add" onclick={addSplitRow}>+ {$t('transactions.split_add')}</button>

        <div class="split-summary" class:ok={Math.abs(splitRemaining) < 0.001} class:bad={Math.abs(splitRemaining) >= 0.001}>
          {$t('transactions.split_remaining')}: <strong>{formatCurrency(splitRemaining, splitTx.accountCurrency)}</strong>
        </div>
      </div>
      <footer class="modal-footer-actions split-actions">
        {#if existingSplitCount > 0}
          <button type="button" class="btn-danger-solid" onclick={removeSplits} disabled={splitSubmitting}>{$t('transactions.split_clear')}</button>
        {:else}
          <span></span>
        {/if}
        <div class="split-actions-right">
          <button type="button" class="btn-cancel" onclick={closeSplitModal}>{$t('common.cancel')}</button>
          <button type="button" class="btn-submit" onclick={saveSplits} disabled={splitSubmitting || Math.abs(splitRemaining) >= 0.001}>{$t('common.save')}</button>
        </div>
      </footer>
    </div>
  </div>
{/if}

<style>
  .history-controls, .period-controls, .type-controls {
    display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; min-width: 0;
  }
  .history-controls { gap: .8rem; margin-bottom: 1rem; }
  .history-controls input, .history-controls button {
    min-height: 2.6rem; border: 1px solid var(--border-default); border-radius: var(--radius-sm);
    background: var(--bg-elevated); color: var(--text-primary); font: inherit; font-size: .84rem;
    padding: .5rem .8rem;
  }
  .history-controls input { min-width: 0; flex: 1 1 16rem; }
  .history-controls button { cursor: pointer; flex: auto; }
  .history-controls button[aria-pressed=true] { background: #2563eb; color: white; font-weight: 700; }
  :global([data-ui='cyberpunk']) .history-controls button[aria-pressed=true] {
    background: var(--accent-yellow, #fcee0a); color: #100d11;
  }
  .history-controls strong { display: block; font-size: .78rem; }
  .period-controls :global(.datepicker) { width: auto; }
  .period-controls :global(.dp-trigger) {
    min-height: 2.6rem; white-space: nowrap; padding: .4rem .55rem; gap: .4rem;
  }
  .split-view.expensesOnly, .split-view.incomeOnly { grid-template-columns: minmax(0,1fr); }
  .expensesOnly > :last-child, .incomeOnly > :first-child { display: none; }
  @media (max-width: 768px) {
    .type-controls, .period-controls { flex: 1 1 100%; }
    .type-controls button { min-height: 44px; overflow-wrap: anywhere; }
    .history-controls input { width: 100%; font-size: 1rem; }
    .type-controls { order: -1; align-items: stretch; }
    .period-controls button:not([aria-pressed]) { flex: 0 0 40px; }
    :global([data-ui='cyberpunk']) .transactions-page .filters-toggle {
      display: flex; align-items: center; gap: .5rem; width: 100%; min-height: 44px;
      padding: .6rem; background: var(--bg-elevated); color: var(--text-primary);
      border: 1px solid var(--border-default); margin-bottom: .75rem;
    }
    .filter-chevron { margin-left: auto; }
    .transactions-page #transaction-filters.filters-collapsed { display: none; }
    .transactions-page #transaction-filters .filter-item { flex: none; }
    .period-controls :global(.datepicker) { flex: 1 0 auto; }
    .period-controls button[aria-pressed] { padding-inline: .55rem; }
  }
  .filters-toggle { display: none; }
  /* --- No Accounts Modal --- */
  .no-accounts-body { padding: 0.25rem 0 0.75rem; }
  .no-accounts-msg { font-size: 0.85rem; color: var(--text-secondary); line-height: 1.45; margin-bottom: 0.75rem; }
  .no-accounts-examples-label { font-size: 0.72rem; font-weight: 600; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.03em; margin-bottom: 0.35rem; }
  .no-accounts-examples { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.35rem; }
  .no-accounts-examples li { font-size: 0.8rem; color: var(--text-primary); padding: 0.4rem 0.6rem; background: var(--bg-elevated); border: 1px solid var(--border-default); border-radius: var(--radius-sm); }

  /* --- Rule-learning prompt (P4.5) --- */
  .rule-suggest { display: flex; align-items: center; gap: 0.75rem; padding: 0.7rem 1rem; margin-bottom: 1rem; background: rgba(139, 92, 246, 0.08); border: 1px solid rgba(139, 92, 246, 0.25); border-radius: var(--radius-md); }
  .rs-icon { font-size: 1.1rem; }
  .rs-body { flex: 1; display: flex; flex-direction: column; gap: 0.1rem; min-width: 0; }
  .rs-body strong { font-size: 0.8rem; color: var(--text-primary); }
  .rs-text { font-size: 0.75rem; color: var(--text-secondary); }
  .rs-done { font-size: 0.75rem; color: var(--accent-green); }
  .rs-btn { padding: 0.35rem 0.75rem; border-radius: var(--radius-sm); font-size: 0.75rem; font-weight: 600; cursor: pointer; border: 1px solid transparent; }
  .rs-create { background: var(--accent-purple); color: #fff; }
  .rs-create:disabled { opacity: 0.6; cursor: not-allowed; }
  .rs-dismiss { background: none; border-color: var(--border-default); color: var(--text-secondary); }

  /* --- Layout --- */
  .page { width: 100%; margin: 0; }
  .page-header { display: flex; align-items: flex-start; justify-content: space-between; margin-bottom: 1.25rem; }
  .page-header h1 { font-size: 1.25rem; font-weight: 700; color: var(--text-primary); }
  .page-subtitle { font-size: 0.8rem; color: var(--text-muted); margin-top: 0.15rem; }
  .header-actions { display: flex; align-items: center; gap: 0.5rem; }
  .btn-new { padding: 0.3rem 0.6rem; background: var(--accent-blue); color: #fff; border: none; border-radius: var(--radius-sm); font-size: 0.75rem; font-weight: 500; cursor: pointer; }

  /* --- View Toggle --- */
  .view-toggle { display: flex; background: var(--bg-elevated); border: 1px solid var(--border-default); border-radius: var(--radius-sm); overflow: hidden; }
  .toggle-btn { padding: 0.25rem 0.5rem; background: none; border: none; font-size: 0.8rem; cursor: pointer; color: var(--text-muted); transition: background 0.15s, color 0.15s; }
  .toggle-btn.active { background: var(--bg-surface); color: var(--text-primary); }

  /* --- Filters ---
     All four filter controls (account/category dropdowns + from/to date
     pickers) share one width and height so the row reads as a single group
     (apple-design §16: controls in the same group should look alike). The
     dropdown component defaults to a small inline chip, so it's normalized
     here to match the date-picker trigger. */
  .filters-bar { display: flex; gap: 0.6rem; flex-wrap: wrap; align-items: flex-end; margin-bottom: 1rem; }
  /* Fixed-width so every control is identical regardless of the label/value
     length (e.g. "Seleccionar fecha" in ES is longer than "Select date" in EN);
     box-sizing + no grow/shrink keeps them from stretching to fit their text. */
  .filter-item { display: flex; flex-direction: column; gap: 0.2rem; flex: 0 0 150px; width: 150px; box-sizing: border-box; min-width: 0; }
  .filter-item :global(.datepicker) { width: 100%; }
  /* Truncate a long trigger label instead of letting it widen the control. */
  .filter-item :global(.dp-trigger) { width: 100%; box-sizing: border-box; }
  .filter-item :global(.dp-text) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* Make the Dropdown fill its filter-item and match the date-picker size.
     Chained :global() raises specificity above Dropdown.svelte's scoped rule so
     the padding/size actually apply (otherwise the component's smaller default wins). */
  .filter-item :global(.dropdown) { display: block; width: 100%; }
  .filter-item :global(.dropdown) :global(.dropdown-trigger) {
    width: 100%;
    box-sizing: border-box;
    justify-content: space-between;
    padding: 0.45rem 0.65rem;
    font-size: 0.8rem;
  }
  .filter-item :global(.dropdown) :global(.dropdown-trigger) :global(span) {
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .filter-label { font-size: 0.6rem; font-weight: 600; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.03em; }
  /* Buttons match the control height (same vertical padding as the triggers). */
  .btn-filter { padding: 0.45rem 0.9rem; background: var(--accent-blue); color: #fff; border: none; border-radius: var(--radius-sm); font-size: 0.78rem; font-weight: 500; cursor: pointer; align-self: flex-end; }
  .btn-filter:hover { opacity: 0.9; }
  /* Bordered buttons: subtract the 1px border so total height matches .btn-filter. */
  .btn-clear { padding: calc(0.45rem - 1px) 0.8rem; background: none; color: var(--accent-red); border: 1px solid var(--accent-red); border-radius: var(--radius-sm); font-size: 0.78rem; cursor: pointer; align-self: flex-end; }
  .btn-clear:hover { background: var(--tag-red-bg); }
  .btn-export { padding: calc(0.45rem - 1px) 0.8rem; background: none; color: var(--accent-green); border: 1px solid var(--accent-green); border-radius: var(--radius-sm); font-size: 0.78rem; font-weight: 500; cursor: pointer; align-self: flex-end; margin-left: auto; }
  .btn-export:hover:not(:disabled) { background: var(--tag-green-bg); }
  .btn-export:disabled { opacity: 0.45; cursor: not-allowed; }

  /* --- Alerts & States --- */
  .alert-error { background: var(--tag-red-bg); color: var(--accent-red); padding: 0.35rem 0.6rem; border-radius: var(--radius-sm); font-size: 0.75rem; margin-bottom: 0.5rem; display: flex; align-items: center; justify-content: space-between; }
  .alert-error button { background: none; border: none; color: inherit; cursor: pointer; font-size: 1rem; }
  .state-msg { text-align: center; padding: 2rem; color: var(--text-secondary); font-size: 0.85rem; }
  .spinner { width: 18px; height: 18px; border: 2px solid var(--border-default); border-top-color: var(--accent-blue); border-radius: 50%; animation: spin 0.6s linear infinite; margin: 0 auto 0.5rem; }
  @keyframes spin { to { transform: rotate(360deg); } }

  /* --- Split View --- */
  .split-view { display: grid; grid-template-columns: 1fr 1fr; gap: 1.25rem; }
  .split-col { min-width: 0; display: flex; flex-direction: column; }
  .split-header { display: flex; align-items: center; justify-content: space-between; padding: 0.5rem 0.75rem; border-radius: var(--radius-md); margin-bottom: 0.75rem; }
  .split-header h3 { font-size: 0.9rem; font-weight: 600; color: var(--text-primary); margin: 0; }
  .split-header.expense { background: rgba(239, 68, 68, 0.06); border: 1px solid rgba(239, 68, 68, 0.15); }
  .split-header.income { background: rgba(34, 197, 94, 0.06); border: 1px solid rgba(34, 197, 94, 0.15); }
  .split-total { font-size: 0.9rem; font-weight: 700; }
  .split-header.expense .split-total { color: var(--accent-red); }
  .split-header.income .split-total { color: var(--accent-green); }

  /* Card Grid */
  .split-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr)); gap: 0.5rem; margin-bottom: 0.75rem; }

  .month-toggle { display: flex; align-items: center; gap: 0.5rem; width: 100%; background: none; border: none; padding: 0.4rem 0.5rem; cursor: pointer; border-bottom: 1px solid var(--border-subtle); margin-bottom: 0.5rem; }
  .month-toggle:hover { background: var(--bg-hover); border-radius: var(--radius-sm); }
  .month-chevron { font-size: 0.7rem; color: var(--text-muted); width: 0.8rem; }
  .month-label { font-size: 0.82rem; font-weight: 600; color: var(--text-primary); }
  .month-total { margin-left: auto; font-size: 0.78rem; font-weight: 600; }
  .month-total.expense { color: var(--accent-red); }
  .month-total.income { color: var(--accent-green); }

  .tx-visual { display:none; }
  .tx-card {
    display: flex; flex-direction: column; gap: 0.3rem;
    padding: 0.7rem 0.8rem; background: var(--bg-card); border: 1px solid var(--border-default);
    border-radius: var(--radius-md); cursor: pointer; text-align: left; transition: border-color 0.15s, background 0.15s;
  }
  .tx-card:hover { border-color: var(--accent-purple); background: var(--bg-elevated); }
  .tx-card.card-gasto { border-top: 2px solid var(--accent-red); }
  .tx-card.card-ingreso { border-top: 2px solid var(--accent-green); }

  .card-name { font-size: 0.82rem; font-weight: 600; color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .card-amount { font-size: 0.9rem; font-weight: 700; }
  .amount-red { color: var(--accent-red); }
  .amount-green { color: var(--accent-green); }
  /* Truncate the category/account label so it never overflows the (now narrower,
     2-per-row) card on phones. nowrap + hidden on the flex line clips the text
     node after the dot; the dot stays fixed via flex-shrink:0. */
  .card-meta { font-size: 0.68rem; color: var(--text-secondary); display: flex; align-items: center; gap: 0.3rem; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .meta-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
  .meta-dot.expense { background: var(--accent-red); }
  .meta-dot.income { background: var(--accent-green); }
  .meta-dot.account { background: var(--accent-blue); }
  .card-date { font-size: 0.65rem; color: var(--text-muted); margin-top: 0.1rem; }

  /* --- Detail Popup --- */
  .modal-detail { max-width: 400px; }
  .detail-body { padding: 1rem; }
  .detail-amount { font-size: 1.4rem; font-weight: 700; text-align: center; margin-bottom: 1rem; }
  .detail-props { display: flex; flex-direction: column; gap: 0.5rem; }
  .detail-prop { display: flex; justify-content: space-between; align-items: center; padding: 0.3rem 0; border-bottom: 1px solid var(--border-subtle); }
  .detail-prop:last-child { border-bottom: none; }
  .prop-label { font-size: 0.75rem; color: var(--text-muted); }
  .prop-value { font-size: 0.8rem; font-weight: 500; color: var(--text-primary); }
  .modal-footer-actions { display: flex; gap: 0.5rem; padding: 0.75rem 1rem; border-top: 1px solid var(--border-subtle); }
  .btn-edit { flex: 1; padding: 0.4rem 0.6rem; background: var(--bg-elevated); color: var(--text-primary); border: 1px solid var(--border-default); border-radius: var(--radius-sm); font-size: 0.78rem; font-weight: 500; cursor: pointer; text-align: center; }
  .btn-edit:hover { background: var(--bg-hover); }
  .btn-delete { flex: 1; padding: 0.4rem 0.6rem; background: var(--tag-red-bg); color: var(--accent-red); border: 1px solid transparent; border-radius: var(--radius-sm); font-size: 0.78rem; font-weight: 500; cursor: pointer; text-align: center; }
  .btn-delete:hover { background: var(--accent-red); color: #fff; }

  /* --- Table View --- */
  .data-table { width: 100%; border-collapse: collapse; font-size: 0.8rem; margin-bottom: 0.75rem; }
  /* On phones the wide table becomes stacked cards via the shared
     `responsive-cards` pattern (shared.css) — no horizontal scroll. */
  .data-table th { text-align: left; font-size: 0.65rem; font-weight: 600; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.04em; padding: 0.4rem 0.5rem; border-bottom: 1px solid var(--border-default); }
  .data-table td { padding: 0.35rem 0.5rem; border-bottom: 1px solid var(--border-subtle); color: var(--text-primary); vertical-align: middle; }
  .data-table tr:hover td { background: var(--bg-elevated); }
  .clickable-row { cursor: pointer; }
  .text-right { text-align: right; }
  .col-date { font-size: 0.7rem; color: var(--text-muted); white-space: nowrap; }
  .col-name { font-weight: 500; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .col-account { font-size: 0.75rem; color: var(--text-secondary); }
  .col-actions { white-space: nowrap; }
  .income { color: var(--accent-green); font-weight: 600; }
  .expense { color: var(--accent-red); font-weight: 600; }

  .tag { padding: 0.1rem 0.3rem; border-radius: var(--radius-full); font-size: 0.6rem; font-weight: 600; white-space: nowrap; display: inline-block; }
  .tag-blue { background: var(--tag-blue-bg); color: var(--accent-blue); }
  .tag-green { background: var(--tag-green-bg); color: var(--accent-green); }
  .tag-red { background: var(--tag-red-bg); color: var(--accent-red); }
  .tag-amber { background: var(--tag-orange-bg); color: var(--accent-orange); }

  /* P4.1 richer-model form controls */
  .details-toggle { align-self: flex-start; background: none; border: none; color: var(--accent-blue); font-size: 0.72rem; font-weight: 500; cursor: pointer; padding: 0.15rem 0; margin-top: 0.2rem; }
  .details-section { border-top: 1px solid var(--border-default); padding-top: 0.7rem; margin-top: 0.2rem; display: flex; flex-direction: column; gap: 0.6rem; }
  .field .opt { text-transform: none; letter-spacing: 0; color: var(--text-muted); font-weight: 400; }
  .check-field { display: flex; align-items: center; gap: 0.4rem; font-size: 0.78rem; color: var(--text-secondary); cursor: pointer; }
  .check-field input { width: auto; margin: 0; cursor: pointer; }

  /* Tag chip input (form) + read-only chips (detail) */
  .tag-input { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem; background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 0.35rem 0.4rem; }
  .tag-input input { flex: 1; min-width: 90px; border: none; background: transparent; padding: 0.15rem; outline: none; color: var(--text-primary); font-size: 0.8rem; }
  .tag-chips { display: flex; flex-wrap: wrap; gap: 0.3rem; }
  .tag-chip { display: inline-flex; align-items: center; gap: 0.25rem; background: var(--tag-blue-bg); color: var(--accent-blue); font-size: 0.7rem; font-weight: 500; padding: 0.1rem 0.45rem; border-radius: var(--radius-full); }
  .tag-chip-x { background: none; border: none; color: inherit; cursor: pointer; font-size: 0.85rem; line-height: 1; padding: 0; opacity: 0.7; }
  .tag-chip-x:hover { opacity: 1; }

  /* Audit history (detail panel, P4.1 Phase 3) */
  .audit-toggle { background: none; border: none; color: var(--accent-blue); font-size: 0.72rem; font-weight: 500; cursor: pointer; padding: 0.4rem 0 0.2rem; }
  .audit-list { display: flex; flex-direction: column; gap: 0.5rem; margin-top: 0.3rem; max-height: 220px; overflow-y: auto; }
  .audit-empty { font-size: 0.72rem; color: var(--text-muted); padding: 0.3rem 0; }
  .audit-row { border-left: 2px solid var(--border-default); padding: 0.15rem 0 0.15rem 0.55rem; }
  .audit-head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
  .audit-action { font-size: 0.62rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.03em; padding: 0.05rem 0.35rem; border-radius: var(--radius-full); }
  .audit-created { background: var(--tag-green-bg); color: var(--accent-green); }
  .audit-updated { background: var(--tag-blue-bg); color: var(--accent-blue); }
  .audit-deleted { background: var(--tag-red-bg); color: var(--accent-red); }
  .audit-date { font-size: 0.65rem; color: var(--text-muted); }
  .audit-changes { list-style: none; margin: 0.2rem 0 0; padding: 0; display: flex; flex-direction: column; gap: 0.1rem; }
  .audit-changes li { font-size: 0.68rem; color: var(--text-secondary); }
  .audit-field { color: var(--text-muted); }
  .audit-from { text-decoration: line-through; opacity: 0.7; }
  .audit-arrow { color: var(--text-muted); margin: 0 0.15rem; }
  .audit-to { color: var(--text-primary); font-weight: 500; }

  .btn-action { background: none; border: none; font-size: 0.75rem; color: var(--text-muted); cursor: pointer; padding: 0.15rem 0.3rem; border-radius: var(--radius-sm); }
  .btn-action:hover { background: var(--bg-hover); color: var(--text-primary); }
  .btn-action.danger:hover { color: var(--accent-red); background: var(--tag-red-bg); }

  /* --- Pagination --- */
  .pagination { display: flex; align-items: center; justify-content: center; gap: 0.75rem; margin-top: 0.75rem; padding: 0.5rem 0; }
  .page-info { font-size: 0.75rem; color: var(--text-muted); }
  .btn-page { padding: 0.25rem 0.5rem; background: var(--bg-elevated); color: var(--text-secondary); border: 1px solid var(--border-default); border-radius: var(--radius-sm); font-size: 0.7rem; cursor: pointer; }
  .btn-page:disabled { opacity: 0.4; cursor: not-allowed; }
  .btn-page:hover:not(:disabled) { background: var(--bg-hover); }

  /* --- Modals --- */
  .overlay { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.6); display: flex; align-items: center; justify-content: center; padding: 1rem; z-index: 1000; }
  .modal { background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-lg); padding: 1rem; width: 100%; max-width: 460px; max-height: 90vh; overflow-y: auto; }
  .modal-sm { max-width: 360px; }
  .modal-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.75rem; }
  .modal-header h2 { font-size: 1rem; font-weight: 600; color: var(--text-primary); margin: 0; }
  .close-btn { background: none; border: none; font-size: 1.25rem; color: var(--text-muted); cursor: pointer; }

  .form-alert { background: var(--tag-red-bg); color: var(--accent-red); padding: 0.35rem 0.6rem; border-radius: var(--radius-sm); font-size: 0.75rem; margin-bottom: 0.5rem; }
  .field { margin-bottom: 0.6rem; }
  .field label { display: block; font-size: 0.7rem; font-weight: 500; color: var(--text-secondary); margin-bottom: 0.15rem; }
  .field input.invalid, .field select.invalid { border-color: var(--accent-red); }
  .field-err { display: block; font-size: 0.6rem; color: var(--accent-red); margin-top: 0.1rem; }
  .field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; }
  .form-buttons { display: flex; gap: 0.4rem; justify-content: flex-end; margin-top: 0.75rem; }
  .btn-cancel { padding: 0.3rem 0.6rem; background: var(--bg-elevated); color: var(--text-secondary); border: 1px solid var(--border-default); border-radius: var(--radius-sm); font-size: 0.75rem; cursor: pointer; }
  .btn-submit { padding: 0.3rem 0.6rem; background: var(--accent-blue); color: #fff; border: none; border-radius: var(--radius-sm); font-size: 0.75rem; font-weight: 500; cursor: pointer; }
  .btn-danger-solid { padding: 0.3rem 0.6rem; background: var(--accent-red); color: #fff; border: none; border-radius: var(--radius-sm); font-size: 0.75rem; font-weight: 500; cursor: pointer; }
  .confirm-text { font-size: 0.85rem; color: var(--text-secondary); margin-bottom: 0.75rem; }

  /* --- Split editor modal --- */
  .split-body { padding: 1rem 1.25rem; display: flex; flex-direction: column; gap: 0.5rem; max-height: 60vh; overflow-y: auto; }
  .split-total { font-size: 0.82rem; color: var(--text-secondary); margin: 0; }
  .split-row { display: flex; gap: 0.4rem; align-items: center; }
  .split-row select { flex: 1.2; min-width: 0; }
  .split-row .split-amount { flex: 0.8; min-width: 0; }
  .split-row .split-note { flex: 1; min-width: 0; }
  .split-remove { background: none; border: none; color: var(--text-muted); font-size: 1.1rem; line-height: 1; cursor: pointer; padding: 0 0.3rem; border-radius: var(--radius-sm); transition: color var(--transition-fast); }
  .split-remove:hover { color: var(--accent-red); }
  .split-add { align-self: flex-start; font-size: 0.75rem; color: var(--accent-blue); background: var(--tag-blue-bg); border: none; border-radius: var(--radius-sm); padding: 0.25rem 0.55rem; cursor: pointer; transition: transform var(--transition-fast); }
  .split-add:active { transform: scale(0.97); }
  .split-summary { font-size: 0.82rem; margin-top: 0.25rem; padding: 0.4rem 0.6rem; border-radius: var(--radius-sm); }
  .split-summary.ok { background: var(--color-success-subtle); color: var(--accent-green); }
  .split-summary.bad { background: var(--tag-orange-bg); color: var(--accent-orange); }
  .split-actions { display: flex; align-items: center; justify-content: space-between; }
  .split-actions-right { display: flex; gap: 0.5rem; }

  /* --- Responsive --- */
  @media (max-width: 768px) {
    .split-view { grid-template-columns: 1fr; }
    /* Stacked filters: each control and button spans the full width so the
       column reads as one clean group (the fixed 150px width + right-aligned
       buttons were what broke the mobile layout). */
    .filters-bar { flex-direction: column; align-items: stretch; }
    .filter-item { flex: 1 1 auto; width: 100%; }
    .btn-filter, .btn-clear, .btn-export { align-self: stretch; width: 100%; margin-left: 0; }
    /* Two cards per row on phones so the transaction gallery uses the full
       width instead of one tall card per row with empty space on the right. */
    .split-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .field-row { grid-template-columns: 1fr; }
    .split-row { flex-wrap: wrap; }
  }
  /* Header stacks (title above actions) so the action row never crowds the
     title next to the fixed hamburger. */
  @media (max-width: 640px) {
    .page-header { flex-direction: column; align-items: stretch; gap: 0.6rem; }
    .header-actions { justify-content: flex-start; }
  }
  @media (prefers-reduced-motion: reduce) {
    .split-add:active { transform: none; }
  }
</style>
