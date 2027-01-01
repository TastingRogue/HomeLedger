import { sqliteTable, text, integer, real, uniqueIndex, index, primaryKey } from 'drizzle-orm/sqlite-core';

// ============================================
// USERS & AUTH
// ============================================

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  email: text('email').notNull(),
  passwordHash: text('password_hash').notNull(),
  avatar: text('avatar'),
  name: text('name').notNull(),
  role: text('role', { enum: ['admin', 'user', 'viewer'] }).notNull().default('user'),
  // When true, the user cannot log in (admin can disable an account without deleting it).
  disabled: integer('disabled', { mode: 'boolean' }).notNull().default(false),
  // TOTP 2FA (P4.12): opt-in, offline (RFC 6238). Secret is stored on enrollment
  // but only becomes active once the user confirms a valid code (totpEnabled=1).
  totpSecret: text('totp_secret'),
  totpEnabled: integer('totp_enabled', { mode: 'boolean' }).notNull().default(false),
  // JSON array of sha256-hashed one-time recovery codes (shown once, in plaintext).
  totpBackupCodes: text('totp_backup_codes'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [
  uniqueIndex('users_email_unique').on(table.email),
]);

export const apiKeys = sqliteTable('api_keys', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  key: text('key').notNull(),
  // Scoped API keys (P4.13): JSON array of scope strings (e.g. ["read:transactions"]).
  // NULL or an empty array = full access (back-compat with pre-P4.13 keys).
  scopes: text('scopes'),
  createdAt: text('created_at').notNull(),
  lastUsedAt: text('last_used_at'),
  expiresAt: text('expires_at'),
}, (table) => [
  uniqueIndex('api_keys_key_unique').on(table.key),
  index('api_keys_user_id_idx').on(table.userId),
]);

/**
 * User-configured outbound webhooks (P4.13). Fire-and-forget POST to a
 * user-owned endpoint (e.g. Home Assistant, a local script) on domain events.
 */
export const webhooks = sqliteTable('webhooks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  url: text('url').notNull(),
  // Optional shared secret; when set, deliveries carry an HMAC-SHA256 signature.
  secret: text('secret'),
  // JSON array of subscribed event names (e.g. ["transaction.created"]).
  events: text('events').notNull(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  // Last-delivery bookkeeping (best-effort; surfaced in the UI).
  lastStatus: text('last_status'),
  lastAttemptAt: text('last_attempt_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [
  index('webhooks_user_id_idx').on(table.userId),
]);

export const refreshTokens = sqliteTable('refresh_tokens', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  token: text('token').notNull(),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
  // Session metadata (P4.12) so users can review + revoke individual sessions.
  userAgent: text('user_agent'),
  ip: text('ip'),
  lastUsedAt: text('last_used_at'),
}, (table) => [
  uniqueIndex('refresh_tokens_token_unique').on(table.token),
  index('refresh_tokens_user_id_idx').on(table.userId),
]);

// ============================================
// ACCOUNTS
// ============================================

export const accounts = sqliteTable('accounts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  type: text('type', { enum: ['Débito', 'Crédito', 'Inversión', 'Vales', 'Efectivo'] }).notNull(),
  bank: text('bank'),
  initialBalance: real('initial_balance').notNull().default(0),
  balanceLimit: real('balance_limit'),
  creditLimit: real('credit_limit'),
  // ── P4.2 credit-card statement modeling (credit accounts only; all optional) ──
  // Day of month (1–31) the statement closes and the payment is due.
  statementDay: integer('statement_day'),
  paymentDueDay: integer('payment_due_day'),
  // Annual percentage rate (e.g. 36.5 for 36.5%). Informational.
  apr: real('apr'),
  // Minimum payment for the current statement (user-entered).
  minimumPayment: real('minimum_payment'),
  status: text('status', { enum: ['Activo', 'Inactivo'] }).notNull().default('Activo'),
  currency: text('currency').notNull().default('MXN'),
  // P4.11 multi-currency: rate to convert this account's native amount into the
  // instance/base currency. 1 = same as base (default; single-currency no-op).
  rateMode: text('rate_mode').notNull().default('custom'),
  exchangeRate: real('exchange_rate').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [
  index('accounts_user_id_idx').on(table.userId),
  index('accounts_user_id_status_idx').on(table.userId, table.status),
]);

// ============================================
// CATEGORIES & SUBCATEGORIES
// ============================================

export const categories = sqliteTable('categories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  // Per-user model: every category is owned by a user (no shared/global rows).
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  // Stable identifier for the seeded default categories (e.g. 'uncategorized'),
  // independent of the displayed name/language. Null for user-created categories.
  key: text('key'),
  name: text('name').notNull(),
  icon: text('icon'),
  color: text('color'),
  type: text('type', { enum: ['Gasto', 'Ingreso', 'Ambos'] }).notNull().default('Ambos'),
  // Retained for schema compatibility; always false under the per-user model.
  isSystem: integer('is_system', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
}, (table) => [
  index('categories_user_id_idx').on(table.userId),
  index('categories_key_idx').on(table.key),
  // A user has at most one category per stable key (prevents duplicate seeding).
  uniqueIndex('categories_user_id_key_unique').on(table.userId, table.key),
]);

export const subcategories = sqliteTable('subcategories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  categoryId: integer('category_id').notNull().references(() => categories.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  createdAt: text('created_at').notNull(),
}, (table) => [
  index('subcategories_category_id_idx').on(table.categoryId),
]);

// ============================================
// TRANSACTIONS & SPLITS
// ============================================

export const transactions = sqliteTable('transactions', {
  fxRate: real('fx_rate'),
  fxSource: text('fx_source'),
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  accountId: integer('account_id').notNull().references(() => accounts.id, { onDelete: 'restrict' }),
  categoryId: integer('category_id').notNull().references(() => categories.id, { onDelete: 'restrict' }),
  subcategoryId: integer('subcategory_id').references(() => subcategories.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  amount: real('amount').notNull(),
  type: text('type', { enum: ['Ingreso', 'Gasto'] }).notNull(),
  date: text('date').notNull(),
  notes: text('notes'),
  // ── P4.1 richer transaction model (all additive/optional) ──
  // Payee / merchant, separate from the free-text name/notes.
  merchant: text('merchant'),
  // Finer classification WITHOUT touching `type` (balance sums by type, so a
  // refund is still an 'Ingreso' with subtype 'refund'). null = plain income/expense.
  subtype: text('subtype', { enum: ['refund', 'reimbursement', 'adjustment'] }),
  // Cleared/reconciled against a statement. Default false (not yet reconciled).
  reconciled: integer('reconciled', { mode: 'boolean' }).notNull().default(false),
  // Lifecycle: a manually-entered tx already happened → 'posted'; imports may
  // mark 'pending' until they clear.
  status: text('status', { enum: ['pending', 'posted'] }).notNull().default('posted'),
  // Stable id from an imported source (bank reference), used for dedupe on re-import.
  externalId: text('external_id'),
  attachmentId: integer('attachment_id'),
  // P4.4: the import session that created this row (null for manual entries).
  // Enables "undo import" (reverse exactly the rows a session inserted). Plain
  // integer at the DB level (SQLite ADD COLUMN can't add a FK), enforced by the app.
  importId: integer('import_id'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [
  index('transactions_user_id_idx').on(table.userId),
  index('transactions_account_id_idx').on(table.accountId),
  index('transactions_category_id_idx').on(table.categoryId),
  index('transactions_date_idx').on(table.date),
  index('transactions_user_id_date_idx').on(table.userId, table.date),
  index('transactions_user_id_type_idx').on(table.userId, table.type),
  // Composite for AccountService.calculateBalance's per-account income/expense
  // SUMs (filter account_id AND type). Added in migration 0006.
  index('transactions_account_id_type_idx').on(table.accountId, table.type),
  // P4.1: fast lookup for import dedupe by source id (scoped per user+account).
  index('transactions_user_id_external_id_idx').on(table.userId, table.externalId),
  // P4.4: fast lookup for undo-import (all rows a session created).
  index('transactions_import_id_idx').on(table.importId),
]);

export const transactionSplits = sqliteTable('transaction_splits', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  transactionId: integer('transaction_id').notNull().references(() => transactions.id, { onDelete: 'cascade' }),
  categoryId: integer('category_id').notNull().references(() => categories.id, { onDelete: 'restrict' }),
  amount: real('amount').notNull(),
  note: text('note'),
}, (table) => [
  index('transaction_splits_transaction_id_idx').on(table.transactionId),
]);

// ============================================
// TAGS (P4.1 Phase 2) — reusable per-user labels + M2M join to transactions
// ============================================

export const tags = sqliteTable('tags', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  color: text('color'),
  createdAt: text('created_at').notNull(),
}, (table) => [
  index('tags_user_id_idx').on(table.userId),
  // A user can't have two tags with the same name (case-sensitive at the DB
  // level; the service normalizes/trims before comparing).
  uniqueIndex('tags_user_id_name_unique').on(table.userId, table.name),
]);

export const transactionTags = sqliteTable('transaction_tags', {
  transactionId: integer('transaction_id').notNull().references(() => transactions.id, { onDelete: 'cascade' }),
  tagId: integer('tag_id').notNull().references(() => tags.id, { onDelete: 'cascade' }),
}, (table) => [
  // Composite PK: a tag is attached to a transaction at most once.
  primaryKey({ columns: [table.transactionId, table.tagId] }),
  index('transaction_tags_transaction_id_idx').on(table.transactionId),
  index('transaction_tags_tag_id_idx').on(table.tagId),
]);

// ============================================
// TRANSACTION AUDIT (P4.1 Phase 3) — who/when changed what
// ============================================

export const transactionAudit = sqliteTable('transaction_audit', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  // Nullable + `set null` (NOT cascade) on purpose: a `deleted` audit row must
  // survive after its transaction is gone. Kept scoped by userId regardless.
  transactionId: integer('transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  action: text('action', { enum: ['created', 'updated', 'deleted'] }).notNull(),
  // JSON: for 'updated', a { field: { from, to } } diff; for 'created'/'deleted'
  // a snapshot of the relevant fields. Null when there's nothing meaningful.
  changes: text('changes', { mode: 'json' }),
  createdAt: text('created_at').notNull(),
}, (table) => [
  index('transaction_audit_transaction_id_idx').on(table.transactionId),
  index('transaction_audit_user_id_idx').on(table.userId),
]);

// ============================================
// TRANSFERS
// ============================================

export const transfers = sqliteTable('transfers', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  sourceAccountId: integer('source_account_id').notNull().references(() => accounts.id, { onDelete: 'restrict' }),
  destinationAccountId: integer('destination_account_id').notNull().references(() => accounts.id, { onDelete: 'restrict' }),
  name: text('name').notNull(),
  // Amount that LEAVES the source account, in the source account's currency.
  amount: real('amount').notNull(),
  // P4.11: amount that ENTERS the destination account, in the destination's
  // currency. NULL → same currency, use `amount` for both legs (back-compat).
  destinationAmount: real('destination_amount'),
  date: text('date').notNull(),
  notes: text('notes'),
  createdAt: text('created_at').notNull(),
}, (table) => [
  index('transfers_user_id_idx').on(table.userId),
  index('transfers_source_account_id_idx').on(table.sourceAccountId),
  index('transfers_destination_account_id_idx').on(table.destinationAccountId),
  index('transfers_date_idx').on(table.date),
]);

// ============================================
// BUDGETS
// ============================================

export const budgets = sqliteTable('budgets', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  period: text('period', { enum: ['monthly', 'weekly'] }).notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  // ── P4.3 envelope budgeting (persisted; were previously hardcoded on read) ──
  // When true, unused budget carries over to the next period (see processRollover).
  rolloverEnabled: integer('rollover_enabled', { mode: 'boolean' }).notNull().default(false),
  // % of the allocation at which a "near limit" warning alert fires (0–100).
  alertThreshold: real('alert_threshold').notNull().default(80),
  expectedIncome: real('expected_income'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [
  index('budgets_user_id_idx').on(table.userId),
  index('budgets_user_id_period_idx').on(table.userId, table.period),
]);

export const budgetCategories = sqliteTable('budget_categories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  budgetId: integer('budget_id').notNull().references(() => budgets.id, { onDelete: 'cascade' }),
  categoryId: integer('category_id').notNull().references(() => categories.id, { onDelete: 'restrict' }),
  allocated: real('allocated').notNull(),
  rollover: real('rollover').notNull().default(0),
}, (table) => [
  index('budget_categories_budget_id_idx').on(table.budgetId),
  index('budget_categories_category_id_idx').on(table.categoryId),
]);

// P4.3 Phase C: budget allocations keyed by TAG (in addition to category).
// Mirrors budget_categories; spent is computed by joining transaction_tags.
export const budgetTags = sqliteTable('budget_tags', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  budgetId: integer('budget_id').notNull().references(() => budgets.id, { onDelete: 'cascade' }),
  tagId: integer('tag_id').notNull().references(() => tags.id, { onDelete: 'restrict' }),
  allocated: real('allocated').notNull(),
  rollover: real('rollover').notNull().default(0),
}, (table) => [
  index('budget_tags_budget_id_idx').on(table.budgetId),
  index('budget_tags_tag_id_idx').on(table.tagId),
]);

// ============================================
// SUBSCRIPTIONS
// ============================================

export const subscriptions = sqliteTable('subscriptions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  accountId: integer('account_id').notNull().references(() => accounts.id, { onDelete: 'restrict' }),
  categoryId: integer('category_id').notNull().references(() => categories.id, { onDelete: 'restrict' }),
  name: text('name').notNull(),
  amount: real('amount').notNull(),
  cycle: text('cycle', { enum: ['Diario', 'Semanal', 'Mensual', 'Anual'] }).notNull(),
  endDate: text('end_date'),
  startDate: text('start_date').notNull(),
  nextPaymentDate: text('next_payment_date').notNull(),
  autoCharge: integer('auto_charge', { mode: 'boolean' }).notNull().default(false),
  status: text('status', { enum: ['Activa', 'Inactiva'] }).notNull().default('Activa'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [
  index('subscriptions_user_id_idx').on(table.userId),
  index('subscriptions_user_id_status_idx').on(table.userId, table.status),
  index('subscriptions_next_payment_date_idx').on(table.nextPaymentDate),
]);

// ============================================
// GOALS
// ============================================

export const goals = sqliteTable('goals', {
  trackingMode: text('tracking_mode', { enum: ['manual', 'accounts', 'monthly_expenses'] }).notNull().default('manual'),
  linkedAccountIds: text('linked_account_ids').notNull().default('[]'),
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  targetAmount: real('target_amount').notNull(),
  savedAmount: real('saved_amount').notNull().default(0),
  type: text('type', { enum: ['ListaDeseos', 'Deuda'] }).notNull(),
  deadline: text('deadline'),
  status: text('status', { enum: ['Activa', 'Completada'] }).notNull().default('Activa'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [
  index('goals_user_id_idx').on(table.userId),
  index('goals_user_id_status_idx').on(table.userId, table.status),
]);

// ============================================
// RULES (Auto-categorization)
// ============================================

export const rules = sqliteTable('rules', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  priority: integer('priority').notNull().default(0),
  conditions: text('conditions', { mode: 'json' }).notNull(),
  actions: text('actions', { mode: 'json' }).notNull(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  matchCount: integer('match_count').notNull().default(0),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [
  index('rules_user_id_idx').on(table.userId),
  index('rules_user_id_priority_idx').on(table.userId, table.priority),
]);

// ============================================
// IMPORTS
// ============================================

export const imports = sqliteTable('imports', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  filename: text('filename').notNull(),
  parser: text('parser').notNull(),
  // 'reverted' (P4.4): a completed import whose inserted rows were undone.
  status: text('status', { enum: ['pending', 'completed', 'failed', 'reverted'] }).notNull().default('pending'),
  recordCount: integer('record_count'),
  createdAt: text('created_at').notNull(),
}, (table) => [
  index('imports_user_id_idx').on(table.userId),
]);

// ============================================
// ATTACHMENTS
// ============================================

export const attachments = sqliteTable('attachments', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  transactionId: integer('transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
  transferId: integer('transfer_id').references(() => transfers.id, { onDelete: 'set null' }),
  filename: text('filename').notNull(),
  originalName: text('original_name'),
  mimeType: text('mime_type').notNull(),
  size: integer('size').notNull(),
  path: text('path').notNull(),
  createdAt: text('created_at').notNull(),
}, (table) => [
  index('attachments_user_id_idx').on(table.userId),
  index('attachments_transaction_id_idx').on(table.transactionId),
  index('attachments_transfer_id_idx').on(table.transferId),
]);

// ============================================
// ASSETS & LIABILITIES (Net Worth)
// ============================================

export const assets = sqliteTable('assets', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  value: real('value').notNull(),
  type: text('type').notNull(),
  notes: text('notes'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [
  index('assets_user_id_idx').on(table.userId),
]);

export const liabilities = sqliteTable('liabilities', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  balance: real('balance').notNull(),
  type: text('type').notNull(),
  notes: text('notes'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [
  index('liabilities_user_id_idx').on(table.userId),
]);

export const networthSnapshots = sqliteTable('networth_snapshots', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  totalAssets: real('total_assets').notNull(),
  totalLiabilities: real('total_liabilities').notNull(),
  netWorth: real('net_worth').notNull(),
  date: text('date').notNull(),
  createdAt: text('created_at').notNull(),
}, (table) => [
  index('networth_snapshots_user_id_idx').on(table.userId),
  index('networth_snapshots_user_id_date_idx').on(table.userId, table.date),
]);

// ============================================
// LOANS & LOAN PAYMENTS
// ============================================

export const loans = sqliteTable('loans', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  principal: real('principal').notNull(),
  interestRate: real('interest_rate').notNull(),
  term: integer('term').notNull(),
  remainingAmount: real('remaining_amount').notNull(),
  startDate: text('start_date').notNull(),
  status: text('status', { enum: ['active', 'paid'] }).notNull().default('active'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [
  index('loans_user_id_idx').on(table.userId),
  index('loans_user_id_status_idx').on(table.userId, table.status),
]);

export const loanPayments = sqliteTable('loan_payments', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  loanId: integer('loan_id').notNull().references(() => loans.id, { onDelete: 'cascade' }),
  amount: real('amount').notNull(),
  principal: real('principal').notNull(),
  interest: real('interest').notNull(),
  date: text('date').notNull(),
  createdAt: text('created_at').notNull(),
}, (table) => [
  index('loan_payments_loan_id_idx').on(table.loanId),
  index('loan_payments_date_idx').on(table.date),
]);

// ============================================
// ALERTS
// ============================================

export const budgetComparisonRules = sqliteTable('budget_comparison_rules', {
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  categoryId: integer('category_id').notNull().references(() => categories.id, { onDelete: 'cascade' }),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(false),
  percentThreshold: real('percent_threshold').notNull().default(20),
  minimumDifference: real('minimum_difference').notNull().default(10),
}, table => [primaryKey({ columns: [table.userId, table.categoryId] })]);

export const alerts = sqliteTable('alerts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  severity: text('severity').notNull(),
  data: text('data', { mode: 'json' }),
  isRead: integer('is_read', { mode: 'boolean' }).notNull().default(false),
  hash: text('hash').notNull(),
  createdAt: text('created_at').notNull(),
}, (table) => [
  uniqueIndex('alerts_hash_unique').on(table.hash),
  index('alerts_user_id_idx').on(table.userId),
  index('alerts_user_id_is_read_idx').on(table.userId, table.isRead),
]);

// ============================================
// CREDIT SUBSCRIPTIONS (Join Table)
// ============================================

export const creditSubscriptions = sqliteTable('credit_subscriptions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  accountId: integer('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  subscriptionId: integer('subscription_id').notNull().references(() => subscriptions.id, { onDelete: 'cascade' }),
}, (table) => [
  index('credit_subscriptions_account_id_idx').on(table.accountId),
  index('credit_subscriptions_subscription_id_idx').on(table.subscriptionId),
  uniqueIndex('credit_subscriptions_account_subscription_unique').on(table.accountId, table.subscriptionId),
]);


