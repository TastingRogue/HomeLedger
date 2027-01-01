# HomeLedger — User Manual

> 🌐 **Español:** [USER_MANUAL.es.md](USER_MANUAL.es.md)

A complete guide to every feature in HomeLedger. This manual covers the web
interface (the same UI whether you run Docker, the Home Assistant add-on, or the
desktop app). All screenshots use demo data; no real financial information is
shown.

**Language note.** HomeLedger supports English, Spanish, Brazilian Portuguese (pt-BR), German, French, Italian, Dutch, Polish, Japanese, Simplified Chinese, Korean, Russian and Turkish. Every label
adapts to your chosen language in Settings. This manual uses the English labels;
the Spanish equivalents appear on-screen when Spanish is selected.

---

## Table of Contents

1. [Getting Started](#1-getting-started)
2. [Dashboard](#2-dashboard)
3. [Accounts](#3-accounts)
4. [Transactions](#4-transactions)
5. [Transfers](#5-transfers)
6. [Subscriptions](#6-subscriptions)
7. [Goals](#7-goals)
8. [Budgets](#8-budgets)
9. [Loans](#9-loans)
10. [Categories](#10-categories)
11. [Rules (Auto-Categorization)](#11-rules-auto-categorization)
12. [Reports](#12-reports)
13. [Net Worth](#13-net-worth)
14. [Receipts & Invoices](#14-receipts--invoices)
15. [Bank Import](#15-bank-import)
16. [Search](#16-search)
17. [Alerts](#17-alerts)
18. [Calendar](#18-calendar)
19. [Quick Register](#19-quick-register)
20. [Backup & Restore](#20-backup--restore)
21. [Settings](#21-settings)
22. [Security (2FA, Sessions, App Lock)](#22-security)
23. [API Keys & Webhooks (Developer)](#23-api-keys--webhooks)
24. [Admin Panel](#24-admin-panel)
25. [PWA / Offline Mode](#25-pwa--offline-mode)
26. [Home Assistant Integration](#26-home-assistant-integration)

---

## 1. Getting Started

### First Login

1. Open HomeLedger in your browser (default `http://localhost:3000`).
2. **The first user to register becomes the admin.** Use the Register page to
   create your account (name, email, password).
3. After registration you are logged in automatically and land on the Dashboard.

### Navigation

The **sidebar** on the left groups all pages into four sections:

| Section | Pages |
|---|---|
| **Navigation** | Dashboard, Search, Accounts, Transactions, Transfers, Subscriptions |
| **Planning** | Goals, Budgets, Loans |
| **Analysis** | Categories, Rules, Reports, Net Worth, Receipts, Alerts |
| **Configuration** | Settings, Import bank file, Backups |

On **mobile**, the sidebar collapses behind a hamburger (☰) button. A **floating
"+" button** (bottom-right) is always visible and opens the [Quick Register](#19-quick-register)
screen for fast expense entry.

### Currency & Language

HomeLedger uses a **base currency per install** (e.g. MXN, USD, EUR). The
admin sets it during setup or in Settings. Individual accounts can optionally
carry a different currency with an exchange rate (see [Accounts](#3-accounts)),
and cross-account aggregations convert to the base currency.

Each user can change their language at any time in Settings.

---

## 2. Dashboard

Use the arrows or select the month to review a completed month. Choose **This month** to return. Income, expenses, savings, budget, charts and recent activity follow the selection. Account balances, goals, alerts and upcoming payments remain current.

Your financial home. Everything updates in real time as you add data.

### Summary Cards

| Card | What it shows |
|---|---|
| **Net Worth** | Total debit/cash/investment balances minus credit-card debt |
| **Available** | Total across checking and savings accounts |
| **Monthly Income** | Sum of income transactions this month (% change vs. last month) |
| **Monthly Expenses** | Sum of expense transactions this month (% change vs. last month) |
| **Budget Remaining** | This month’s allocations plus rollover minus spending, using the All Categories overview (transactions counted once) |

### Charts

- **Cash flow** — cumulative income and expenses through today. Today groups
  by hour, week by weekday, and month by day. In the monthly view, enable
  **Forecast (dotted)** for future recorded transactions and upcoming subscription
  payments, or **Previous month (dashed)** to compare totals by day of month.
  Forecasts are estimates, not posted transactions; account exchange rates apply.
- **Expenses by Category** — doughnut chart with its own period selector.

### Quick Actions

Buttons at the top of the dashboard open modal dialogs for common tasks without
leaving the page:

- **Add Expense / Add Income** — name, amount, account, category.
- **Transfer** — move money between accounts.
- **Add Goal** — create a savings goal.
- **Attach Receipt** — upload a file and link it to a transaction or transfer.

### Inline Editing

Click any recent **transaction**, **transfer**, or upcoming **subscription** in
the dashboard cards to open an edit modal where you can modify or delete it
directly.

---

## 3. Accounts

Open **Inactive accounts** and choose **Reactivate** to bring an account back with its balance and history. If another active account has the same name, rename the inactive one first.

Manage all your financial accounts in one place.

### Account Types

| Type | Description |
|---|---|
| Debit (Débito) | Checking and debit-card accounts |
| Credit (Crédito) | Credit cards — tracks utilization and statement info |
| Investment (Inversión) | Investment/brokerage accounts |
| Vouchers (Vales) | Meal vouchers, gift cards |
| Cash (Efectivo) | Cash on hand |

### Creating an Account

1. Click **New Account**.
2. Fill in: **name**, **type**, **bank** (optional), **initial balance**.
3. **Currency & exchange rate** (optional): if this account uses a different
   currency than the base, choose a shared or custom rate. Individual amounts remain in the account currency.

### Credit-Card Fields (for Crédito accounts)

| Field | Purpose |
|---|---|
| Credit Limit | Maximum credit line |
| Statement Day | Day of month the statement closes |
| Payment Due Day | Day of month the payment is due |
| APR | Annual percentage rate (informational) |
| Minimum Payment | Current minimum payment amount |

The card detail view shows **credit utilization** (owed / limit), **health
status** (healthy / moderate / critical), linked subscriptions, and a
**statement summary** with payments made.

### Deactivating

Deactivate an account to hide it from active lists without deleting its history.

---

## 4. Transactions

The core of your ledger. Every income and expense lives here.

### Creating a Transaction

1. Click **New Transaction** (or use [Quick Register](#19-quick-register)).
2. Fill in:
   - **Name** — what the transaction is for.
   - **Amount** — the monetary value.
   - **Type** — Income or Expense.
   - **Account** — which account it belongs to.
   - **Category** — the spending/income category.
   - **Date** — defaults to now.
3. Optional fields: **merchant** (the payee/store), **subcategory**, **notes**,
   **subtype** (refund / reimbursement / adjustment), **status** (pending or
   posted), **reconciled** flag.

### Tags

Tags are a flexible, per-user labeling system independent of categories.

- Create tags from the transaction form or the Tags page.
- A transaction can have **multiple tags** (e.g. "vacation", "shared").
- Tags can have a color for visual grouping.
- You can filter transactions by tag and build [budgets by tag](#8-budgets).

### Splitting a Transaction

Split one transaction across multiple categories (e.g. a grocery receipt with
food + household items):

1. Open a transaction and click **Split**.
2. Add rows: category + amount + optional note. The amounts must sum to the
   transaction total.
3. Save. The splits replace any previous split.

### Audit History

Every transaction keeps a history of changes: who created it, when it was
edited, and what fields changed (old → new values). View it from the transaction
detail.

### Filters & Views

- Filter by: account, category, type, date range, reconciled, status, subtype,
  tag.
- Toggle between **card view** (grouped by month) and **table view**.
- **CSV Export**: download the full filtered dataset as a CSV file (UTF-8 with
  BOM for Excel compatibility).

---

## 5. Transfers

Move money between your own accounts without creating income or expense
transactions.

### Creating a Transfer

1. Click **New Transfer**.
2. Fill in: **name**, **amount**, **date**, **source account**, **destination
   account** (must differ from source).
3. **Cross-currency transfers**: if the source and destination have different
   currencies, an additional **destination amount** field appears — enter the
   amount that arrives in the destination's currency. The source amount leaves in
   the source currency; each side is tracked natively.

Deleting a transfer reverses the movement on both accounts.

---

## 6. Subscriptions

Track recurring payments and never miss a due date.

### Creating a Subscription

- **Name**, **amount**, **start date** (= first charge), **cycle** (daily / weekly /
  monthly / yearly), **account**, **category**.
- **End date** is optional. A payment on that date is included. For a price change on April 1, end the old plan on March 31 and start the new one on April 1. Previous payments stay intact.
- **Auto-charge**: when enabled, the system automatically creates a
  transaction on each due date. If the app was offline or stopped, it **catches
  up** on all missed cycles when it restarts (one transaction per missed period).

### Calendar & Insights

- Daily recurrence uses a fixed amount per day; it does not calculate interest from a changing balance. Annual projections use 365 daily payments (52 weekly, 12 monthly or one yearly). With an end date the projection counts remaining payments in the next year.
- Automatic payments use **Income** for income-only categories and **Expense** for expense or mixed categories. This applies to new payments, including overdue payments; it does not rewrite existing transactions.

- **Calendar** (sidebar → Subscriptions → Calendar): a monthly grid showing
  which days have subscription payments due, with an "upcoming" list sorted by
  urgency.
- **Insights** (P4.7): each subscription shows its annualized cost, total spent
  in the last 12 months, charge count, and detected price changes.

### Statuses

- **Active** — running, will charge if auto-charge is on.
- **Inactive** — paused, no charges.

---

## 7. Goals

Turn savings objectives into visible progress.

### Creating a Goal

In **Goals**, enter a name and amount. Choose how to track progress.

- **Manual contributions**. Record deposits and withdrawals. The forecast estimates when you will reach the target based on your savings rate.
- **Linked account balances**. Select one or more non-credit accounts. Their balances are added at current exchange rates, even if you deactivate them. A completed goal can reopen if the balance falls.
- **Monthly spending limit**. Tracks posted expenses across all accounts from the first day of the month through today. Transfers, pending transactions and future entries are excluded. The counter resets each month.

Automatic tracking never moves money. Switching back to manual tracking restores your previous contributions.

---

## 8. Budgets

Use budgets to compare your spending plan with recorded transactions. The Normal and Cyberpunk themes share the same controls and calculations.

### Monthly tracking

1. Choose a **month**. The default overview includes all your categories and overlapping budgets, with income and expenses grouped separately. Actual transactions are counted once within the calendar month. Allocations include each overlapping plan in full. Select an individual budget to view its original date range and edit allocations.
2. Compare **Plan** (optional expected income, planned expenses and projected savings) with **Actual** (all income and expenses recorded during that period, and their difference).
3. Read **Budgeted / Spent / Remaining** for each category. Click a budgeted amount to edit and save it inline. Click spending to inspect the transactions, including split amounts and conversion to the instance currency.

**Remaining** = allocations + carried-over funds − tracked spending. It is not a bank balance. Actual savings includes all expenses in the period, even categories without an allocation. Expected income is a forecast; it never creates a transaction.

### Comparing months and watching changes

The monthly overview includes **Previous month** and **Change** next to Actual. Click the previous amount to inspect its transactions, or the change to open six months of history. On narrow screens, these controls appear beneath each category. Historical activity works without a budget plan.

The current month is compared through today in the server timezone, excluding later-dated entries from the variation. Those entries still appear in the existing monthly Actual total, with a separate **Through today** amount when needed. By default the baseline is the previous full month. Choose **Same days of previous month** for a matching elapsed-day comparison; shorter months are capped at their last day. Completed months default to full calendar months. **Choose a month** selects any baseline month; **Choose dates** accepts a range of up to one year, or a single day when both dates match. Transaction details use that same range. Future months show **Not started** rather than a misleading decrease. Individual weekly/custom plans retain their exact dates; switch to the monthly overview for calendar comparisons.

A zero baseline shows **No prior amount**, never an infinite percentage. Income and expense categories remain separate. Each transaction uses its saved rate. Editing a current quote leaves historical comparisons unchanged.

In an expense category's history, select the **Spending change alerts** tab to opt in. Set both a minimum percentage increase and a minimum monetary difference in the instance currency. Both must be met and the previous amount must be greater than zero. The example previews the threshold before saving.

Checks run on save and hourly, comparing the last completed month and current month against their preceding full months. An in-progress month only alerts once it exceeds the entire previous month's total by both thresholds. There is no alert for a reduction or an unpaid bill. One alert per category/month is maintained; subsequent edits update or clear it without resetting its read state. Disabling a category's rule clears its change alerts on evaluation. Alerts link back to that category's history, in either theme. These are in-app spending notices, not detection of incorrect bank charges or a new email/push service.

The month fields use the themed calendar and open from the whole field. The copy dialog previews the selected plan's allocations, tags, alert threshold and rollover setting before review; category spending-change rules are managed separately.

### Creating or copying a plan

Click **New**, enter a name, optionally forecast income, and assign amounts to income and expense categories. New monthly budgets start on the first day of the selected month. You can still choose weekly periods or a custom start date.

**Copy previous month** lets you select a monthly budget starting in the preceding month and review its allocations before saving a new plan. It does not copy transactions or accumulated rollover, and does not overwrite an existing budget. Transactions already recorded in the new period automatically appear as actual spending.

### Advanced options

Tag allocations, the alert threshold and rollover remain available in **Advanced options**. Tag spending may overlap category spending: each expense (or split) is counted only once in spending totals, although each allocation line displays its own activity. Allocations for categories and tags are added together when planning, so avoid allocating the same money twice unintentionally.

Rollover carries unused amounts into a matching next-period budget when that budget exists. It adds available funds, not income. Editing an allocation preserves its existing rollover.

### Overspend alerts

The configured warning threshold defaults to 80%. A category's progress turns orange at that threshold and red when spending exceeds its available allocation, including rollover. Existing budget alert and webhook behavior remains available.

---

Income-category allocations determine planned income when present; the optional aggregate income forecast is used otherwise. Income balances show actual minus planned; expense balances show planned plus rollover minus actual. Income allocations do not roll over.

The copy dialog opens immediately and shows the source month and destination month. If the previous month has no monthly budget, choose another source month or use **Create from scratch**. Loading errors can be retried in the dialog. If the destination already has a plan, the dialog explains that a copy adds another plan to its monthly totals.

## 9. Loans

Track loans with amortization and payment recording.

### Creating a Loan

- **Name**, **principal** (original amount), **interest rate** (annual %),
  **term** (months), **start date**.

### Amortization Schedule

A table showing each month's payment breakdown: total payment, principal
portion, interest portion, and remaining balance.

### Recording Payments

Click **Record Payment**: enter amount, principal, interest, and date. The
loan's remaining balance updates, and payment history is visible on the loan
detail.

---

## 10. Categories

Organize your finances with categories and subcategories.

- Each user gets their own editable set of default categories at sign-up (in the
  instance's language). You can rename, recolor, add, or delete them freely.
- **Type**: Expense, Income, or Both — controls which category appears in
  expense vs. income forms.
- **Subcategories**: nest finer breakdowns under a parent category.
- **Expense Analysis**: a date-filtered breakdown showing per-category totals and
  percentages.
- A category can only be deleted if no transactions reference it.

---

## 11. Rules (Auto-Categorization)

Automate transaction categorization with an if-this-then-that rule engine.

### Creating a Rule

1. **Conditions**: match on fields like `name`, `merchant`, `amount`,
   `account`, `description`. Operators: contains, equals, startsWith,
   endsWith, greaterThan, lessThan, between, regex. Optional case-sensitivity.
2. **Actions**: what happens when a transaction matches:
   - `setCategory` / `setSubcategory` / `setType` — assign a category, subcategory, or change the type.
   - `addTag` — add a tag.
   - `flagReview` — mark for manual review.
   - `markRecurring` — flag as a recurring transaction.
   - `ignore` — skip the transaction.
3. Rules have a **priority** (lower = runs first) and an **enabled** toggle.

### Testing & Applying

- **Test** (dry-run): see which existing transactions would match and what
  actions would apply — without changing anything.
- **Apply to uncategorized**: run all enabled rules against transactions that
  haven't been categorized yet.

### Learning Suggestions

After you manually categorize a transaction, the system can **suggest a rule**
based on the merchant or name pattern. Accept the suggestion to auto-categorize
similar transactions in the future.

---

## 12. Reports

Analytics and visualizations for your finances.

### Available Reports

| Report | What it shows |
|---|---|
| **Dashboard** | Consolidated balance, monthly income/expenses, category breakdown, account health |
| **Cash Flow** | Income vs. expenses by month (6-month trends) |
| **Savings Rate** | How much of your income you're saving (savings / income) |
| **Debt Report** | Credit-card debt overview |
| **Credit Utilization** | Per-card and overall utilization (owed / limit) |
| **Merchant Report** | Spending grouped by merchant/payee, ranked by total |
| **Month Comparison** | Side-by-side bars comparing consecutive months |

### Custom Saved Reports

Create and save custom report configurations with a name and type so you can
return to them later without reconfiguring filters.

---

## 13. Net Worth

Track your total financial picture over time.

### Current Net Worth

Shows:
- **Total Assets** — account balances + manually-entered asset values.
- **Total Liabilities** — credit-card debt + manually-entered liabilities.
- **Net Worth** = assets − liabilities.

### Assets & Liabilities

Add items that aren't bank accounts (e.g. a car, a mortgage, property):
- **Name**, **value/balance**, **type** (property, vehicle, other…), **notes**.

### History Chart

A line chart of net-worth snapshots over time. Period selector: 1 month, 6
months, 1 year, 5 years, or all time.

---

## 14. Receipts & Invoices

Upload receipts, run OCR, and turn them into transactions.

### Uploading

- **Choose file**: pick an image (JPG, PNG, WEBP, GIF), PDF, or XML (CFDI).
- **Drag and drop**: drop one or many files anywhere on the page. Each file is
  uploaded and analyzed automatically, with a status line per file. Files that
  aren't allowed (wrong type, over 10 MB) are listed as skipped, and one failure
  never stops the rest.
- **Upload several**: the same multi-file upload from a file picker, for when you
  can't drag and drop. If the **Upload** dialog is open, a dropped file goes into
  that dialog so you can link it to a transaction.
- **Take photo** 📷: on mobile, opens the rear camera directly. The photo flows
  through the same upload → server-side OCR pipeline.

### Analysis

After uploading, click **Analyze**:
- **Images**: server-side OCR (Tesseract, Spanish + English) extracts text.
- **PDFs**: text extraction. If the PDF is a scan (no embedded text), its first
  3 pages are converted to images and read with OCR; these show as
  **Scanned PDF (OCR)** in the Source column.
- **XML (CFDI)**: parses the Mexican digital invoice structure — extracts UUID,
  issuer RFC/name, IVA/tax, line items, and totals.

Extracted fields: merchant, date, subtotal, tax, total, currency, RFC, UUID.
All are editable if the OCR got something wrong.

### Item-Level Categorization

For receipts with line items (common in CFDI), you can assign a category to each
item individually.

### Creating a Transaction from a Receipt

Click **Create Transaction**: pick an account and category. If ≥2 line items are
categorized and their totals match the receipt total, the transaction is
automatically **split** by those categories. The CFDI UUID is stored as the
transaction's external ID, so re-importing the same invoice is caught by
duplicate detection.

---

## 15. Bank Import

Import bank statements to bulk-add transactions.

### Supported Formats

CSV, XLSX, XLS, OFX, QIF — with built-in parsers for **BBVA**, **Santander**,
and **Nu Mexico**. A generic parser handles standard CSV layouts.

### Moving from Actual Budget or Firefly III

Export transactions with English headers, one account and currency per CSV. Exclude transfers and record them separately. Use automatic detection, choose the matching account, then check dates, amounts and duplicates in the preview before confirming.

- **Actual Budget** uses signed amounts. Check the account currency yourself, as the file may omit it.
- **Firefly III** accepts withdrawals and deposits. HomeLedger checks the currency before saving.

This imports transactions only. Set up budgets, categories and rules separately.

### Import Flow

1. **Upload**: select a file and optionally pick a bank parser and target
   account.
2. **Preview**: the system normalizes merchants, dates, and currencies, then
   shows each row tagged as:
   - **New** — will be imported.
   - **Duplicate** — matches an existing transaction (by external ID or
     date+amount+name heuristic) — skipped.
   - **Pending Match** — matches an existing "pending" transaction that will be
     updated to "posted".
3. **Confirm**: choose the account (auto-detected if possible) and an optional
   default category. Selected rows are imported; duplicates are skipped.

### Import History & Undo

- **History**: view past imports with counts.
- **Undo**: reverse an import, removing all transactions it created.

---

## 16. Search

A **global search** across transactions, receipts, and subscriptions.

- Type a query in the search box to find matches by name, merchant, notes,
  RFC, UUID, or description.
- **Filters**: narrow by type (transaction / receipt / subscription), account,
  category, merchant, tag, amount range (min/max), transaction type
  (income/expense), and date range.
- Results are grouped by entity type with a total count.

---

## 17. Alerts

Automatic notifications about important financial events.

### Alert Types

| Type | Severity | When it triggers |
|---|---|---|
| **Low Balance** | Warning | An account balance drops below a threshold |
| **High Credit Utilization** | Warning | Credit-card utilization exceeds a threshold |
| **Payment Due** | Warning | A subscription payment is due within 3 days |
| **Payment Overdue** | Critical | A subscription payment date has passed |
| **Goal Completed** | Info | A savings goal reaches 100% |
| **Budget Threshold** | Warning | Spending crosses the budget's alert threshold |
| **Budget Exceeded** | Critical | Spending exceeds the budget allocation |

### Managing Alerts

- **Mark read** / **Mark all read**.
- **Delete** individual alerts or select **Delete all alerts** and confirm the count. This includes read and unread alerts hidden by filters. Your alert settings stay active, so ongoing conditions may trigger new alerts.
- **Evaluate now**: manually trigger alert evaluation (normally runs hourly).
- **Settings**: toggle each alert type on/off.

---

## 18. Calendar

A monthly calendar view of **subscription payment dates**.

- Navigate between months with ◀ / ▶ or jump to **Today**.
- Days with payments show colored dots (up to 2 visible + a "+N" overflow).
- The side panel lists the next 8 upcoming payments sorted by urgency, with
  special styling for payments due within 3 days.

---

## 19. Quick Register

Quick Entry opens in a popup over the current view. The normal theme uses the
steps below; Cyberpunk presents details, categories and preview together in a
responsive layout. Both save the same transaction data.

A mobile-first, 3-step keypad for recording a transaction in under 5 seconds.

### Step 1 — Amount

- Toggle **Expense** / **Income**.
- Type the amount on the on-screen numeric keypad. Supports decimals (up to 2
  places).
- Tap **Next**.

### Step 2 — Account & Category

- Pick an account and a category from a grid. **Recently used** items float to
  the top (remembered per device).
- Tap **Next**.

### Step 3 — Confirm

- Review the summary. Optionally type a **name** (if left blank, the category
  name is used).
- Tap **Register**. A confirmation toast appears, and the form resets to step 1
  for rapid repeat entry.

**Tip.** Access Quick Register from the **"+" floating button** visible on every
page, or bookmark `/registro-rapido`.

---

## 20. Backup & Restore

Open **Backups** from the sidebar in either theme. **My data · JSON** downloads
or restores your own finances and receipt files. Administrators also see
**All users · Database** for scheduled copies and whole-database recovery.
Bank transaction uploads are separate under **Import bank file**.

### JSON Export / Import (per user)

- **Export**: download your full data as a JSON file (accounts, transactions,
  transfers, categories, subcategories, tags, subscriptions, goals, budgets,
  loans, attachments, receipts).
- **Import** (destructive replace):
  1. Upload a JSON backup file.
  2. **Preview** (dry-run): see per-entity counts and warnings before any
     changes. Rows with broken references are flagged.
  3. **Confirm**: replaces your current data. IDs are remapped safely — a backup
     from one instance never collides with another user's data.

### Admin: Whole-Database Snapshots

Admins can manage gzip snapshots of the entire SQLite database:
- **Create Snapshot** — takes one now (also runs retention cleanup).
- **List** — see available snapshots.
- **Restore** — replaces the database for ALL users (destructive). Use with
  care.
- **Download** a snapshot, or **Delete** selected/all listed snapshots after confirmation.
- In **Backups → All users · Database**, enable or disable automation, choose hourly, daily (03:00), weekly (Sunday 03:00), or monthly (day 1, 03:00), and set retention (1–365 snapshots). The displayed timezone is used. Saved settings override the environment defaults; custom cron schedules still use `BACKUP_CRON`.
- Snapshots contain the database for all users, **not attachment files**. Back up the whole data volume for disaster recovery. Portable JSON exports include the exporting user’s supported attachments.
- An external backup tool can fetch `GET /api/v1/backup/snapshots` and download each listed file from `GET /api/v1/backup/snapshots/{name}/download` using an admin API key with `read:*`. Store the key as a secret and use HTTPS for remote access. This is a pull API, not an FTP or cloud-upload integration.

To restore a downloaded `.db.gz`, open **Backups → All users · Database → Restore from file**. Select the file (maximum 64 MiB compressed); HomeLedger validates its integrity and compatibility and shows the user and account counts. No live data changes at this stage. Type `RESTORE` and confirm to replace the database. Canceling keeps the uploaded copy in the list. After restoring, use the users and passwords from the backup. Receipt files must be recovered separately.

---

## 21. Settings

Open **Settings** from the sidebar (gear icon).

### Profile Tab

Choose **View profile** in the menu to edit your name or add or remove a photo. Save your changes. Use a PNG, JPEG or WebP up to 1 MB and 16 megapixels.

- Edit your **name**. Email and role are read-only.
- **Language**: choose English, Spanish, Brazilian Portuguese, German, French, Italian, Dutch, Polish, Japanese, Simplified Chinese, Korean, Russian or Turkish (takes effect immediately).
- **Interface design**: Normal or Cyberpunk 2077, applied instantly and saved in this browser.
- **Theme**: Dark or Light for the Normal design. Cyberpunk uses its own dark palette and preserves your previous preference.

### Data Tab

- Links to the [Backups](#20-backup--restore) page and shows database info (SQLite,
  version).

---

## 22. Security

All security features live in the **Security** tab of Settings.

### Change Password

Enter your current password, then a new one (minimum 8 characters) with
confirmation.

### Two-Factor Authentication (2FA)

HomeLedger supports **offline TOTP** (Time-based One-Time Password) — works
with any authenticator app (Google Authenticator, Aegis, etc.) and requires no
internet connection.

**To enable:**
1. Click **Enable** in the 2FA section.
2. Add the displayed secret key to your authenticator app (or scan the
   `otpauth://` URI).
3. Enter the 6-digit code from your app to **confirm** — this activates 2FA.
4. **Save your backup codes** — 10 one-time codes are shown (each works once).
   Store them somewhere safe; they won't be shown again.

**At login**, after entering your email and password, a second step asks for the
6-digit code from your authenticator (or a backup code).

**To disable**, enter a valid code or backup code.

### Active Sessions

View all devices/browsers where you're logged in:
- Each session shows IP address, user agent, last used time, and whether it's
  the current session.
- **Revoke** any individual session (revoking the current one logs you out).
- **Close All Sessions** logs out everywhere.

### App Lock (Optional)

A local, opt-in lock that gates the app on this device:
- **Biometric** (WebAuthn): uses your device's fingerprint or face recognition.
- **PIN** (4–8 digits): fallback when biometrics aren't available.

This is a convenience lock (like a phone app-lock). It does **not** replace your
login session or affect the server. The active session tokens remain accessible
to someone with access to your browser profile or developer tools. Sign out to
end your session; the local lock is not protection against that level of access.

---

## 23. API Keys & Webhooks

**Try an import without saving.** In **Settings → API**, choose an account and enter a sample payment. Preview the category, then copy a JSON, cURL, PowerShell or Python example or download the n8n workflow. [Learn how to import and retry safely](AUTOMATION.md).

The **API** tab in Settings lets you integrate HomeLedger with other tools.

### API Keys

Create keys to access the REST API programmatically (via the `X-API-Key`
header).

1. Click **Create Key**, give it a name.
2. **Scopes** (optional): select which permissions the key has (e.g.
   `read:transactions`, `write:accounts`). If you select none, the key has
   **full access**. A scoped key can only use the resources it was granted
   (`read:x` to read, `write:x` to change; `write:x` includes `read:x`). It
   cannot reach anything else, including creating other API keys. The Home
   Assistant status/sensor endpoints need `read:reports`; creating transactions
   needs `write:transactions`.
3. The raw key is shown **once** — copy it. After closing, only metadata (name,
   scopes, last used) is visible.
4. **Revoke** a key to permanently invalidate it.

**API documentation** is available at `/api/docs` (Swagger UI) — a link is shown
in the API tab.

### Webhooks

Send real-time event notifications to your own endpoints (e.g. Home Assistant, a
local script, or any HTTP server).

1. Click **Add Webhook**.
2. **URL**: the HTTP(S) endpoint to POST to.
3. **Secret** (optional): when set, each delivery includes an
   `X-HomeLedger-Signature: sha256=<hex>` header (HMAC-SHA256 of the body) so
   you can verify authenticity.
4. **Events**: pick which events trigger a delivery:
   - `transaction.created` — a new transaction was created.
   - `budget.exceeded` — a budget line exceeded its allocation.
   - `goal.completed` — a savings goal reached 100%.
   - `subscription.upcoming` — a subscription payment is due soon (≤3 days).
5. **Enabled** toggle.
6. **Test** button sends a test event to verify connectivity.

Deliveries are **fire-and-forget** (non-blocking, best-effort) with a 5-second
timeout. The last delivery status is shown next to each webhook.

### MCP (AI assistants)

HomeLedger can act as an [MCP](https://modelcontextprotocol.io) server, so an AI
assistant (Claude Desktop, Cursor, etc.) can answer questions about your money
and record transactions for you.

> **Privacy.** Whatever the assistant reads is sent to that assistant's
> provider. MCP is **off by default** and only you can turn it on.

**Enable it**

1. In **Settings → API**, find the **MCP server** card and click **Enable MCP**.
2. Read the warning, tick the acknowledgement, and enter your password (and your
   2FA code if you use 2FA). An API key cannot enable MCP for itself.
3. Create an API key for the assistant (**Create key**). Pick only the scopes it
   needs. A **read-only** key (for example `read:accounts`, `read:categories`,
   `read:transactions`) is the safest; add `write:transactions` only if you want
   it to create or edit transactions.
4. Point your MCP client at the endpoint shown in the card, for example
   `https://your-host/api/v1/mcp`, and send the key as
   `Authorization: Bearer <key>` (or in the `X-API-Key` header). Example for a
   client that reads a JSON config:

   ```json
   {
     "mcpServers": {
       "homeledger": {
         "url": "https://your-host/api/v1/mcp",
         "headers": { "Authorization": "Bearer <your-api-key>" }
       }
     }
   }
   ```

**What the assistant can do**

| Tools | Scope needed |
|-------|--------------|
| `list_accounts` | `read:accounts` |
| `list_categories` | `read:categories` |
| `list_transactions`, `get_transaction` | `read:transactions` |
| `list_budgets`, `get_budget_summary` | `read:budgets` |
| `list_goals` | `read:goals` |
| `list_subscriptions` | `read:subscriptions` |
| `get_dashboard_report`, `get_cashflow_report` | `read:reports` |
| `get_net_worth` | `read:networth` |
| `create_transaction`, `update_transaction` | `write:transactions` |

There is no delete tool: deleting always stays in the app. A key with no scopes
has full access, so give assistants scoped keys.

**Turn it off.** Click **Disable MCP** in the same card. Every MCP call is
refused immediately. Revoking the API key also cuts off that client.

---

## 24. Admin Panel

Visible only to users with the **admin** role (the first registered user).

### User Management

- **List** all users with their role and status.
- **Enable / Disable** a user account (disabled users can't log in).
- **Reset Password** for any user (generates a strong one or set your own).
- **Delete** a user and all their data.

### Registration Policy

Control who can create an account:

| Mode | Behavior |
|---|---|
| **First user only** (default, safe) | Only the first user can register (bootstraps the admin), then registration is closed |
| **Open** | Anyone can register (optionally restricted by an email allowlist) |
| **Closed** | Nobody can register; the admin creates accounts |

### Instance Currency

Choose the base currency before entering financial data (MXN, USD, EUR, GBP, COP, ARS, CLP, PEN, BRL, PLN, JPY, CNY, KRW, RUB, TRY).
Language and currency are independent. To prevent relabeling balances, the base is locked once financial records exist.

In **Settings → Exchange rates**, optionally enable daily updates per currency. Frankfurter receives the currency pair and sees the server IP. A manual rate wins for the same date. A later quote can replace it. If a lookup fails, the last rate is retained and retried hourly. Re-enable updates after a personal JSON restore. **Reports** compares net posted flows this month through today with their value at current rates. This estimate creates no transactions.

Under **Account rates**, compare the current rate with the balances you would see after saving. **Get online rate** fills in a proposal. Select **Save rate** to apply it or **Cancel** to discard it. The separate converter tab never changes saved rates.

On Dashboard, Reports, Budgets, Goals and Net worth, **Show in** changes the totals and charts in this browser tab. It uses the latest saved rate. If one is missing, request a one-time Frankfurter quote or add a rate in Settings. The return button restores the base currency. Accounts and transactions keep their original currency. Planning forms use the base currency.

Use the **Currency converter** to select an amount and any two currencies. It uses saved cross rates. Enter a temporary rate or request a Frankfurter quote without changing balances or enabling daily updates.

### Exchange rates

Open **Settings → Exchange rates**. Choose a currency, an effective date and the value of one foreign unit in the base currency. For example, if €100 buys £85, enter 0.85 for EUR with a GBP base. Check the preview and select existing accounts to opt in. Saving the same date replaces its quote, without changing saved transactions. Earlier dates can be added separately. Each user has a private rate history.

New accounts use the shared rate when available. For a separate bank rate, turn off **Use shared rate** in Accounts. Transactions use the latest applicable quote on or before their recorded date. If none exists, add a dated rate or enter a transaction override. Existing transactions migrated from earlier versions retain the account rate available at upgrade. Live balances use the latest rate. Cross-currency transfers retain the actual amounts sent and received.

---

## 25. PWA / Offline Mode

HomeLedger is an **installable Progressive Web App**.

### Installing

On supported browsers (Chrome, Edge, Safari), use the browser's "Install" or
"Add to Home Screen" option. The app gets its own window, icon, and Start-menu
(or home-screen) entry.

### Offline Mode

When you lose internet connectivity:
- A small **"You are offline"** banner appears at the top.
- Cached pages and app assets remain available. Financial data from the API
  requires a connection and is never stored in the service worker cache. Data
  already visible on the current screen can remain until you navigate or reload.
- If a page hasn't been cached yet, a dedicated **offline page** is shown with a
  Retry button.
- When connectivity returns, the banner disappears automatically.

---

## 26. Home Assistant Integration

HomeLedger offers two independent Home Assistant pieces.

### Add-on (run HomeLedger inside HA)

Install the add-on from the repository
(`https://github.com/TastingRogue/HomeLedger`). It runs the full app inside Home
Assistant with Ingress (sidebar access). See the README for configuration
options.

### Custom Integration via HACS (sensors in HA)

Connect a running HomeLedger instance to Home Assistant to expose finances as HA
entities.

**Sensors created:**
- Monthly expenses, monthly income, monthly savings.
- Remaining budget, net worth, total balance.
- Credit-card utilization.

**Binary sensors:**
- Over budget, high credit utilization, payment due soon, low balance.

**Services (callable from automations):**
- `homeledger.create_transaction` — create an income/expense.
- `homeledger.create_quick_expense` — quick expense.
- `homeledger.refresh_data` — force a data refresh.

**Example automations:** notify when a subscription payment is due soon (using
the `payment_due_soon` binary sensor), or when credit utilization crosses a
threshold.

---

## Tips & Shortcuts

- **Escape** closes any open modal or panel.
- The **Quick Register** keypad remembers your recently-used accounts and
  categories for faster repeat entries.
- Use **tags** for cross-cutting labels (e.g. "vacation", "tax-deductible")
  that don't fit neatly into a single category.
- **Budget rollover** carries unused amounts to the next period automatically —
  you don't lose unspent allocation.
- **CFDI UUID deduplication**: importing the same Mexican digital invoice twice
  won't create a duplicate transaction.
- **Backup before upgrading**: always export a JSON backup before updating
  HomeLedger. Imports remap IDs safely, so a restore never collides with
  existing data.

---

*HomeLedger is free, open-source software under the MIT license. Contributions,
bug reports, and feature requests are welcome at
[github.com/TastingRogue/HomeLedger](https://github.com/TastingRogue/HomeLedger).*

### Recurring schedules and daily history

Editing a subscription exposes its **next payment date** separately from its original start date. Saving does not create a transaction; automatic charging processes due dates on its next run. Choose the next unpaid occurrence when correcting a legacy schedule. Per-subscription amounts use the account currency; recurring income, expenses and net totals are converted to the base currency.

Net-worth history records the first observation of each day in the server timezone, on startup or the hourly check. Restarting the app does not duplicate that day. Historical days before collection began are not reconstructed.
