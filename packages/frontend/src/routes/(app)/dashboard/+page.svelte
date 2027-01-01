<script lang="ts">
  import { display } from '#lib/stores/displayCurrency.ts';
  import DisplayCurrency from '#lib/components/DisplayCurrency.svelte';
  import { formatPercentage } from '#lib/utils/format.ts';
  import { listAlerts, type AlertData } from '#lib/api/alerts.ts';
  import { getAlertTitle, getAlertMessage } from '#lib/utils/alert-copy.ts';
  let dashboardAlerts = $state<AlertData[]>([]);
  import { accountSummary, allTransactions, inBaseCurrency } from "#lib/utils/financial-data.ts";
  import { getViewCharts } from '#lib/themes/view-actions.ts';
  import { dashboardCategories, transactionDate } from '#lib/utils/dashboard-period.ts';
  const viewCharts=getViewCharts();
  import { dashboardCashFlow } from '#lib/utils/dashboard-cash-flow.ts';
  import type { BudgetWithProgress } from '@homeledger/shared';
  import CashFlowChart from '#lib/components/CashFlowChart.svelte';
  let showForecast = $state(true);
  let showPrevious = $state(false);
  const axisMoney=(value:number)=>viewCharts?new Intl.NumberFormat(getIntlTag($preferences.locale),{style:'currency',currency:$display.code,currencyDisplay:'narrowSymbol',minimumFractionDigits:0,maximumFractionDigits:2}).format(value):formatCurrency(value,$display.code);
  const chartMoney=(value:number)=>axisMoney($display.convert(value));
  import { onMount } from 'svelte';
  import { apiGet, apiPost, apiPut, apiDelete } from '#lib/api/client.ts';
  import { createTransfer } from '#lib/api/transfers.ts';
  import { createGoal, type GoalType } from '#lib/api/goals.ts';
  import { uploadAttachment, downloadAttachment as apiDownloadAttachment } from '#lib/api/attachments.ts';
  import { formatCurrency, formatDateShort, formatDaysRemaining, toDatetimeLocal } from '#lib/utils/format.ts';
  import DoughnutChart from '#lib/components/DoughnutChart.svelte';
  import Dropdown from '#lib/components/Dropdown.svelte';
  import DatePicker from '#lib/components/DatePicker.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { t } from '#lib/i18n/index.ts';
  import { enumLabel } from '#lib/i18n/labels.ts';
  import { modalPanel, scrim } from '#lib/motion/index.ts';
  import { getIntlTag } from '#lib/i18n/registry.ts';
  import { preferences } from '#lib/stores/preferences.ts';
  import ThemeToggle from '#lib/components/ThemeToggle.svelte';
  import { userProfile } from '#lib/stores/user.ts';

  import SubscriptionEnd from '#lib/components/SubscriptionEnd.svelte';
  import { localDateString } from '#lib/utils/format.ts';
  import type { AccountData, DashboardData, Transaction, SubscriptionCalendar, Goal, Category, TransferData } from '#lib/types/dashboard.ts';

  // ─── State ───
  let loading = $state(true);
  let dashboard: DashboardData | null = $state(null);
  let accounts: AccountData[] = $state([]);
  let transactions: Transaction[] = $state([]);
  let calendar: SubscriptionCalendar[] = $state([]);
  let goals: Goal[] = $state([]);
  let categories: Category[] = $state([]);
  let transfers: TransferData[] = $state([]);
  let budgetOverview: BudgetWithProgress | null = $state(null);

  // Quick Transaction Modal
  let showQuickModal = $state(false);
  let quickType: 'Gasto' | 'Ingreso' = $state('Gasto');
  let quickName = $state('');
  let quickAmount = $state('');
  let quickAccountId = $state<number | null>(null);
  let quickCategoryId = $state<number | null>(null);
  let quickSubmitting = $state(false);
  let quickError = $state<string | null>(null);
  let quickSuccess = $state(false);

  // Edit Transaction Modal
  let showEditTxModal = $state(false);
  let editTx = $state<Transaction | null>(null);
  let editTxName = $state('');
  let editTxAmount = $state('');
  let editTxDate = $state('');
  let editTxAccountId = $state<number | null>(null);
  let editTxCategoryId = $state<number | null>(null);
  let editTxType = $state<'Gasto' | 'Ingreso'>('Gasto');
  let editTxSubmitting = $state(false);
  let editTxError = $state<string | null>(null);

  // Edit Transfer Modal
  let showEditTfModal = $state(false);
  let editTf = $state<TransferData | null>(null);
  let editTfName = $state('');
  let editTfAmount = $state('');
  let editTfDate = $state('');
  let editTfSourceId = $state<number | null>(null);
  let editTfDestId = $state<number | null>(null);
  let editTfSubmitting = $state(false);
  let editTfError = $state<string | null>(null);

  // Attachment Modal
  let showAttachModal = $state(false);
  let attachFile = $state<File | null>(null);
  // Single "associate to" control: pick a target TYPE, then one id — so the user
  // can never select a transaction AND a transfer at the same time.
  let attachTargetType = $state<'transaction' | 'transfer'>('transaction');
  let attachTargetId = $state<number | null>(null);
  let attachSubmitting = $state(false);
  let attachError = $state<string | null>(null);
  let attachSuccess = $state(false);

  // Quick Transfer Modal
  let showTransferModal = $state(false);
  let tfName = $state('');
  let tfAmount = $state('');
  let tfSourceId = $state<number | null>(null);
  let tfDestId = $state<number | null>(null);
  let tfSubmitting = $state(false);
  let tfError = $state<string | null>(null);
  let tfSuccess = $state(false);

  // Quick Goal Modal
  let showGoalModal = $state(false);
  let goalName = $state('');
  let goalTarget = $state('');
  let goalType = $state<GoalType>('Lista de Deseos');
  let goalSubmitting = $state(false);
  let goalError = $state<string | null>(null);
  let goalSuccess = $state(false);

  // Attachments in edit modals
  interface Attachment { id: number; originalName: string | null; filename: string; mimeType: string; size: number; }
  let editTxAttachments = $state<Attachment[]>([]);
  let editTfAttachments = $state<Attachment[]>([]);

  // Subscription edit popup
  let showSubEdit = $state(false);
  let editSubId = $state<number | null>(null);
  let editSubName = $state('');
  let editSubAmount = $state('');
  let editSubCycle = $state('Mensual');
  let editSubAccountId = $state<number | null>(null);
  let editSubCategoryId = $state<number | null>(null);
  let editSubEnd = $state('');
  let editSubStart = $state('');
  let editSubDate = $state('');
  let editSubAutoCharge = $state(false);
  let editSubSubmitting = $state(false);
  let editSubError = $state<string | null>(null);
  let subDeleting = $state(false);

  // Period filter — independent for each card
  let chartPeriod: 'today' | 'week' | 'month' = $state('month');
  let donutPeriod: 'today' | 'week' | 'month' = $state('month');
  const currentMonth = localDateString().slice(0,7);
  let month = $state(currentMonth);
  const historical = $derived(month !== currentMonth);
  const reference = $derived(historical ? new Date(Number(month.slice(0,4)), Number(month.slice(5)), 0, 12) : new Date());
  const previous = $derived(new Date(reference.getFullYear(), reference.getMonth(), 0, 12));
  function selectMonth(value: string) {
    if (value > currentMonth) return;
    month = value;
    chartPeriod = 'month';
    donutPeriod = 'month';
  }
  function shiftMonth(delta: number) {
    selectMonth(localDateString(new Date(reference.getFullYear(), reference.getMonth()+delta, 1)).slice(0,7));
  }
  const periodOptions = [
    { value: 'today', label: $t('dashboard.period_today') },
    { value: 'week', label: $t('dashboard.period_week') },
    { value: 'month', label: $t('dashboard.period_month') },
  ];

  // ─── Derived ───
  let creditAccounts = $derived(accounts.filter(a => a.type === 'Crédito'));
  let balances = $derived(accountSummary(accounts));
  let totalBalance = $derived(balances.equity);
  let upcomingPayments = $derived([...calendar].sort((a, b) => a.daysRemaining - b.daysRemaining || a.id - b.id).slice(0, 4));
  // Use the chart's actuals cutoff even when the selected chart period changes.
  const converted = $derived(inBaseCurrency(transactions, accounts));
  const flow = $derived(dashboardCashFlow(converted, historical ? [] : inBaseCurrency(calendar, accounts).map(sub => ({ ...sub, type: categories.find(c => c.id === sub.categoryId)?.type === 'Ingreso' ? 'Ingreso' : 'Gasto' })), chartPeriod, reference));
  let transactionsReady = $state(false);
  const monthActuals = $derived(chartPeriod === 'month' ? flow : dashboardCashFlow(converted, [], 'month', reference));
  let totalIncome = $derived.by(() => transactionsReady ? monthActuals.totalIncome : historical ? 0 : dashboard?.monthlySummary?.totalIncome ?? 0);
  let totalExpenses = $derived.by(() => transactionsReady ? monthActuals.totalExpenses : historical ? 0 : dashboard?.monthlySummary?.totalExpenses ?? 0);
  let savings = $derived(totalIncome - totalExpenses);
  let activeGoals = $derived(goals.filter(g => g.status === 'Activa'));

  // Use the same monthly overview as Budgets: actual spending is counted once.
  let budgetTotalAllocated = $derived.by(() => budgetOverview?.totalAllocated ?? 0);
  let budgetAvailable = $derived.by(() => budgetTotalAllocated + [...(budgetOverview?.categories ?? []), ...(budgetOverview?.tags ?? [])].reduce((sum, row) => sum + row.rollover, 0));
  let budgetRemaining = $derived.by(() => budgetAvailable - (budgetOverview?.totalSpent ?? 0));
  let budgetPct = $derived.by(() => budgetAvailable > 0 ? Math.round(budgetRemaining / budgetAvailable * 100) : 0);
  let budgetCategories = $derived.by(() => (budgetOverview?.categories ?? []).filter(row => categories.find(c => c.id === row.categoryId)?.type !== 'Ingreso' && (row.allocated !== 0 || row.spent !== 0 || row.rollover !== 0)).sort((a, b) => b.spent - a.spent));

  const comparison = $derived(dashboardCashFlow(converted, [], 'month', previous));
  const prevMonthIncome = $derived(comparison.totalIncome);
  const prevMonthExpenses = $derived(comparison.totalExpenses);
  let incomeChange = $derived.by(() => {
    if (prevMonthIncome === 0) return totalIncome > 0 ? 100 : 0;
    return Math.round(((totalIncome - prevMonthIncome) / prevMonthIncome) * 100);
  });
  let expenseChange = $derived.by(() => {
    if (prevMonthExpenses === 0) return totalExpenses > 0 ? 100 : 0;
    return Math.round(((totalExpenses - prevMonthExpenses) / prevMonthExpenses) * 100);
  });

  let filteredCategories = $derived(
    categories.filter(c => {
      const catType = c.type ?? 'Ambos';
      if (catType === 'Ambos') return true;
      return catType === quickType;
    })
  );

  // Category colors for donut
  const catColors = viewCharts?.categoryColors ?? ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#64748b'];

  // Generate chart labels based on period
  let chartLabels = $derived.by(() => {
    const now = reference;

    const days: string[] = [];

    if (chartPeriod === 'today') {
      // Show hours
      for (let h = 0; h <= now.getHours(); h++) {
        days.push(`${h}:00`);
      }
    } else if (chartPeriod === 'week') {
      // Weekday names follow the active language (2024-01-01 is a Monday).
      const dayFmt = new Intl.DateTimeFormat(getIntlTag($preferences.locale), { weekday: 'short' });
      const dayNames = Array.from({ length: 7 }, (_, d) => {
        const s = dayFmt.format(new Date(2024, 0, 1 + d));
        return s.charAt(0).toUpperCase() + s.slice(1);
      });
      const day = now.getDay() === 0 ? 6 : now.getDay() - 1;
      for (let i = 0; i <= day; i++) {
        days.push(dayNames[i] ?? '');
      }
    } else {
      for (let i = 1; i <= new Date(now.getFullYear(),now.getMonth()+1,0).getDate(); i++) {
        days.push(String(i).padStart(2,'0'));
      }
    }
    return days;
  });

  // Chart data filtered by period
  let periodIncome = $derived(flow.totalIncome);
  let periodExpenses = $derived(flow.totalExpenses);
  const flowDatasets = $derived([
    { label: $t('dashboard.income'), data: flow.income.map(v=>v==null ? null : $display.convert(v)), borderColor: '#28bfa7' },
    { label: $t('dashboard.expenses'), data: flow.expenses.map(v=>v==null ? null : $display.convert(v)), borderColor: '#ff6068' },
    ...(!historical && chartPeriod === 'month' && showForecast ? [
      { label: `${$t('dashboard.income')} · ${$t('dashboard.forecast')}`, data: flow.forecastIncome.map(v=>v==null ? null : $display.convert(v)), borderColor: '#28bfa7', borderDash: [3, 5] },
      { label: `${$t('dashboard.expenses')} · ${$t('dashboard.forecast')}`, data: flow.forecastExpenses.map(v=>v==null ? null : $display.convert(v)), borderColor: '#ff6068', borderDash: [3, 5] },
    ] : []),
    ...(chartPeriod === 'month' && showPrevious ? [
      { label: `${$t('dashboard.income')} · ${$t('dashboard.previous_month')}`, data: flow.previousIncome.map(v=>v==null ? null : $display.convert(v)), borderColor: '#28bfa780', borderDash: [8, 4] },
      { label: `${$t('dashboard.expenses')} · ${$t('dashboard.previous_month')}`, data: flow.previousExpenses.map(v=>v==null ? null : $display.convert(v)), borderColor: '#ff606880', borderDash: [8, 4] },
    ] : []),
  ]);


  // Category data filtered by donut period
  const periodCatData = $derived.by(() => {
    const today = new Date(reference);
    today.setHours(23, 59, 59, 999);
    return dashboardCategories(converted.filter(row => transactionDate(row.date) <= today),
      donutPeriod, $t('dashboard.other_category'), today);
  });

  // ─── Helpers ───
  function getAccountBalance(account: AccountData): number {
    return account.calculatedBalance ?? account.balance ?? account.initialBalance;
  }

  function getTypeIcon(type: string): string {
    const map: Record<string, string> = { 'Débito': '🏦', 'Crédito': '💳', 'Inversión': '📈', 'Vales': '🎫', 'Efectivo': '💵' };
    return map[type] ?? '🏦';
  }

  function getGreeting(): string {
    const h = new Date().getHours();
    if (h < 12) return $t('dashboard.greeting.morning');
    if (h < 18) return $t('dashboard.greeting.afternoon');
    return $t('dashboard.greeting.evening');
  }



  // ─── Quick Transaction Modal ───
  function openQuickModal(type: 'Gasto' | 'Ingreso') {
    quickType = type;
    quickName = '';
    quickAmount = '';
    quickAccountId = accounts.length > 0 ? accounts[0].id : null;
    const matching = categories.filter(c => (c.type ?? 'Ambos') === 'Ambos' || c.type === type);
    quickCategoryId = matching.length > 0 ? matching[0].id : null;
    quickError = null;
    quickSuccess = false;
    showQuickModal = true;
  }

  function closeQuickModal() { showQuickModal = false; }

  async function submitQuickTransaction() {
    if (!quickName.trim() || !quickAmount || !quickAccountId || !quickCategoryId) {
      quickError = $t('dashboard.fill_all_fields');
      return;
    }
    const amount = parseFloat(quickAmount);
    if (isNaN(amount) || amount <= 0) { quickError = $t('dashboard.invalid_amount'); return; }
    quickSubmitting = true;
    quickError = null;
    try {
      await apiPost('/transactions', { name: quickName.trim(), amount, accountId: quickAccountId, categoryId: quickCategoryId, type: quickType, date: new Date().toISOString() });
      quickSuccess = true;
      setTimeout(() => { closeQuickModal(); loadAll(); }, 600);
    } catch (e: unknown) { quickError = e instanceof Error ? e.message : 'Error'; }
    finally { quickSubmitting = false; }
  }

  // ─── Quick Transfer Modal ───
  function openTransferModal() {
    const usable = accounts;
    tfName = '';
    tfAmount = '';
    tfSourceId = usable.length > 0 ? usable[0].id : null;
    tfDestId = usable.length > 1 ? usable[1].id : null;
    tfError = null;
    tfSuccess = false;
    showTransferModal = true;
  }
  function closeTransferModal() { showTransferModal = false; }

  async function submitQuickTransfer() {
    const amount = parseFloat(tfAmount);
    if (!tfName.trim() || !amount || amount <= 0 || !tfSourceId || !tfDestId) {
      tfError = $t('dashboard.fill_all_fields');
      return;
    }
    if (tfSourceId === tfDestId) {
      tfError = $t('transfers.must_differ');
      return;
    }
    tfSubmitting = true;
    tfError = null;
    try {
      await createTransfer({
        name: tfName.trim(),
        amount: Math.round(amount * 100) / 100,
        sourceAccountId: tfSourceId,
        destinationAccountId: tfDestId,
        date: new Date().toISOString(),
      });
      tfSuccess = true;
      setTimeout(() => { closeTransferModal(); loadAll(); }, 600);
    } catch (e: unknown) { tfError = e instanceof Error ? e.message : 'Error'; }
    finally { tfSubmitting = false; }
  }

  // ─── Quick Goal Modal ───
  function openGoalModal() {
    goalName = '';
    goalTarget = '';
    goalType = 'Lista de Deseos';
    goalError = null;
    goalSuccess = false;
    showGoalModal = true;
  }
  function closeGoalModal() { showGoalModal = false; }

  async function submitQuickGoal() {
    const target = parseFloat(goalTarget);
    if (!goalName.trim() || !target || target <= 0) {
      goalError = $t('dashboard.fill_all_fields');
      return;
    }
    goalSubmitting = true;
    goalError = null;
    try {
      await createGoal({ name: goalName.trim(), targetAmount: Math.round(target * 100) / 100, type: goalType });
      goalSuccess = true;
      setTimeout(() => { closeGoalModal(); loadAll(); }, 600);
    } catch (e: unknown) { goalError = e instanceof Error ? e.message : 'Error'; }
    finally { goalSubmitting = false; }
  }

  // ─── Edit Transaction from Dashboard ───
  function openEditTx(tx: Transaction) {
    editTx = tx;
    editTxName = tx.name;
    editTxAmount = String(tx.amount);
    editTxDate = toDatetimeLocal(tx.date);
    editTxAccountId = tx.accountId ?? null;
    editTxCategoryId = tx.categoryId ?? null;
    editTxType = (tx.type as 'Gasto' | 'Ingreso');
    editTxError = null;
    editTxAttachments = [];
    showEditTxModal = true;
    // Load attachments
    apiGet<Attachment[]>('/attachments', { transactionId: tx.id }).then(res => {
      editTxAttachments = Array.isArray(res) ? res : (res as any).data ?? (res as any) ?? [];
    }).catch(() => {});
  }

  function closeEditTxModal() { showEditTxModal = false; editTx = null; }

  async function submitEditTx() {
    if (!editTx || !editTxName.trim() || !editTxAmount || !editTxAccountId || !editTxCategoryId) {
      editTxError = $t('dashboard.fill_all_fields'); return;
    }
    editTxSubmitting = true; editTxError = null;
    try {
      await apiPut(`/transactions/${editTx.id}`, {
        name: editTxName.trim(), amount: parseFloat(editTxAmount), type: editTxType,
        accountId: editTxAccountId, categoryId: editTxCategoryId, date: new Date(editTxDate).toISOString(),
      });
      closeEditTxModal(); loadAll();
    } catch (e: unknown) { editTxError = e instanceof Error ? e.message : 'Error'; }
    finally { editTxSubmitting = false; }
  }

  async function deleteEditTx() {
    if (!editTx) return;
    editTxSubmitting = true;
    try { await apiDelete(`/transactions/${editTx.id}`); closeEditTxModal(); loadAll(); }
    catch (e: unknown) { editTxError = e instanceof Error ? e.message : 'Error'; }
    finally { editTxSubmitting = false; }
  }

  // ─── Edit Transfer from Dashboard ───
  function openEditTf(tf: TransferData) {
    editTf = tf;
    editTfName = tf.name;
    editTfAmount = String(tf.amount);
    editTfDate = toDatetimeLocal(tf.date);
    editTfSourceId = tf.sourceAccountId;
    editTfDestId = tf.destinationAccountId;
    editTfError = null;
    editTfAttachments = [];
    showEditTfModal = true;
    // Load attachments
    apiGet<Attachment[]>('/attachments', { transferId: tf.id }).then(res => {
      editTfAttachments = Array.isArray(res) ? res : (res as any).data ?? (res as any) ?? [];
    }).catch(() => {});
  }

  function closeEditTfModal() { showEditTfModal = false; editTf = null; }

  async function submitEditTf() {
    if (!editTf || !editTfName.trim() || !editTfAmount || !editTfSourceId || !editTfDestId) {
      editTfError = $t('dashboard.fill_all_fields'); return;
    }
    if (editTfSourceId === editTfDestId) { editTfError = $t('dashboard.accounts_must_differ'); return; }
    editTfSubmitting = true; editTfError = null;
    try {
      await apiPut(`/transfers/${editTf.id}`, {
        name: editTfName.trim(), amount: parseFloat(editTfAmount),
        sourceAccountId: editTfSourceId, destinationAccountId: editTfDestId, date: new Date(editTfDate).toISOString(),
      });
      closeEditTfModal(); loadAll();
    } catch (e: unknown) { editTfError = e instanceof Error ? e.message : 'Error'; }
    finally { editTfSubmitting = false; }
  }

  async function deleteEditTf() {
    if (!editTf) return;
    editTfSubmitting = true;
    try { await apiDelete(`/transfers/${editTf.id}`); closeEditTfModal(); loadAll(); }
    catch (e: unknown) { editTfError = e instanceof Error ? e.message : 'Error'; }
    finally { editTfSubmitting = false; }
  }

  // ─── Attachment Modal ───
  function openAttachModal() {
    attachFile = null;
    // Default to whichever target type has data; don't preselect a specific row
    // (avoids silently attaching to the wrong item).
    attachTargetType = transactions.length > 0 || transfers.length === 0 ? 'transaction' : 'transfer';
    attachTargetId = null;
    attachError = null;
    attachSuccess = false;
    showAttachModal = true;
  }

  // Switching the target type clears the selected id so the two can never mix.
  function setAttachTarget(type: 'transaction' | 'transfer') {
    attachTargetType = type;
    attachTargetId = null;
  }

  function closeAttachModal() { showAttachModal = false; }

  function handleAttachFile(e: Event) {
    const input = e.target as HTMLInputElement;
    if (input.files?.[0]) attachFile = input.files[0];
  }

  async function submitAttachment() {
    if (!attachFile) { attachError = $t('dashboard.select_file'); return; }
    if (!attachTargetId) { attachError = $t('dashboard.select_tx_or_tf'); return; }
    attachSubmitting = true; attachError = null;
    try {
      await uploadAttachment(attachFile, attachTargetType === 'transaction'
        ? { transactionId: attachTargetId }
        : { transferId: attachTargetId });
      attachSuccess = true;
      setTimeout(() => closeAttachModal(), 1500);
    } catch (e: unknown) { attachError = e instanceof Error ? e.message : $t('common.error'); }
    finally { attachSubmitting = false; }
  }

  async function downloadAttachment(id: number, filename: string) {
    try {
      await apiDownloadAttachment(id, filename);
    } catch (e: unknown) {
      attachError = e instanceof Error ? e.message : $t('common.error');
    }
  }

  // ─── Subscription Edit Popup ───
  async function openSubDetail(sub: SubscriptionCalendar) {
    editSubId = sub.id;
    editSubDate = sub.nextPaymentDate.slice(0,10);
    editSubEnd = sub.endDate ?? '';
    editSubStart = sub.startDate ?? '';
    editSubName = sub.name;
    editSubAmount = String(sub.amount);
    editSubCycle = sub.cycle ?? 'Mensual';
    editSubError = null;
    editSubSubmitting = false;
    subDeleting = false;

    // Load full subscription data to get accountId, categoryId, startDate
    try {
      const full = await apiGet<any>(`/subscriptions`);
      const found = (Array.isArray(full) ? full : full?.data ?? []).find((s: any) => s.id === sub.id);
      if (found) {
        editSubAccountId = found.accountId;
        editSubCategoryId = found.categoryId;
        editSubStart = found.startDate?.slice(0,10) ?? '';
        editSubEnd = found.endDate ?? '';
        editSubAutoCharge = found.autoCharge ?? false;
      }
    } catch { }

    showSubEdit = true;
  }

  function closeSubEdit() { showSubEdit = false; editSubId = null; }

  // Close whichever modal is open on Escape (keyboard accessibility).
  function handleKeydown(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    if (showQuickModal) closeQuickModal();
    else if (showTransferModal) closeTransferModal();
    else if (showGoalModal) closeGoalModal();
    else if (showEditTxModal) closeEditTxModal();
    else if (showEditTfModal) closeEditTfModal();
    else if (showAttachModal) closeAttachModal();
    else if (showSubEdit) closeSubEdit();
  }

  async function submitSubEdit() {
    if (!editSubId || !editSubName.trim() || !editSubAmount || !editSubAccountId || !editSubCategoryId) {
      editSubError = $t('dashboard.fill_all_fields'); return;
    }
    if (editSubEnd && editSubEnd < editSubStart) { editSubError = $t('subscriptions.invalid_end'); return; }
    editSubSubmitting = true; editSubError = null;
    try {
      await apiPut(`/subscriptions/${editSubId}`, {
        name: editSubName.trim(),
        amount: parseFloat(editSubAmount),
        cycle: editSubCycle,
        accountId: editSubAccountId,
        categoryId: editSubCategoryId,
        nextPaymentDate: editSubDate,
        endDate: editSubEnd || null,
        autoCharge: editSubAutoCharge,
      });
      closeSubEdit(); loadAll();
    } catch (e: unknown) { editSubError = e instanceof Error ? e.message : 'Error'; }
    finally { editSubSubmitting = false; }
  }

  async function deleteSubFromDashboard() {
    if (!editSubId) return;
    subDeleting = true; editSubError = null;
    try { await apiDelete(`/subscriptions/${editSubId}`); closeSubEdit(); loadAll(); }
    catch (e: unknown) { editSubError = e instanceof Error ? e.message : $t('common.error_deleting'); }
    finally { subDeleting = false; }
  }

  const sections = ['guide.summary', 'dashboard.accounts', 'dashboard.recent_transactions', 'dashboard.budgets', 'dashboard.goals', 'dashboard.transfers'] as const;
  let accountsReady = $state(false);
  let hidden = $state<string[]>([]);
  let invite = $state(false);
  const layoutKey = $derived($userProfile ? 'hl-dashboard-' + $userProfile.id : '');
  $effect(() => {
    const key = layoutKey;
    hidden = [];
    invite = false;
    if (!key) return;
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? '[]');
      if (Array.isArray(stored)) hidden = stored.filter(id => typeof id === 'string');
      const since = localStorage.getItem(key + '-first');
      if (!since) localStorage.setItem(key + '-first', String(Date.now()));
      else invite = Date.now() - Number(since) >= 30 * 86400000;
    } catch { /* Storage is optional. */ }
  });
  function togglePanel(id: string) {
    hidden = hidden.includes(id) ? hidden.filter(item => item !== id) : [...hidden, id];
    if (layoutKey) {
      try { localStorage.setItem(layoutKey, JSON.stringify(hidden)); } catch { /* In-memory only. */ }
    }
  }

  // ─── Data Loading ───
  let budgetRevision = $state(0);
  let budgetFailed = $state(false);
  $effect(() => {
    const requested = month;
    void budgetRevision;
    let active = true;
    budgetOverview = null;
    budgetFailed = false;
    apiGet<BudgetWithProgress>('/budgets/overview', {month: requested})
      .then(value => { if (active) budgetOverview = value; })
      .catch(() => { if (active) budgetFailed = true; });
    return () => { active = false; };
  });
  async function loadAll() {
    if (!loading) budgetRevision++;
    try {
      const [dashRes, accRes, txRes, calRes, goalRes, catsRes, transfersRes, alertsRes] = await Promise.allSettled([
        apiGet<DashboardData>('/reports/dashboard'),
        apiGet<AccountData[]>('/accounts'),
        allTransactions(),
        apiGet<SubscriptionCalendar[]>('/subscriptions/calendar'),
        apiGet<{ data: Goal[] }>('/goals'),
        apiGet<Category[]>('/categories'),
        apiGet<TransferData[]>('/transfers'),
        listAlerts(),
      ]);
      if (dashRes.status === 'fulfilled') dashboard = dashRes.value;
      if (alertsRes.status === 'fulfilled') dashboardAlerts = alertsRes.value.filter(row=>!row.isRead);
      accountsReady = accRes.status === 'fulfilled';
      if (accRes.status === 'fulfilled') accounts = accRes.value;
      if (txRes.status === 'fulfilled') {
        transactions = txRes.value;
        transactionsReady = true;
      }
      if (calRes.status === 'fulfilled') calendar = Array.isArray(calRes.value) ? calRes.value : (calRes.value as any).items ?? [];
      if (goalRes.status === 'fulfilled') { const raw = goalRes.value; goals = Array.isArray(raw) ? raw : (raw as any).data ?? []; }
      if (catsRes.status === 'fulfilled') { const raw = catsRes.value; categories = Array.isArray(raw) ? raw : (raw as any).data ?? []; }
      if (transfersRes.status === 'fulfilled') { const raw = transfersRes.value; transfers = Array.isArray(raw) ? raw : (raw as any).data ?? (raw as any).items ?? []; }
    } catch {} finally { loading = false; }
  }

  onMount(() => { loadAll(); });
</script>

<svelte:head><title>{$t('nav.dashboard')} - HomeLedger</title></svelte:head>
<svelte:window onkeydown={handleKeydown} />

{#if loading}
  <div class="loading"><div class="spinner"></div><p>{$t('common.loading')}</p></div>
{:else}
<div class="panel dashboard-layout">
  <!-- HEADER -->
  <header class="panel-header">
    <div class="header-left">
      <h1 class="greeting">{getGreeting()}, {$userProfile?.name ?? $t('dashboard.user')}! 👋</h1>
      <p class="greeting-sub">{$t('dashboard.subtitle')}</p>
    </div>
    <div class="header-right">
      <div class="month-picker">
        <button aria-label={$t('budgets.previous_month')} onclick={()=>shiftMonth(-1)}>‹</button>
        <DatePicker mode="month" compactMonth value={month} label={$t('budgets.month')} maxMonth={currentMonth} onchange={selectMonth} />
        <button aria-label={$t('budgets.next_month')} disabled={!historical} onclick={()=>shiftMonth(1)}>›</button>
      </div>
      {#if historical}<button class="month-reset" onclick={()=>selectMonth(currentMonth)}>{$t('dashboard.period_month')}</button>{/if}
      {#if !viewCharts}<ThemeToggle />{/if}
    </div>
  </header>
  {#if historical}<p class="history-note">{$t('dashboard.history_note')}</p>{/if}
  {#if budgetFailed || !transactionsReady}<p role="alert">{$t('common.error')}</p>{/if}
  <DisplayCurrency />

  {#if accountsReady && accounts.length === 0 && !hidden.includes('welcome')}
    <div class="guide card">
      <h3 class="card-title">{$t('guide.start')}</h3>
      <div class="guide-links">
        <a href="/cuentas">1. {$t('accounts.create_first')}</a>
        <a href="/categorias">2. {$t('guide.categories')}</a>
        <a href="/presupuestos">3. {$t('budgets.create_first')}</a>
        <button onclick={() => togglePanel('welcome')}>{$t('common.close')}</button>
      </div>
    </div>
  {:else if invite && accounts.length && !hidden.includes('invite')}
    <div class="guide-links">
      {$t('guide.invite')}
      <a href="https://github.com/TastingRogue/HomeLedger" target="_blank" rel="noreferrer">☆ {$t('guide.star')} GitHub</a>
      <button onclick={() => togglePanel('invite')}>{$t('common.close')}</button>
    </div>
  {/if}

  <!-- SUMMARY CARDS -->
  <section class="summary-row">
    <div class="summary-card" title={$t('dashboard.net_worth_tooltip')}>
      <div class="sc-content">
        <span class="sc-label">{$t(historical ? 'dashboard.current_balance' : 'dashboard.net_worth')}</span>
        <span class="sc-value">{$display.money(totalBalance)}</span>
        {#if historical}<span class="sc-meta">{$t('budgets.actual_savings')} · {$display.money(savings)}</span>{:else}<span class="sc-meta sc-positive">↑ {$display.money(Math.abs(savings))} ({totalBalance > 0 ? ((savings / totalBalance) * 100).toFixed(2) : '0'}%) {$t('dashboard.this_month')}</span>{/if}
      </div>
      <span class="sc-icon blue"><Icon name="bar-chart" size={20} /></span>
    </div>
    <div class="summary-card" title={$t('dashboard.available_tooltip')}>
      <div class="sc-content">
        <span class="sc-label">{$t('dashboard.available')}</span>
        <span class="sc-value">{$display.money(balances.available)}</span>
        <span class="sc-meta">{$t('dashboard.checking_savings')}</span>
      </div>
      <span class="sc-icon teal"><Icon name="wallet" size={20} /></span>
    </div>
    <div class="summary-card" title={$t('dashboard.income_tooltip') + ' · ' + $t(historical ? 'dashboard.full_month' : 'dashboard.cumulative_actual')}>
      <div class="sc-content">
        <span class="sc-label">{$t('dashboard.income_month')}</span>
        <span class="sc-value sc-green">{$display.money(totalIncome)}</span>
        <span class="sc-meta {incomeChange >= 0 ? 'sc-positive' : 'sc-negative'}">{incomeChange >= 0 ? '↑' : '↓'} {Math.abs(incomeChange)}% {$t('dashboard.vs_prev_month')}</span>
      </div>
      <span class="sc-icon green"><Icon name="trending-up" size={20} /></span>
    </div>
    <div class="summary-card" title={$t('dashboard.expenses_tooltip') + ' · ' + $t(historical ? 'dashboard.full_month' : 'dashboard.cumulative_actual')}>
      <div class="sc-content">
        <span class="sc-label">{$t('dashboard.expenses_month')}</span>
        <span class="sc-value sc-red">{$display.money(totalExpenses)}</span>
        <span class="sc-meta {expenseChange <= 0 ? 'sc-positive' : 'sc-negative'}">{expenseChange >= 0 ? '↑' : '↓'} {Math.abs(expenseChange)}% {$t('dashboard.vs_prev_month')}</span>
      </div>
      <span class="sc-icon red"><Icon name="trending-down" size={20} /></span>
    </div>
    <div class="summary-card" title={$t('dashboard.budget_tooltip')}>
      <div class="sc-content">
        <span class="sc-label">{$t('dashboard.budget_remaining')}</span>
        <span class="sc-value">{budgetOverview ? $display.money(budgetRemaining) : '—'}</span>
        <span class="sc-meta">{budgetPct}% {$t('dashboard.of_budget')}</span>
      </div>
      <div class="pct-ring-circle">
        <svg viewBox="0 0 36 36">
          <path class="ring-bg" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
          <path class="ring-fill" stroke-dasharray="{Math.max(0, Math.min(budgetPct, 100))}, 100" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
        </svg>
        <span class="ring-text">{budgetPct}%</span>
      </div>
    </div>
  </section>

  <!-- MAIN 3-COLUMN GRID -->
  <div class="main-grid">

    <!-- LEFT SIDEBAR -->
    <div class="col-left">
      <!-- Acciones Rápidas -->
      <div class="card card-compact">
        <h3 class="card-title"><Icon name="zap" size={14} /> {$t('dashboard.quick_actions')}</h3>
        <div class="quick-actions">
          <button class="qa-btn qa-expense" onclick={() => openQuickModal('Gasto')} title={$t('dashboard.register_expense')}><Icon name="minus-circle" size={14} /> {$t('dashboard.add_expense')}</button>
          <button class="qa-btn qa-income" onclick={() => openQuickModal('Ingreso')} title={$t('dashboard.register_income')}><Icon name="plus-circle" size={14} /> {$t('dashboard.add_income')}</button>
          <button class="qa-btn qa-transfer" onclick={openTransferModal} title={$t('dashboard.move_money')}><Icon name="arrow-left-right" size={14} /> {$t('dashboard.transfer')}</button>
          <button class="qa-btn qa-goal" onclick={openGoalModal} title={$t('dashboard.create_goal')}><Icon name="target" size={14} /> {$t('dashboard.add_goal')}</button>
          <button class="qa-btn" onclick={openAttachModal} title={$t('dashboard.upload_receipt')}><Icon name="paperclip" size={14} /> {$t('dashboard.attach_receipt')}</button>
        </div>
      </div>

      <!-- Próximos pagos -->
      <div class="card">
        <div class="card-header">
          <h3 class="card-title"><Icon name="calendar" size={14} /> {$t('dashboard.upcoming_payments')}</h3>
          <a href="/calendario" class="card-link">{$t('dashboard.view_calendar')}</a>
        </div>
        <div class="payments-list">
          {#each upcomingPayments as sub (sub.id)}
            <button class="payment-item" type="button" onclick={() => openSubDetail(sub)} title={$t('dashboard.view_details')}>
              <span class="pi-icon"><Icon name="repeat" size={12} /></span>
              <span class="pi-name">{sub.name}</span>
              {#if sub.categoryName}<span class="pi-cat">{sub.categoryName}</span>{/if}
              <span class="days-badge" class:days-urgent={sub.daysRemaining <= 3}>{$t('days.n', { n: sub.daysRemaining })}</span>
              <span class="pi-amount">{formatCurrency(sub.amount, sub.currency ?? accounts.find(a => a.id === sub.accountId)?.currency)}</span>
            </button>
          {:else}
            <p class="empty-text">{$t('dashboard.no_upcoming')}</p>
          {/each}
        </div>
        <a href="/suscripciones" class="card-link-sm">{$t('dashboard.view_all')}</a>
      </div>

      <!-- Alertas importantes -->
      <div class="card">
        <div class="card-header">
          <h3 class="card-title"><Icon name="alert-triangle" size={14} /> {$t('dashboard.important_alerts')}</h3>
          <a href="/alertas" class="card-link">{$t('dashboard.view_all')}</a>
        </div>
        <div class="alerts-list">
          {#each dashboardAlerts.slice(0, 3) as alert}
            <a class="alert-item" href="/alertas">
              <span class="alert-icon"><Icon name="alert-triangle" size={14} /></span>
              <div class="alert-text">
                <span class="alert-title">{getAlertTitle(alert,$t)}</span>
                <span class="alert-desc">{getAlertMessage(alert,$t)}</span>
              </div>
              <span class="alert-arrow">→</span>
            </a>
          {:else}
            <p class="empty-text">{$t('dashboard.no_alerts')}</p>
          {/each}
        </div>
      </div>
    </div>

    <!-- CENTER + RIGHT AREA -->
    <div class="col-main">
      {#if !hidden.includes('guide.summary')}
      <!-- Top row: Chart + Donut side by side -->
      <div class="chart-row">
        <!-- Gastos vs Ingresos Chart -->
        <div class="card chart-card">
          <div class="card-header">
            <h3 class="card-title"><Icon name="bar-chart" size={14} /> {$t('dashboard.cash_flow')}</h3>
            {#if historical}<span>{$t('dashboard.full_month')}</span>{:else}<Dropdown bind:value={chartPeriod} options={periodOptions} />{/if}
          </div>
          <div class="chart-totals">
            <span class="chart-total green">{chartMoney(periodIncome)}</span>
            <span class="chart-total red">{chartMoney(periodExpenses)}</span>
          </div>
          <div class="chart-legend-inline">
            <span class="legend-item"><span class="legend-dot green"></span>{$t('dashboard.income')}</span>
            <span class="legend-item"><span class="legend-dot red"></span>{$t('dashboard.expenses')}</span>
          </div>
          {#if chartPeriod === 'month'}
            <div class="flow-options">
              {#if !historical}<label><input type="checkbox" bind:checked={showForecast} /> {$t('dashboard.forecast')}</label>{/if}
              <label><input type="checkbox" bind:checked={showPrevious} /> {$t('dashboard.previous_month')}</label>
            </div>
          {/if}
          <p class="flow-caption">{$t(historical ? 'dashboard.full_month' : chartPeriod === 'month' && showForecast ? 'dashboard.cumulative_hint' : 'dashboard.cumulative_actual')}</p>
          {#key $display.code + String($display.active?.rate)}<CashFlowChart labels={chartLabels} datasets={flowDatasets} height={viewCharts ? 185 : 200} formatValue={axisMoney} description={$t(historical ? 'dashboard.full_month' : chartPeriod === 'month' && showForecast ? 'dashboard.cumulative_hint' : 'dashboard.cumulative_actual')} />{/key}
        </div>

        <!-- Gastos por categoría donut -->
        <div class="card donut-card">
          <div class="card-header">
            <h3 class="card-title"><Icon name="pie-chart" size={14} /> {$t('dashboard.expenses_by_category')}</h3>
            {#if historical}<span>{$t('dashboard.full_month')}</span>{:else}<Dropdown bind:value={donutPeriod} options={periodOptions} />{/if}
          </div>
          {#if periodCatData.length > 0}
            <div class="donut-layout">
              <div class="donut-chart-area">
                <DoughnutChart themePalette={!viewCharts?.categoryColors}
                  labels={periodCatData.map(c => c.categoryName)}
                  data={periodCatData.map(c => $display.convert(c.total))}
                  colors={catColors.slice(0, periodCatData.length)}
                  height={viewCharts?180:160}
                  centerText={chartMoney(periodCatData.reduce((s, c) => s + c.total, 0))}
                />
              </div>
              <div class="cat-breakdown">
                {#each periodCatData as cat, i}
                  <div class="cat-row">
                    <span class="cat-dot" style="background: {catColors[i % catColors.length]}"></span>
                    <span class="cat-name">{cat.categoryName}</span>
                    <span class="cat-pct">{formatPercentage(cat.percentage)}</span>
                    <span class="cat-amount">{chartMoney(cat.total)}</span>
                  </div>
                {/each}
              </div>
            </div>
          {:else}
            <p class="empty-text">{$t('dashboard.no_cat_data')}</p>
          {/if}
          <a href="/categorias" class="card-link-bottom">{$t('dashboard.all_categories_link')}</a>
        </div>
      </div>
      {/if}

      {#if !hidden.includes('dashboard.accounts')}
      <!-- Cuentas -->
      <div class="card">
        <div class="card-header">
          <h3 class="card-title"><Icon name="building" size={14} /> {$t('dashboard.accounts')}</h3>
          <a href="/cuentas" class="card-link">{$t('dashboard.view_all')}</a>
        </div>
        <div class="accounts-scroll">
          {#each accounts.slice(0, 5) as account (account.id)}
            <div class="account-mini" data-account-type={account.type}>
              <span class="am-symbol" aria-hidden="true"><Icon name={account.type === 'Crédito' ? 'credit-card' : account.type === 'Inversión' ? 'trending-up' : account.type === 'Efectivo' ? 'wallet' : 'building'} size={21}/></span>
              <div class="am-top">
                <span class="am-name" title={account.name}>{account.name}</span>
                <div class="am-badges">
                  <span class="am-badge {account.type === 'Crédito' ? 'badge-red' : account.type === 'Inversión' ? 'badge-blue' : account.type === 'Efectivo' ? 'badge-purple' : 'badge-green'}">{enumLabel($t, account.type)}</span>
                </div>
              </div>
              {#if account.bank}<span class="am-bank">{account.bank}</span>{/if}
              <span class="am-balance" class:negative={getAccountBalance(account) < 0}>
                {getAccountBalance(account) < 0 ? '-' : ''}{formatCurrency(Math.abs(getAccountBalance(account)), account.currency)}
              </span>
              {#if account.type === 'Crédito' && account.creditLimit}
                <div class="am-credit-info">
                  <span class="am-meta">{$t('dashboard.limit')}: {formatCurrency(account.creditLimit, account.currency)}</span>
                  <div class="am-util-bar">
                    <div class="am-util-fill" style="width: {Math.min((Math.abs(getAccountBalance(account)) / account.creditLimit) * 100, 100)}%; background: {(Math.abs(getAccountBalance(account)) / account.creditLimit) * 100 > 70 ? 'var(--accent-red)' : (Math.abs(getAccountBalance(account)) / account.creditLimit) * 100 > 30 ? 'var(--accent-orange)' : 'var(--accent-green)'}"></div>
                  </div>
                  <span class="am-util-pct">{$t('accounts.utilization')} {((Math.abs(getAccountBalance(account)) / account.creditLimit) * 100).toFixed(0)}%</span>
                </div>
              {:else}
                <span class="am-meta">{$t('dashboard.current_balance')}</span>
              {/if}
            </div>
          {/each}
        </div>
      </div>
      {/if}

      <!-- Bottom row: Transacciones | Presupuestos | Metas -->
      <div class="bottom-row" class:custom={sections.slice(2).some(id => hidden.includes(id))}>
        {#if !hidden.includes('dashboard.recent_transactions')}
        <!-- Últimas transacciones -->
        <div class="card">
          <div class="card-header">
            <h3 class="card-title"><Icon name="credit-card" size={14} /> {$t('dashboard.recent_transactions')}</h3>
            <a href="/transacciones" class="card-link">{$t('dashboard.view_all')}</a>
          </div>
          <div class="tx-list">
            {#each (historical ? transactions.filter(tx => tx.date.startsWith(month)) : transactions).slice(0, 4) as tx (tx.id)}
              <!-- svelte-ignore a11y_click_events_have_key_events -->
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div class="tx-item clickable" onclick={() => openEditTx(tx)} title={$t('dashboard.click_edit')}>
                <div class="tx-left">
                  <span class="tx-name">{tx.name}</span>
                  <span class="tx-cat">{tx.categoryName ?? '—'}</span>
                </div>
                <div class="tx-right">
                  <span class="tx-amount" class:tx-income={tx.type === 'Ingreso'} class:tx-expense={tx.type === 'Gasto'}>
                    {tx.type === 'Gasto' ? '-' : '+'}{formatCurrency(Math.abs(tx.amount), tx.accountCurrency)}
                  </span>
                  <span class="tx-date">{formatDateShort(tx.date)}</span>
                </div>
              </div>
            {:else}
              <p class="empty-text">{$t('dashboard.no_transactions')}</p>
            {/each}
          </div>
        </div>
        {/if}

        {#if !hidden.includes('dashboard.budgets')}
        <!-- Presupuestos -->
        <div class="card">
          <div class="card-header">
            <h3 class="card-title"><Icon name="clipboard" size={14} /> {$t('dashboard.budgets')}</h3>
            <a href="/presupuestos" class="card-link">{$t('dashboard.view_all_budgets')}</a>
          </div>
          <div class="budget-list">
            {#if budgetOverview}
              <div class="budget-overview-total"><strong>{$t('categories.all_categories')}</strong><span>{$display.money(budgetOverview.totalSpent)} / {$display.money(budgetAvailable)}</span></div>
              {#each budgetCategories.slice(0, 4) as bc}
                {@const catName = categories.find(c => c.id === bc.categoryId)?.name ?? '—'}
                {@const pct = bc.allocated + bc.rollover > 0 ? (bc.spent / (bc.allocated + bc.rollover)) * 100 : bc.spent > 0 ? 100 : 0}
                <div class="budget-item">
                  <div class="bi-top">
                    <span class="bi-name">{catName}</span>
                    <span class="bi-values">{$display.money(bc.spent)} / {$display.money(bc.allocated + bc.rollover)}</span>
                  </div>
                  <div class="bi-bar">
                    <div class="bi-bar-fill" style="width: {Math.min(100, Math.max(0, pct))}%; background: {pct > 90 ? 'var(--accent-red)' : pct > 70 ? 'var(--accent-orange)' : 'var(--accent-green)'}"></div>
                  </div>
                  <span class="bi-pct">{pct.toFixed(0)}%</span>
                </div>
              {:else}
                <p class="empty-text">{$t('dashboard.no_budgets')}</p>
              {/each}
            {:else}
              <p class="empty-text">{$t('dashboard.no_budgets')}</p>
            {/if}
          </div>
        </div>
        {/if}

        {#if !hidden.includes('dashboard.goals')}
        <!-- Metas -->
        <div class="card">
          <div class="card-header">
            <h3 class="card-title"><Icon name="target" size={14} /> {$t('dashboard.goals')}</h3>
            <a href="/metas" class="card-link">{$t('dashboard.view_all_goals')}</a>
          </div>
          <div class="goals-list">
            {#each activeGoals.slice(0, 3) as goal (goal.id)}
              <div class="goal-item">
                <div class="gi-top">
                  <span class="gi-name">{goal.name}</span>
                  <span class="gi-pct">{goal.progress.toFixed(0)}%</span>
                </div>
                <div class="gi-bar">
                  <div class="gi-bar-fill" style="width: {goal.progress}%"></div>
                </div>
                <div class="gi-meta">
                  <span>{$t(goal.trackingMode === 'monthly_expenses' ? 'goals.spent_month' : 'dashboard.saved')}: {$display.money(goal.savedAmount)}</span>
                  <span>{$t('dashboard.remaining')}: {$display.money(Math.max(0, goal.targetAmount - goal.savedAmount))}</span>
                </div>
              </div>
            {:else}
              <p class="empty-text">{$t('dashboard.no_goals')}</p>
            {/each}
          </div>
        </div>
        {/if}

        {#if !hidden.includes('dashboard.transfers')}
        <!-- Transferencias recientes -->
        <div class="card">
          <div class="card-header">
            <h3 class="card-title"><Icon name="arrow-left-right" size={14} /> {$t('dashboard.transfers')}</h3>
            <a href="/transferencias" class="card-link">{$t('dashboard.view_all_transfers')}</a>
          </div>
          <div class="transfers-list">
            {#each (historical ? transfers.filter(tr => tr.date.startsWith(month)) : transfers).slice(0, 4) as tr (tr.id)}
              {@const fromAcc = accounts.find(a => a.id === tr.sourceAccountId)}
              {@const toAcc = accounts.find(a => a.id === tr.destinationAccountId)}
              <!-- svelte-ignore a11y_click_events_have_key_events -->
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div class="tf-item clickable" onclick={() => openEditTf(tr)} title={$t('dashboard.click_edit')}>
                <div class="tf-left">
                  <span class="tf-name">{tr.name}</span>
                  <span class="tf-accounts">{fromAcc?.name ?? '?'} → {toAcc?.name ?? '?'}</span>
                </div>
                <div class="tf-right">
                  <span class="tf-amount">{formatCurrency(tr.amount)}</span>
                  <span class="tf-date">{formatDateShort(tr.date)}</span>
                </div>
              </div>
            {:else}
              <p class="empty-text">{$t('dashboard.no_transfers')}</p>
            {/each}
          </div>
        </div>
        {/if}
      </div>
    </div>
  </div>
  <details class="dashboard-options">
    <summary>{$t('guide.layout')}</summary>
    <div class="guide-links">
      {#each sections as id}
        <label><input type="checkbox" checked={!hidden.includes(id)} onchange={() => togglePanel(id)} /> {$t(id)}</label>
      {/each}
    </div>
  </details>
</div>
{/if}

<!-- QUICK TRANSACTION MODAL -->
{#if showQuickModal}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div class="modal-backdrop" onclick={closeQuickModal} role="presentation" transition:scrim>
    <div class="modal-content" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" tabindex="-1" transition:modalPanel>
      <div class="modal-header">
        <h3 class="modal-title">{quickType === 'Gasto' ? $t('dashboard.quick_add_expense') : $t('dashboard.quick_add_income')}</h3>
        <button class="modal-close" onclick={closeQuickModal} aria-label={$t('common.close')}>&times;</button>
      </div>
      {#if quickSuccess}
        <div class="modal-success"><span class="success-check">✓</span> {$t('dashboard.registered_success')}</div>
      {:else}
        <form class="modal-form" onsubmit={(e) => { e.preventDefault(); submitQuickTransaction(); }}>
          <div class="form-field">
            <label for="qk-name">{quickType === 'Gasto' ? $t('dashboard.description') : $t('dashboard.source')}</label>
            <!-- svelte-ignore a11y_autofocus -->
            <input id="qk-name" type="text" placeholder={quickType === 'Gasto' ? $t('dashboard.expense_placeholder') : $t('dashboard.income_placeholder')} bind:value={quickName} required autofocus />
          </div>
          <div class="form-field">
            <label for="qk-amount">{$t('common.amount')}</label>
            <input id="qk-amount" type="number" step="0.01" min="0.01" placeholder="0.00" bind:value={quickAmount} required />
          </div>
          <div class="form-field">
            <label for="qk-account">{$t('common.account')}</label>
            <select id="qk-account" bind:value={quickAccountId}>{#each accounts as a}<option value={a.id}>{a.name}</option>{/each}</select>
          </div>
          <div class="form-field">
            <label for="qk-category">{$t('common.category')}</label>
            <select id="qk-category" bind:value={quickCategoryId}>{#each filteredCategories as c}<option value={c.id}>{c.name}</option>{/each}</select>
          </div>
          {#if quickError}<p class="modal-error">{quickError}</p>{/if}
          <div class="modal-actions">
            <button type="button" class="btn-cancel" onclick={closeQuickModal}>{$t('common.cancel')}</button>
            <button type="submit" class="btn-submit" class:btn-red={quickType === 'Gasto'} class:btn-green={quickType === 'Ingreso'} disabled={quickSubmitting}>
              {quickSubmitting ? '...' : $t('dashboard.register_type', { type: enumLabel($t, quickType) })}
            </button>
          </div>
        </form>
      {/if}
    </div>
  </div>
{/if}

<!-- QUICK TRANSFER MODAL -->
{#if showTransferModal}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div class="modal-backdrop" onclick={closeTransferModal} role="presentation" transition:scrim>
    <div class="modal-content" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" tabindex="-1" transition:modalPanel>
      <div class="modal-header">
        <h3 class="modal-title">{$t('dashboard.transfer')}</h3>
        <button class="modal-close" onclick={closeTransferModal} aria-label={$t('common.close')}>&times;</button>
      </div>
      {#if tfSuccess}
        <div class="modal-success"><span class="success-check">✓</span> {$t('dashboard.registered_success')}</div>
      {:else}
        <form class="modal-form" onsubmit={(e) => { e.preventDefault(); submitQuickTransfer(); }}>
          <div class="form-field">
            <label for="qtf-name">{$t('common.name')}</label>
            <!-- svelte-ignore a11y_autofocus -->
            <input id="qtf-name" type="text" bind:value={tfName} required autofocus />
          </div>
          <div class="form-field">
            <label for="qtf-amount">{$t('common.amount')}</label>
            <input id="qtf-amount" type="number" step="0.01" min="0.01" placeholder="0.00" bind:value={tfAmount} required />
          </div>
          <div class="form-row">
            <div class="form-field">
              <label for="qtf-source">{$t('transfers.form_source')}</label>
              <select id="qtf-source" bind:value={tfSourceId}>{#each accounts as a}<option value={a.id}>{a.name}</option>{/each}</select>
            </div>
            <div class="form-field">
              <label for="qtf-dest">{$t('transfers.form_destination')}</label>
              <select id="qtf-dest" bind:value={tfDestId}>{#each accounts as a}<option value={a.id}>{a.name}</option>{/each}</select>
            </div>
          </div>
          {#if tfError}<p class="modal-error">{tfError}</p>{/if}
          <div class="modal-actions">
            <button type="button" class="btn-cancel" onclick={closeTransferModal}>{$t('common.cancel')}</button>
            <button type="submit" class="btn-submit btn-blue" disabled={tfSubmitting}>{tfSubmitting ? '...' : $t('common.create')}</button>
          </div>
        </form>
      {/if}
    </div>
  </div>
{/if}

<!-- QUICK GOAL MODAL -->
{#if showGoalModal}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div class="modal-backdrop" onclick={closeGoalModal} role="presentation" transition:scrim>
    <div class="modal-content" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" tabindex="-1" transition:modalPanel>
      <div class="modal-header">
        <h3 class="modal-title">{$t('dashboard.add_goal')}</h3>
        <button class="modal-close" onclick={closeGoalModal} aria-label={$t('common.close')}>&times;</button>
      </div>
      {#if goalSuccess}
        <div class="modal-success"><span class="success-check">✓</span> {$t('dashboard.registered_success')}</div>
      {:else}
        <form class="modal-form" onsubmit={(e) => { e.preventDefault(); submitQuickGoal(); }}>
          <div class="form-field">
            <label for="qg-name">{$t('common.name')}</label>
            <!-- svelte-ignore a11y_autofocus -->
            <input id="qg-name" type="text" bind:value={goalName} required autofocus />
          </div>
          <div class="form-field">
            <label for="qg-target">{$t('goals.form_target')}</label>
            <input id="qg-target" type="number" step="0.01" min="0.01" placeholder="0.00" bind:value={goalTarget} required />
          </div>
          <div class="form-field">
            <label for="qg-type">{$t('common.type')}</label>
            <select id="qg-type" bind:value={goalType}>
              <option value="Lista de Deseos">{$t('goals.type_wishlist')}</option>
              <option value="Deuda">{$t('goals.type_debt')}</option>
            </select>
          </div>
          {#if goalError}<p class="modal-error">{goalError}</p>{/if}
          <div class="modal-actions">
            <button type="button" class="btn-cancel" onclick={closeGoalModal}>{$t('common.cancel')}</button>
            <button type="submit" class="btn-submit btn-blue" disabled={goalSubmitting}>{goalSubmitting ? '...' : $t('common.create')}</button>
          </div>
        </form>
      {/if}
    </div>
  </div>
{/if}

<!-- EDIT TRANSACTION MODAL -->
{#if showEditTxModal && editTx}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div class="modal-backdrop" onclick={closeEditTxModal} role="presentation" transition:scrim>
    <div class="modal-content" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" tabindex="-1" transition:modalPanel>
      <div class="modal-header">
        <h3 class="modal-title">{$t('dashboard.edit_transaction')}</h3>
        <button class="modal-close" onclick={closeEditTxModal} aria-label={$t('common.close')}>&times;</button>
      </div>
      <form class="modal-form" onsubmit={(e) => { e.preventDefault(); submitEditTx(); }}>
        <div class="form-field">
          <label for="etx-name">{$t('common.name')}</label>
          <input id="etx-name" type="text" bind:value={editTxName} required />
        </div>
        <div class="form-field">
          <label for="etx-amount">{$t('common.amount')}</label>
          <input id="etx-amount" type="number" step="0.01" min="0.01" bind:value={editTxAmount} required />
        </div>
        <div class="form-row">
          <div class="form-field">
            <label for="etx-type">{$t('common.type')}</label>
            <select id="etx-type" bind:value={editTxType}>
              <option value="Gasto">{$t('enum.tx.expense')}</option>
              <option value="Ingreso">{$t('enum.tx.income')}</option>
            </select>
          </div>
          <div class="form-field">
            <label for="etx-account">{$t('common.account')}</label>
            <select id="etx-account" bind:value={editTxAccountId}>{#each accounts as a}<option value={a.id}>{a.name}</option>{/each}</select>
          </div>
        </div>
        <div class="form-field">
          <span class="field-label">{$t('common.date')}</span>
          <DatePicker bind:value={editTxDate} showTime={true} />
        </div>
        <div class="form-field">
          <label for="etx-category">{$t('common.category')}</label>
          <select id="etx-category" bind:value={editTxCategoryId}>{#each categories as c}<option value={c.id}>{c.name}</option>{/each}</select>
        </div>
        {#if editTxError}<p class="modal-error">{editTxError}</p>{/if}
        {#if editTxAttachments.length > 0}
          <div class="attachments-section">
            <span class="section-label">{$t('dashboard.attached_receipts')}</span>
            {#each editTxAttachments as att (att.id)}
              <div class="attachment-row">
                <span class="att-name">{att.originalName ?? att.filename}</span>
                <button class="att-download" onclick={() => downloadAttachment(att.id, att.originalName ?? att.filename)} title={$t('common.download')} aria-label={$t('common.download')}>↓</button>
              </div>
            {/each}
          </div>
        {/if}
        <div class="modal-actions">
          <button type="button" class="btn-danger-sm" onclick={deleteEditTx} disabled={editTxSubmitting}>{$t('common.delete')}</button>
          <div class="actions-right">
            <button type="button" class="btn-cancel" onclick={closeEditTxModal}>{$t('common.cancel')}</button>
            <button type="submit" class="btn-submit btn-green" disabled={editTxSubmitting}>
              {editTxSubmitting ? '...' : $t('common.save')}
            </button>
          </div>
        </div>
      </form>
    </div>
  </div>
{/if}

<!-- EDIT TRANSFER MODAL -->
{#if showEditTfModal && editTf}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div class="modal-backdrop" onclick={closeEditTfModal} role="presentation" transition:scrim>
    <div class="modal-content" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" tabindex="-1" transition:modalPanel>
      <div class="modal-header">
        <h3 class="modal-title">{$t('dashboard.edit_transfer')}</h3>
        <button class="modal-close" onclick={closeEditTfModal} aria-label={$t('common.close')}>&times;</button>
      </div>
      <form class="modal-form" onsubmit={(e) => { e.preventDefault(); submitEditTf(); }}>
        <div class="form-field">
          <label for="etf-name">{$t('common.name')}</label>
          <input id="etf-name" type="text" bind:value={editTfName} required />
        </div>
        <div class="form-field">
          <label for="etf-amount">{$t('common.amount')}</label>
          <input id="etf-amount" type="number" step="0.01" min="0.01" bind:value={editTfAmount} required />
        </div>
        <div class="form-field">
          <span class="field-label">{$t('common.date')}</span>
          <DatePicker bind:value={editTfDate} showTime={true} />
        </div>
        <div class="form-row">
          <div class="form-field">
            <label for="etf-source">{$t('dashboard.source_account')}</label>
            <select id="etf-source" bind:value={editTfSourceId}>{#each accounts as a}<option value={a.id}>{a.name}</option>{/each}</select>
          </div>
          <div class="form-field">
            <label for="etf-dest">{$t('dashboard.dest_account')}</label>
            <select id="etf-dest" bind:value={editTfDestId}>{#each accounts as a}<option value={a.id}>{a.name}</option>{/each}</select>
          </div>
        </div>
        {#if editTfError}<p class="modal-error">{editTfError}</p>{/if}
        {#if editTfAttachments.length > 0}
          <div class="attachments-section">
            <span class="section-label">{$t('dashboard.attached_receipts')}</span>
            {#each editTfAttachments as att (att.id)}
              <div class="attachment-row">
                <span class="att-name">{att.originalName ?? att.filename}</span>
                <button class="att-download" onclick={() => downloadAttachment(att.id, att.originalName ?? att.filename)} title={$t('common.download')} aria-label={$t('common.download')}>↓</button>
              </div>
            {/each}
          </div>
        {/if}
        <div class="modal-actions">
          <button type="button" class="btn-danger-sm" onclick={deleteEditTf} disabled={editTfSubmitting}>{$t('common.delete')}</button>
          <div class="actions-right">
            <button type="button" class="btn-cancel" onclick={closeEditTfModal}>{$t('common.cancel')}</button>
            <button type="submit" class="btn-submit btn-blue" disabled={editTfSubmitting}>
              {editTfSubmitting ? '...' : $t('common.save')}
            </button>
          </div>
        </div>
      </form>
    </div>
  </div>
{/if}

<!-- ATTACH RECEIPT MODAL -->
{#if showAttachModal}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div class="modal-backdrop" onclick={closeAttachModal} role="presentation" transition:scrim>
    <div class="modal-content" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" tabindex="-1" transition:modalPanel>
      <div class="modal-header">
        <h3 class="modal-title">{$t('dashboard.attach_title')}</h3>
        <button class="modal-close" onclick={closeAttachModal} aria-label={$t('common.close')}>&times;</button>
      </div>
      {#if attachSuccess}
        <div class="modal-success"><span class="success-check">✓</span> {$t('dashboard.upload_success')}</div>
      {:else}
        <form class="modal-form" onsubmit={(e) => { e.preventDefault(); submitAttachment(); }}>
          <div class="form-field">
            <label for="attach-file">{$t('dashboard.file_label')}</label>
            <input id="attach-file" type="file" accept="image/*,.pdf" onchange={handleAttachFile} />
            {#if attachFile}<span class="attach-filename">{attachFile.name} ({(attachFile.size / 1024).toFixed(0)} KB)</span>{/if}
          </div>
          <div class="form-field">
            <span class="field-label">{$t('dashboard.attach_associate_to')}</span>
            <div class="attach-mode" role="group" aria-label={$t('dashboard.attach_associate_to')}>
              <button type="button" class:active={attachTargetType === 'transaction'} onclick={() => setAttachTarget('transaction')}>
                {$t('dashboard.attach_type_tx')}
              </button>
              <button type="button" class:active={attachTargetType === 'transfer'} onclick={() => setAttachTarget('transfer')} disabled={transfers.length === 0}>
                {$t('dashboard.attach_type_tf')}
              </button>
            </div>
          </div>
          <div class="form-field">
            {#if attachTargetType === 'transaction'}
              <label for="attach-target">{$t('dashboard.attach_pick_tx')}</label>
              <select id="attach-target" bind:value={attachTargetId}>
                <option value={null}>{$t('dashboard.attach_pick_placeholder')}</option>
                {#each transactions as tx}<option value={tx.id}>{tx.name} ({tx.type === 'Gasto' ? '-' : '+'}{formatCurrency(tx.amount, tx.accountCurrency)})</option>{/each}
              </select>
            {:else}
              <label for="attach-target">{$t('dashboard.attach_pick_tf')}</label>
              <select id="attach-target" bind:value={attachTargetId}>
                <option value={null}>{$t('dashboard.attach_pick_placeholder')}</option>
                {#each transfers as tf}<option value={tf.id}>{tf.name} ({formatCurrency(tf.amount)})</option>{/each}
              </select>
            {/if}
          </div>
          {#if attachError}<p class="modal-error">{attachError}</p>{/if}
          <div class="modal-actions">
            <button type="button" class="btn-cancel" onclick={closeAttachModal}>{$t('common.cancel')}</button>
            <button type="submit" class="btn-submit btn-green" disabled={attachSubmitting || !attachFile}>
              {attachSubmitting ? $t('dashboard.uploading') : $t('dashboard.upload_receipt_btn')}
            </button>
          </div>
        </form>
      {/if}
    </div>
  </div>
{/if}

<!-- SUBSCRIPTION EDIT POPUP -->
{#if showSubEdit}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div class="modal-backdrop" onclick={closeSubEdit} role="presentation" transition:scrim>
    <div class="modal-content" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" tabindex="-1" transition:modalPanel>
      <div class="modal-header">
        <h3 class="modal-title">{$t('dashboard.edit_subscription')}</h3>
        <button class="modal-close" onclick={closeSubEdit} aria-label={$t('common.close')}>&times;</button>
      </div>
      <form class="modal-form" onsubmit={(e) => { e.preventDefault(); submitSubEdit(); }}>
        <div class="form-field">
          <label for="esub-name">{$t('common.name')}</label>
          <input id="esub-name" type="text" bind:value={editSubName} required />
        </div>
        <div class="form-field">
          <label for="esub-amount">{$t('common.amount')}</label>
          <input id="esub-amount" type="number" step="0.01" min="0.01" bind:value={editSubAmount} required />
        </div>
        <div class="form-row">
          <div class="form-field">
            <label for="esub-cycle">{$t('subscriptions.cycle')}</label>
            <select id="esub-cycle" bind:value={editSubCycle}>
              <option value="Anual">{$t('enum.period.yearly')}</option>
              <option value="Mensual">{$t('enum.period.monthly')}</option>
              <option value="Diario">{$t('enum.period.daily')}</option>
              <option value="Semanal">{$t('enum.period.weekly')}</option>
            </select>
          </div>
          <div class="form-field">
            <label for="esub-account">{$t('common.account')}</label>
            <select id="esub-account" bind:value={editSubAccountId}>{#each accounts as a}<option value={a.id}>{a.name}</option>{/each}</select>
          </div>
        </div>
        <div class="form-field">
          <label for="esub-date">{$t('subscriptions.next_payment_date')}</label>
          <DatePicker bind:value={editSubDate} label={$t('subscriptions.next_payment_date')} />
        </div>
        <div class="form-field">
          <SubscriptionEnd bind:value={editSubEnd} />
        </div>
        <div class="form-field">
          <label for="esub-category">{$t('common.category')}</label>
          <select id="esub-category" bind:value={editSubCategoryId}>{#each categories as c}<option value={c.id}>{c.name}</option>{/each}</select>
        </div>
        <div class="form-field">
          <label class="toggle-label">
            <input type="checkbox" bind:checked={editSubAutoCharge} />
            <span>{$t('dashboard.auto_charge')}</span>
          </label>
        </div>
        {#if editSubError}<p class="modal-error">{editSubError}</p>{/if}
        <div class="modal-actions">
          <button type="button" class="btn-danger-sm" onclick={deleteSubFromDashboard} disabled={subDeleting}>{$t('common.delete')}</button>
          <div class="actions-right">
            <button type="button" class="btn-cancel" onclick={closeSubEdit}>{$t('common.cancel')}</button>
            <button type="submit" class="btn-submit btn-green" disabled={editSubSubmitting}>
              {editSubSubmitting ? '...' : $t('common.save')}
            </button>
          </div>
        </div>
      </form>
    </div>
  </div>
{/if}

<style>
  .guide-links { display:flex; flex-wrap:wrap; align-items:center; gap:.4rem 1rem; }
  .guide-links a,.guide-links button,.guide-links label,.dashboard-options summary { cursor:pointer; color:inherit; font:inherit; padding:.65rem 0; }
  .guide-links button { border:none; background:none; text-decoration:underline; margin-left:auto; }
  .dashboard-options { font-size:.875rem; }
  .bottom-row.custom { grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr)) !important; }
  .bottom-row:empty { display:none; }
  .flow-options { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 11px; color: var(--text-secondary); }
  .flow-options label { display: inline-flex; align-items: center; gap: 6px; min-height: 24px; white-space: nowrap; cursor: pointer; }
  .flow-options input { width: 14px; height: 14px; flex: 0 0 14px; padding: 0; margin: 0; accent-color: var(--accent-blue); }
  .flow-caption { margin: 6px 0; font-size: 11px; color: var(--text-secondary); }
  .budget-overview-total { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding-bottom: 10px; font-size: 12px; border-bottom: 1px solid var(--border-subtle); }

  /* ═══════════ PANEL PRINCIPAL ═══════════ */
  .panel { display: flex; flex-direction: column; gap: 1.25rem; }

  .loading { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 4rem; color: var(--text-muted); gap: 0.5rem; }
  .spinner { width: 24px; height: 24px; border: 2px solid var(--border-default); border-top-color: var(--accent-blue); border-radius: 50%; animation: spin 0.6s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }

  /* HEADER */
  .panel-header { display: flex; align-items: flex-start; justify-content: space-between; }
  .greeting { font-size: 1.25rem; font-weight: 700; color: var(--text-primary); }
  .greeting-sub { font-size: 0.8rem; color: var(--text-muted); margin-top: 0.15rem; }
  .header-right { display: flex; align-items: center; gap: 0.5rem; }
  .header-right {flex-wrap:wrap;min-width:0}
  .month-picker {display:grid;grid-template-columns:auto minmax(0,10rem) auto;gap:.35rem;align-items:stretch}
  .month-picker button,.month-reset {border:1px solid var(--border-default);border-radius:var(--radius-sm);background:var(--bg-elevated);color:var(--text-primary);padding:0 .7rem;cursor:pointer;font-size:1.25rem;min-height:2.3rem}
  .month-picker button:disabled {opacity:.4;cursor:default}
  .month-reset,.history-note {font-size:.82rem}
  .history-note {color:var(--text-secondary);margin:0}
  .month-picker :global(.dp-trigger) {min-height:2.3rem}

  /* SUMMARY CARDS */
  .summary-row { display: grid; grid-template-columns: repeat(5, 1fr); gap: 0.75rem; }
  .summary-card { background: var(--bg-card); border: 1px solid var(--border-default); border-radius: var(--radius-lg); padding: 1rem; display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
  .sc-content { display: flex; flex-direction: column; gap: 0.2rem; min-width: 0; }
  .sc-label { font-size: 0.65rem; font-weight: 500; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.04em; }
  .sc-icon { width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .sc-icon.blue { background: rgba(59, 130, 246, 0.15); color: #3b82f6; }
  .sc-icon.teal { background: rgba(20, 184, 166, 0.15); color: #14b8a6; }
  .sc-icon.green { background: rgba(34, 197, 94, 0.15); color: #22c55e; }
  .sc-icon.red { background: rgba(239, 68, 68, 0.15); color: #ef4444; }
  .sc-value { font-size: 1.2rem; font-weight: 700; color: var(--text-primary); }
  .sc-value.sc-green { color: var(--accent-green); }
  .sc-value.sc-red { color: var(--accent-red); }
  .sc-meta { font-size: 0.6rem; color: var(--text-muted); }
  .sc-positive { color: var(--accent-green); }
  .sc-negative { color: var(--accent-red); }
  .pct-ring-circle { width: 44px; height: 44px; position: relative; flex-shrink: 0; }
  .pct-ring-circle svg { width: 100%; height: 100%; transform: rotate(-90deg); }
  .ring-bg { fill: none; stroke: var(--bg-hover); stroke-width: 3; }
  .ring-fill { fill: none; stroke: var(--accent-green); stroke-width: 3; stroke-linecap: round; }
  .ring-text { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 0.55rem; font-weight: 700; color: var(--accent-green); }

  /* MAIN 2-COLUMN GRID: sidebar + content */
  .main-grid { display: grid; grid-template-columns: 300px 1fr; gap: 1rem; }

  /* CARDS */
  .card { background: var(--bg-card); border: 1px solid var(--border-default); border-radius: var(--radius-lg); padding: 1rem; }
  .card-compact { padding: 0.75rem; }
  .card-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.75rem; }
  .card-title { font-size: 0.8rem; font-weight: 600; color: var(--text-primary); margin: 0; display: flex; align-items: center; gap: 0.35rem; }
  .card-link { font-size: 0.65rem; color: var(--text-link); text-decoration: none; }
  .card-link:hover { text-decoration: underline; }
  .card-link-bottom { display: block; text-align: right; margin-top: 0.75rem; padding-top: 0.6rem; margin-bottom: -0.25rem; border-top: 1px solid var(--border-default); font-size: 0.7rem; color: var(--text-link); text-decoration: none; }
  .empty-text { font-size: 0.75rem; color: var(--text-muted); text-align: center; padding: 1rem 0; }

  /* COLUMNS — min-width:0 so their wide children (charts, tables, grids) can
     shrink to the column width instead of overflowing. */
  .col-left { display: flex; flex-direction: column; gap: 0.75rem; min-width: 0; }
  .col-main { display: flex; flex-direction: column; gap: 0.75rem; min-width: 0; }

  /* CHART ROW: line chart + donut side by side 50/50 */
  .chart-row { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
  .chart-card { min-width: 0; }
  .donut-card { min-width: 0; display: flex; flex-direction: column; }
  .donut-card .card-link-bottom { margin-top: auto; }

  /* QUICK ACTIONS */
  .quick-actions { display: flex; flex-direction: column; gap: 0.3rem; }
  .qa-btn { display: flex; align-items: center; gap: 0.4rem; padding: 0.35rem 0.5rem; font-size: 0.72rem; font-weight: 500; color: var(--text-primary); background: var(--bg-elevated); border: 1px solid var(--border-default); border-radius: var(--radius-md); text-decoration: none; cursor: pointer; transition: background 0.15s; }
  .qa-btn:hover { background: var(--bg-hover); }

  /* PAYMENTS */
  .payments-list { display: flex; flex-direction: column; gap: 0; }
  .payment-item { display: flex; align-items: center; gap: 0.4rem; padding: 0.4rem 0.3rem; border-bottom: 1px solid var(--border-subtle); text-decoration: none; cursor: pointer; border-radius: var(--radius-sm); background: none; border-left: none; border-right: none; border-top: none; width: 100%; text-align: left; color: inherit; font: inherit; }
  .payment-item:last-child { border-bottom: none; }
  .payment-item:hover { background: var(--bg-hover); }
  .pi-icon { width: 24px; height: 24px; border-radius: 50%; background: var(--bg-hover); display: flex; align-items: center; justify-content: center; font-size: 0.65rem; flex-shrink: 0; }
  .pi-name { font-size: 0.72rem; font-weight: 500; color: var(--text-primary); flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pi-cat { font-size: 0.58rem; color: var(--text-muted); flex-shrink: 0; }
  .days-badge { font-size: 0.55rem; font-weight: 600; padding: 0.1rem 0.3rem; border-radius: var(--radius-full); background: var(--tag-blue-bg); color: var(--accent-blue); flex-shrink: 0; }
  .days-badge.days-urgent { background: var(--tag-red-bg); color: var(--accent-red); }
  .pi-amount { font-size: 0.72rem; font-weight: 600; color: var(--text-primary); flex-shrink: 0; white-space: nowrap; }
  .card-link-sm { display: block; text-align: center; margin-top: 0.5rem; padding-top: 0.5rem; border-top: 1px solid var(--border-default); font-size: 0.62rem; color: var(--text-link); text-decoration: none; }

  /* ALERTS */
  .alerts-list { display: flex; flex-direction: column; gap: 0.35rem; }
  .alert-item { display: flex; align-items: center; gap: 0.4rem; padding: 0.35rem; background: var(--bg-elevated); border-radius: var(--radius-md); cursor: pointer; }
  .alert-item:hover { background: var(--bg-hover); }
  .alert-icon { font-size: 0.85rem; }
  .alert-text { flex: 1; display: flex; flex-direction: column; }
  .alert-title { font-size: 0.68rem; font-weight: 500; color: var(--text-primary); }
  .alert-desc { font-size: 0.58rem; color: var(--text-muted); }
  .alert-arrow { color: var(--text-muted); font-size: 0.65rem; }

  /* CHART */
  .chart-totals { display: flex; gap: 1.25rem; margin-bottom: 0.25rem; }
  .chart-total { font-size: 1.1rem; font-weight: 700; }
  .chart-total.green { color: var(--accent-green); }
  .chart-total.red { color: var(--accent-red); }
  .chart-legend-inline { display: flex; gap: 0.75rem; margin-bottom: 0.5rem; }
  .legend-item { font-size: 0.62rem; color: var(--text-secondary); display: flex; align-items: center; gap: 0.2rem; }
  .legend-dot { width: 8px; height: 8px; border-radius: 50%; }
  .legend-dot.green { background: var(--accent-green); }
  .legend-dot.red { background: var(--accent-red); }

  /* DONUT LAYOUT */
  .donut-layout { display: flex; align-items: center; justify-content: center; gap: 1.5rem; flex: 1; }
  .donut-chart-area { flex-shrink: 0; width: 160px; }

  /* CATEGORY BREAKDOWN */
  .cat-breakdown { display: flex; flex-direction: column; gap: 0.6rem; flex: 1; min-width: 0; }
  .cat-row { display: grid; grid-template-columns: 14px 1fr auto auto; align-items: center; gap: 0.5rem; }
  .cat-dot { width: 12px; height: 12px; border-radius: 50%; }
  .cat-name { font-size: 0.78rem; color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .cat-pct { font-size: 0.7rem; color: var(--text-muted); text-align: right; }
  /* A touch more air between the % and the amount so they don't read as one token. */
  .cat-amount { font-size: 0.78rem; font-weight: 600; color: var(--text-primary); text-align: right; white-space: nowrap; padding-left: 0.5rem; }

  /* ACCOUNTS */
  .am-symbol { display:none; }
  .accounts-scroll { display: flex; gap: 0.6rem; overflow-x: auto; padding-bottom: 0.25rem; }
  .account-mini { flex: 1 0 220px; max-width: 300px; padding: 0.7rem; background: var(--bg-elevated); border: 1px solid var(--border-default); border-radius: var(--radius-lg); display: flex; flex-direction: column; gap: 0.15rem; }
  .am-top { display: flex; align-items: center; justify-content: space-between; gap: 0.3rem; }
  .am-name { font-size: 0.75rem; font-weight: 600; color: var(--text-primary); }
  .am-badges { display: flex; gap: 0.2rem; }
  .am-badge { font-size: 0.5rem; padding: 0.08rem 0.25rem; border-radius: var(--radius-full); font-weight: 600; }
  .badge-green { background: var(--color-success-subtle); color: var(--accent-green); }
  .badge-red { background: var(--tag-red-bg); color: var(--accent-red); }
  .badge-blue { background: var(--tag-blue-bg, rgba(59,130,246,0.15)); color: var(--accent-blue); }
  .badge-purple { background: var(--tag-purple-bg, rgba(139,92,246,0.15)); color: var(--accent-purple); }
  .am-bank { font-size: 0.6rem; color: var(--text-muted); }
  .am-balance { font-size: 1rem; font-weight: 700; color: var(--text-primary); margin-top: 0.1rem; }
  .am-balance.negative { color: var(--accent-red); }
  .am-meta { font-size: 0.58rem; color: var(--text-muted); }
  .am-credit-info { display: flex; flex-direction: column; gap: 0.1rem; margin-top: 0.1rem; }
  .am-util-bar { height: 3px; background: var(--bg-hover); border-radius: 2px; overflow: hidden; }
  .am-util-fill { height: 100%; border-radius: 2px; }
  .am-util-pct { font-size: 0.55rem; font-weight: 600; color: var(--text-muted); }

  /* BOTTOM ROW */
  .bottom-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.75rem; }

  /* TRANSACTIONS */
  .tx-list { display: flex; flex-direction: column; }
  .tx-item { display: flex; align-items: center; justify-content: space-between; padding: 0.4rem 0; border-bottom: 1px solid var(--border-subtle); }
  .tx-item:last-child { border-bottom: none; }
  .tx-left { display: flex; flex-direction: column; gap: 0.05rem; }
  .tx-name { font-size: 0.72rem; font-weight: 500; color: var(--text-primary); }
  .tx-cat { font-size: 0.58rem; color: var(--text-muted); }
  .tx-right { display: flex; align-items: center; gap: 0.5rem; }
  .tx-amount { font-size: 0.75rem; font-weight: 600; }
  .tx-income { color: var(--accent-green); }
  .tx-expense { color: var(--accent-red); }
  .tx-date { font-size: 0.58rem; color: var(--text-muted); }

  /* BUDGETS */
  .budget-list { display: flex; flex-direction: column; gap: 0.5rem; }
  .budget-item { display: flex; flex-direction: column; gap: 0.15rem; }
  .bi-top { display: flex; justify-content: space-between; }
  .bi-name { font-size: 0.7rem; font-weight: 500; color: var(--text-primary); }
  .bi-values { font-size: 0.58rem; color: var(--text-muted); }
  .bi-bar { height: 4px; background: var(--bg-hover); border-radius: 2px; overflow: hidden; }
  .bi-bar-fill { height: 100%; border-radius: 2px; transition: width 0.3s; }
  .bi-pct { font-size: 0.55rem; color: var(--text-muted); }

  /* GOALS */
  .goals-list { display: flex; flex-direction: column; gap: 0.5rem; }
  .goal-item { display: flex; flex-direction: column; gap: 0.15rem; }
  .gi-top { display: flex; justify-content: space-between; align-items: center; }
  .gi-name { font-size: 0.72rem; font-weight: 600; color: var(--text-primary); }
  .gi-pct { font-size: 0.68rem; font-weight: 700; color: var(--accent-purple); }
  .gi-bar { height: 4px; background: var(--bg-hover); border-radius: 2px; overflow: hidden; }
  .gi-bar-fill { height: 100%; background: var(--accent-purple); border-radius: 2px; transition: width 0.3s; }
  .gi-meta { display: flex; justify-content: space-between; font-size: 0.58rem; color: var(--text-muted); }

  /* TRANSFERS */
  .transfers-list { display: flex; flex-direction: column; }
  .tf-item { display: flex; align-items: center; justify-content: space-between; padding: 0.4rem 0; border-bottom: 1px solid var(--border-subtle); }
  .tf-item:last-child { border-bottom: none; }
  .tf-left { display: flex; flex-direction: column; gap: 0.05rem; }
  .tf-name { font-size: 0.72rem; font-weight: 500; color: var(--text-primary); }
  .tf-accounts { font-size: 0.58rem; color: var(--text-muted); }
  .tf-right { display: flex; align-items: center; gap: 0.5rem; }
  .tf-amount { font-size: 0.75rem; font-weight: 600; color: var(--accent-blue); }
  .tf-date { font-size: 0.58rem; color: var(--text-muted); }

  /* RESPONSIVE */
  @media (max-width: 1200px) {
    .main-grid { grid-template-columns: 180px 1fr; }
    .chart-row { grid-template-columns: 1fr 1fr; }
    .summary-row { grid-template-columns: repeat(3, 1fr); }
  }
  @media (max-width: 900px) {
    /* minmax(0, 1fr) so the single column can shrink to the viewport instead of
       being forced wide by a child (chart/table). */
    .main-grid { grid-template-columns: minmax(0, 1fr); }
    .col-left { display: none; }
    .chart-row { grid-template-columns: minmax(0, 1fr); }
    .summary-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .bottom-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  /* Phones: single-column stacking so nothing overflows horizontally, and leave
     room at the bottom for the quick-add FAB. (P4.14) */
  @media (max-width: 640px) {
    .summary-row { grid-template-columns: minmax(0, 1fr); }
    .bottom-row { grid-template-columns: minmax(0, 1fr); }
    .form-row { grid-template-columns: minmax(0, 1fr); }
    /* Stack the greeting above the date-range + theme toggle so the header
       doesn't crowd the fixed hamburger on phones. */
    .panel-header { flex-direction: column; align-items: stretch; gap: 0.6rem; }
    .header-right { flex-wrap: wrap; }
    /* Stack the donut chart above its category breakdown so the legend rows get
       the full card width (the side-by-side layout cropped the pct/amount). */
    .donut-layout { flex-direction: column; gap: 0.75rem; }
    .donut-chart-area { width: 100%; max-width: 200px; }
    .cat-breakdown { width: 100%; }
    /* The two big totals can be wide in MXN; let them wrap instead of overflow. */
    .chart-totals { flex-wrap: wrap; gap: 0.5rem 1.25rem; }
  }

  /* MODAL */
  .modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.6); display: flex; align-items: center; justify-content: center; z-index: 300; backdrop-filter: blur(3px); }
  .modal-content { background: var(--surface-glass); backdrop-filter: var(--material-blur); -webkit-backdrop-filter: var(--material-blur); border: 1px solid var(--border-default); border-radius: var(--radius-lg); width: 100%; max-width: 480px; box-shadow: 0 16px 48px rgba(0, 0, 0, 0.45); }
  .modal-header { display: flex; align-items: center; justify-content: space-between; padding: 0.85rem 1.2rem; border-bottom: 1px solid var(--border-subtle); }
  .modal-title { font-size: 0.95rem; font-weight: 600; color: var(--text-primary); margin: 0; }
  .modal-close { background: none; border: none; color: var(--text-muted); font-size: 1.3rem; cursor: pointer; }
  .modal-form { padding: 1.2rem; display: flex; flex-direction: column; gap: 0.85rem; }
  .form-field { display: flex; flex-direction: column; gap: 0.25rem; }
  .form-field label, .form-field .field-label { font-size: 0.7rem; font-weight: 600; color: var(--text-muted); text-transform: uppercase; }
  .modal-error { font-size: 0.7rem; color: var(--accent-red); background: var(--tag-red-bg); padding: 0.3rem 0.5rem; border-radius: var(--radius-sm); margin: 0; }
  .modal-actions { display: flex; gap: 0.5rem; justify-content: flex-end; }
  .btn-cancel { padding: 0.4rem 0.75rem; font-size: 0.75rem; background: none; border: 1px solid var(--border-default); border-radius: var(--radius-sm); color: var(--text-secondary); cursor: pointer; }
  .btn-submit { padding: 0.4rem 0.85rem; font-size: 0.75rem; font-weight: 600; border: none; border-radius: var(--radius-sm); color: #fff; cursor: pointer; }
  .btn-submit:disabled { opacity: 0.5; }
  .btn-red { background: var(--accent-red); }
  .btn-green { background: var(--accent-green); }
  .btn-blue { background: var(--accent-blue); }

  /* Segmented control for the attachment target type (transaction | transfer) */
  .attach-mode { display: flex; gap: 0.4rem; }
  .attach-mode button {
    flex: 1; padding: 0.4rem 0.5rem; font-size: 0.78rem; font-weight: 500;
    background: var(--bg-elevated); color: var(--text-secondary);
    border: 1px solid var(--border-default); border-radius: var(--radius-sm); cursor: pointer;
  }
  .attach-mode button.active { background: var(--tag-blue-bg); color: var(--accent-blue); border-color: var(--accent-blue); }
  .attach-mode button:disabled { opacity: 0.4; cursor: not-allowed; }
  .modal-success { padding: 2rem; text-align: center; color: var(--accent-green); font-weight: 500; font-size: 0.85rem; }
  .success-check { font-size: 1.5rem; display: block; margin-bottom: 0.5rem; }
  .clickable { cursor: pointer; transition: background 0.1s; }
  .clickable:hover { background: var(--bg-hover); }
  .form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 0.65rem; }
  .btn-danger-sm { padding: 0.35rem 0.6rem; font-size: 0.7rem; background: var(--tag-red-bg); color: var(--accent-red); border: 1px solid var(--accent-red); border-radius: var(--radius-sm); cursor: pointer; }
  .btn-danger-sm:hover { background: var(--accent-red); color: #fff; }
  .actions-right { display: flex; gap: 0.4rem; margin-left: auto; }
  .attach-filename { font-size: 0.65rem; color: var(--text-muted); margin-top: 0.2rem; display: block; }
  .toggle-label { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8rem; color: var(--text-primary); cursor: pointer; }
  .toggle-label input[type="checkbox"] { width: 1rem; height: 1rem; accent-color: var(--accent-purple); }

  /* Attachments in edit modal */
  .attachments-section { margin-top: 0.5rem; padding: 0.5rem; background: var(--bg-elevated); border-radius: var(--radius-sm); }
  .attachments-section .section-label { font-size: 0.65rem; font-weight: 600; color: var(--text-muted); text-transform: uppercase; display: block; margin-bottom: 0.3rem; }
  .attachment-row { display: flex; align-items: center; justify-content: space-between; padding: 0.25rem 0; }
  .att-name { font-size: 0.7rem; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
  .att-download { font-size: 0.8rem; color: var(--accent-blue); text-decoration: none; padding: 0.15rem 0.4rem; background: var(--tag-blue-bg); border-radius: var(--radius-sm); font-weight: 600; border: none; cursor: pointer; }
</style>
