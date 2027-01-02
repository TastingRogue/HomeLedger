# Changelog

All notable changes to HomeLedger are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.15.1] - 2027-01-02

### Fixes

- Clarify French cash flow and subscription labels and show price rises in full.

### Maintenance

- Keep Sharp aligned with reviewed native materials while updating server binaries.
- Isolate retries and wait for the exact uploaded artifact.
- Bump the npm-minor-and-patch group across 1 directory with 23 updates.
- Bump the npm-major group with 3 updates.
- Bump the github-actions group with 2 updates.

## [1.15.0] - 2027-01-01

### Added

- Browse earlier months on the dashboard and return to the current month in one click. Income, expenses and activity follow the selected period while account balances stay current.
- Schedule yearly subscriptions or set an optional last payment date for any recurring expense. The calendar and automatic charges include payments on that day and stop afterwards. Existing subscriptions keep running unless you set an end date.
- Suggest translations in [Translations & Localization](https://github.com/TastingRogue/HomeLedger/discussions/categories/translations-localization) without editing language files.

### Changed

- Clarified the French chart labels for the forecast and previous month. Thanks to @regisloumont for the wording.

## [1.14.1] - 2027-01-01

### Fixes

- Simplify bank import previews, clarify duplicate warnings and expose the n8n template.

## [1.14.0] - 2027-01-01

Preview up to 100 transactions at a time before importing them from your own scripts or n8n workflow.

### How it works

- Open **Settings → API**, choose an account and try the sample without saving. Copy a request or download a manual n8n workflow with no credentials included.
- Reuse the same source and transaction references on retries. HomeLedger skips existing entries and flags conflicting references or similar payments for review.
- Choose a category or let your first matching rule assign one. The original income or expense direction stays intact.
- Existing single-transaction and quick-entry integrations keep working. The [automation guide](https://github.com/TastingRogue/HomeLedger/blob/main/docs/AUTOMATION.md) explains how to opt in.

Thanks to Regis for sharing the BankSync and n8n workflows in [discussion 36](https://github.com/TastingRogue/HomeLedger/discussions/36) and [discussion 46](https://github.com/TastingRogue/HomeLedger/discussions/46).

## [1.13.0] - 2026-12-31

HomeLedger can now track income and spending in different currencies while keeping past payments at their recorded rates.

### How it works

Suppose you receive **€1,900** in a GBP-based ledger. At £0.85 per euro, HomeLedger records **£1,615** in income. If the rate later rises to £0.90, the same €1,900 balance is now worth **£1,710**. Your original income entry stays at **£1,615**.

### What you can do

- **Set a rate for a specific date.** Open **Settings → Exchange rates → Account rates**, choose a currency and preview the balances before saving. Existing accounts can opt into the shared rate or keep their own.
- **Get daily quotes** from Frankfurter for selected currencies. A manual rate takes priority on the same date.
- **Try a conversion** in **Currency converter** without changing your accounts, or use **Show in** to view dashboard and report totals in another currency.

### Upgrading

Older transactions use the account rate available at upgrade. HomeLedger does not fetch historical bank rates for those entries.

### Maintenance

The release workflow now checks that dependency updates still allow HomeLedger to serve files and package the desktop app.

## [1.12.0] - 2026-12-28

### Changed

- Improved German translations in both themes, default categories, receipts and the desktop app with contributions from [@matz1514](https://github.com/matz1514) in [#52](https://github.com/TastingRogue/HomeLedger/pull/52). Updated the German website and guides to match.

## [1.11.1] - 2026-12-28

- fix: align currency totals and add searchable monthly transaction history (62b3617)

## [1.11.0] - 2026-12-27

- feat(i18n): add Japanese, Simplified Chinese, Korean, Russian and Turkish to HomeLedger and GitHub Pages (667a3dc)

## [1.10.0] - 2026-12-27

- feat: support ZimaOS installs, clear alerts in bulk and display payment currencies (c8ed0d5)

## [1.9.0] - 2026-12-27

- feat(i18n): add German, French, Italian, Dutch and Polish to HomeLedger and GitHub Pages (c3e320d)
- docs: fit support buttons within Docker Hub's mobile table (1d549d2)
- docs: group Docker Hub support links and match the approved button styles (6c6b9d6)
- docs: brand Docker Hub overview with the HomeLedger app icon (1b97887)
- chore(deps): patch Hono and verify compatible repairs on non-release main pushes (d3a24c4)
- chore(deps): bump the github-actions group with 2 updates (#12) (179a903)
- docs(pages): build localized guides, comparisons and verified search metadata (35c3d0c)
- ci: isolate Docker Hub overview credentials and report post-release sync errors (0d1c1ed)

## [1.8.0] - 2026-12-22

- fix(deps): update jsdom and patch parse5 and plist for release audits (954486e)
- fix(receipts): separate document actions and fit mobile totals (30865df)
- docs: refresh Pages screenshots and show budget history in Cyberpunk (7961e9c)
- ci: sync the Docker Hub overview after stable releases or on demand (7c9f5cf)
- feat: refresh HomeLedger site, personalize the dashboard and import Actual and Firefly CSVs (1ad7770)

## [1.7.3] - 2026-12-21

- fix(desktop): patch runtime dependencies and repair compatible audit findings before release (9cead22)

## [1.7.2] - 2026-12-20

- fix(desktop): use patched semver for app-builder-lib in Windows builds (6fd07e9)
- fix: keep mobile navigation accessible and align transaction headers (d44f645)
- docs: explain automatic releases and link to current downloads (b14d333)
- ci: coordinate automatic patch and minor releases on main (abb97e7)

## [1.7.1] - 2026-12-13

### Added

- Track a savings goal automatically across multiple accounts or set a monthly spending limit. Manual contributions remain available when switching back (#44).
- Reactivate inactive accounts with their balance and transaction history intact (#43).

### Fixed

- View profile now opens the profile editor, where you can change your name and add or remove a photo (#42).

### Resolved issues

- #42 — thanks @regisloumont
- #43 — thanks @regisloumont
- #44 — thanks @regisloumont

## [1.7.0] - 2026-12-11

### Added

- Cumulative income and expense lines on the Dashboard, with optional dotted forecasts from future transactions and scheduled subscriptions, and dashed previous-month comparisons (#38).
- Restore downloaded `.db.gz` backups directly from the app, with integrity and compatibility checks, user/account counts and explicit confirmation before replacing all users' data.

### Improved

- One Backups destination for personal JSON exports/restores and administrator database snapshots; bank-file imports remain separate, and the duplicate Settings tab is removed.
- Clearer backup scope, scheduling and restoration guidance in English, Spanish and Brazilian Portuguese.

### Fixed

- Dashboard budget totals now use the all-categories monthly overview, including rollover and overspending (#39).
- Docker startup prepares backup-directory ownership for bind mounts while the application runs as a non-root user; storage errors are actionable (#40).
- About and backup metadata read the packaged application version instead of a stale hard-coded value (#41).

## [1.6.0] - 2026-12-10

### Added

- Previous-month amounts and monetary/percentage variations in the monthly budget overview, with matched elapsed-day comparisons and six-month category history (#30).
- Optional category spending-change alerts with percentage and amount thresholds, hourly evaluation, deduplication, correction handling and direct links to the comparison.
- Responsive comparison details and localized alerts in English, Spanish and Brazilian Portuguese for Normal and Cyberpunk.

### Improved

- Choose a comparison month or a custom date range, including a single day, with matching transaction drill-down.
- Use the app's themed month picker from the whole field, including the copy dialog, and preview all planned allocations, tags, alert threshold and rollover settings before copying.
- Separate category history and alert settings, label comparison periods clearly, and avoid false decreases for future months.
- Consume alert deep links once so navigating months does not reopen the history dialog.

## [1.5.0] - 2026-12-09

### Added

- Default monthly budget overview with all categories, income allocations, compact rows and actual transactions counted once across overlapping plans (#30).
- Backup schedules configurable in Settings (hourly, daily, weekly or monthly), retention controls and authenticated snapshot downloads for external automation (#34).
- Admin-only deletion of individual or all listed snapshots with confirmation (#35).
- Automatic daily net-worth observations, without duplicate snapshots after restarts (#31).

### Fixed

- Edit the next subscription payment independently of its original start date to correct existing schedules; show the actual application version in Settings (#29).
- Separate recurring income and expenses and calculate net totals instead of adding both as expenses (#32).
- Display individual subscriptions in their account currency and convert aggregate totals to base currency (#33).
- Open budget-copy feedback immediately, show source and destination months, allow choosing another source or creating from scratch, and explain additional-plan totals before review.
- Preserve income allocations outside expense alerts and rollover calculations, and clarify income activity labels in both themes.

### Changed

- Updated English, Spanish and Brazilian Portuguese text and user guides.
- Database snapshots remain database-only; attachment-inclusive recovery requires a portable user export or a full data-volume backup. Remote backup delivery uses the authenticated download API, not direct FTP/cloud upload.
- Existing subscription dates are not silently rewritten: select the next unpaid occurrence in the editor. Net-worth collection starts from real observations and does not fabricate past history.

## [1.4.0] - 2026-12-07

### Added

- Monthly budget tracking with Budgeted, Spent and Remaining columns, inline allocation editing and transaction drill-down (#30).
- Plan and Actual summaries, optional expected income, month navigation and a review step when copying the previous month's budget.
- Shared budget workflows in Normal and Cyberpunk themes, with responsive controls and dashboard-style Cyberpunk headings.

### Fixed

- Editing a subscription payment date now schedules that date instead of skipping a billing cycle; cadence-only edits preserve the next scheduled payment (#29).
- Deduplicate overlapping category/tag budget spending, include rollover in remaining totals, and correct budget period boundaries.
- Keep the Windows installer isolated from the source checkout and previous build artifacts by removing an accidental local repository dependency.

### Changed

- Updated budget documentation and English, Spanish and Brazilian Portuguese translations.

## [1.3.1] - 2026-12-06

### Fixed

- Remember the Transactions table/gallery preference across navigation and reloads (#25).
- Translate transaction month headings using the selected language and preserve civil month boundaries (#26).
- Share account totals between Accounts and Dashboard; exclude investments from available funds (#27).
- Sort all upcoming payments before selecting the dashboard's four entries, and preserve the next payment when saving unchanged subscription schedule fields (#28).

## [1.3.0] - 2026-12-05

### Added

- Daily fixed-amount subscriptions, including missed-payment catch-up, daily
  annual projections and translated controls in both themes (#23). Variable
  balance-based interest calculations are not included.
- Brazilian Portuguese, contributed by @ThiaAlves, and a modular language-pack system.
- Windows desktop preview with a bundled local runtime, recovery and backup tools.

### Resolved issues

- Income-category recurring payments now create income transactions on initial
  processing and scheduled catch-up; mixed categories retain expense behavior (#21).
  Existing historical transactions are not rewritten.
- Honor the configured `TZ` across scheduled jobs and time formatting, validate
  invalid zones at startup, and show the actual server zone in Settings (#22).
- Display account balances and credit details in their native currency; convert
  dashboard/account consolidated totals using the account exchange rate (#24).
- Make initial subscription creation and its payment backfill atomic.


### Changed

- Consolidate language contributions into `locales/<code>.json` packs. Generate
  web/backend/desktop registrations, built-in theme text and Home Assistant options
  from one catalog, with a scaffold command and CI checks for missing translations,
  conflicting aliases, invalid placeholders and stale generated files.
- Let community themes fall back to English when a new language is added.

### Fixed

- Complete Brazilian Portuguese coverage for shared API error messages, numeric
  and date formatting, default category display names, and desktop menus/dialogs.
  Preserve custom category names and stored data when switching languages.
- Preserve two-factor authentication challenges from unauthenticated login requests.
- Validate transfer edits, available funds and cross-currency destination amounts.
- Attribute split transactions to their actual categories in reports and budgets,
  convert category totals to the base currency, and prevent inconsistent split edits.
- Recalculate goal completion when its target changes, without discarding savings.
- Commit loan payments and balances atomically; roll back failed attachment restores.
- Validate snapshot integrity before replacement and require a recoverable safety copy.
- Remove tracked Python bytecode and exclude local caches and temporary files.
- Update desktop packaging dependencies and audit them in the desktop workflow.
- Restore the six broken GitHub Pages screenshot references, showcase Cyberpunk,
  and check local landing-page links and images before deployment.
- Update vulnerable production dependencies and the test/lint toolchain.

### Security

- Reject disabled/deleted users across authentication methods, use current roles,
  and invalidate access and refresh sessions after an administrative password reset.
  Integration keys remain configured but cannot be used while their owner is disabled.
- Serialize first-user registration so concurrent requests cannot create multiple
  bootstrap administrators. Existing access tokens refresh once after this update.
- Browser refresh tokens use HttpOnly, SameSite cookies; access tokens are scoped
  to the tab session. Old persistent browser credentials are removed on startup.
  Existing non-browser token clients remain supported.
- Cross-origin access is disabled unless CORS_ORIGIN lists allowed origins.
  A Content Security Policy restricts scripts and embeds; the appearance bootstrap
  is served as a same-origin script before paint.
- Docker runs as an unprivileged user and includes a healthcheck. OCR and Vite
  caches use writable directories. Existing volumes need ownership for UID 1000.
- Webhooks block private/local destinations at connection-time DNS resolution,
  reject embedded credentials and do not follow redirects.

## [1.2.0] - 2026-11-03

### Added

- **Cyberpunk 2077 theme**, selectable from Settings > Profile > Interface design,
  with dedicated navigation, dashboards, charts, forms, dialogs and authentication
  screens. Switching back to Normal preserves the light/dark preference.
- **Extensible theme registry** with isolated styles, lazy workspace compositions,
  shared application workflows, bundled fonts and a contributor guide.
- **Quick Entry dialog** accessible throughout the app, with keyboard dismissal
  and focus restoration.

### Improved

- **Normal theme responsiveness:** dashboard sections adapt to available content
  width; mobile keeps quick actions, upcoming payments and alerts visible. Summary
  cards are more compact and chart legends remain readable.
- Mobile transaction filters can be collapsed without losing their selections.
  Dialogs have larger touch controls, contained scrolling and accessible actions
  in long forms.
- Refreshed reports, account and transaction cards, receipt details, settings,
  English/Spanish labels, documentation and screenshots of both themes.

### Fixed

- Account/card creation now accepts empty optional credit and alert fields while
  retaining credit limits, statement dates, APR and minimum-payment controls.
- Generic CSV imports recognize English/Spanish headers and correctly retain
  row selection, including the first row.
- Dashboard and calendar calculations traverse all transaction pages, use account
  exchange rates and group by stored calendar dates at month boundaries.
- Budget summaries include tags and rollover balances; dashboard alerts use real
  unread alerts. Calendar links open the complete transaction/subscription forms.
- Rapid calendar/receipt selection ignores stale responses; receipt previews
  release their temporary resources.
- Home Assistant API-key authentication and transaction date handling.

### Security and deployment

- Private API responses are excluded from service-worker caches and use
  `Cache-Control: no-store`.
- Docker installs use the lockfile and no longer embed fallback credentials.
  **Set a strong `JWT_SECRET` at runtime** before starting the updated image;
  Compose requires this variable. Existing volumes should be preserved on upgrade.
- Added regression coverage and production-theme verification in CI.

## [1.1.3] - 2026-10-29

### Fixed

- **Admins can change the install currency from Settings > Profile > Preferences.**
  Before, that row was read-only text and the control was only in the admin
  Registration tab. Non-admins still see it read-only, labelled as set by the
  administrator.

## [1.1.2] - 2026-10-29

### Added

- **MCP server for AI assistants** (#14) — Streamable HTTP endpoint at
  `/api/v1/mcp` with tools to read accounts, categories, transactions, budgets,
  goals, subscriptions, reports and net worth, and to create/update transactions.
  **Off by default, per user.** Enabling is done from Settings → API after an
  explicit acknowledgement plus password (and 2FA code) re-entry, from a login
  session only. Access needs an API key (`Authorization: Bearer` or `X-API-Key`);
  each tool enforces the key's scopes. No delete tool.
- **GBP (£) currency** (#18) — available as the install's display currency
  (`DISPLAY_CURRENCY=GBP`, admin setting, per-account currency).
- **Drag and drop, multiple receipts at once** (#17) — drop any number of
  receipts/invoices on the Receipts page, or use **Upload several**. Each file is
  uploaded and analyzed with a per-file status; invalid files are skipped with a
  reason and one failure never stops the batch.
- **Scanned PDFs** (#16) — a PDF with no embedded text (or no readable total) is
  now rasterized (`pdftoppm`) and OCR'd, instead of failing. Shown as
  **Scanned PDF (OCR)**.

### Fixed

- **API-key scopes were not enforced on the REST API.** A key limited to
  `read:accounts` could still create transactions, read every other resource, or
  mint a new unrestricted API key. Scopes are now checked for every request made
  with an API key. A scoped key can only use the resources it was granted;
  routes with no scope of their own (API keys, webhooks, backup, loans, search,
  ...) need `read:*` / `write:*`, and the Home Assistant endpoints need
  `read:reports`. Keys created without scopes (full access) and login sessions
  are unaffected. **If you gave Home Assistant or a script a scoped key, check
  that it holds the scopes above.**
- **Incomplete English translation** (#15) — stored values such as account /
  category / goal types, budget period, subscription cycle and status, the Quick
  Entry screen, the sidebar ("View profile", "Log out"), login/register
  validation, calendar month and weekday names, and "days remaining" labels now
  follow the selected language. Stored values are unchanged; only their display
  is translated.
- The Quick Entry amount no longer shows a hardcoded `MX$` prefix; it uses the
  install's currency symbol.
- Receipt analysis errors now follow the host's `DEFAULT_LOCALE` instead of being
  Spanish-only.

## [1.1.1] - 2026-09-16

Patch release focused on **receipt OCR accuracy** for English and Spanish
documents. No breaking changes; the `/api/v1` surface and backups are unchanged
(backup metadata version bumped to `1.1.1`).

### Added

- **Image pre-processing before OCR** using `sharp` (auto-orient, grayscale,
  contrast normalize, upscale small photos, sharpen, and binarize) plus a
  receipt-oriented Tesseract page-segmentation mode, to improve recognition on
  phone photos and scans.
- **Raw OCR text panel** in the receipt detail view (collapsible), so the exact
  recognized text is visible for review and correction.

### Fixed

- **Date detection (EN + ES).** Textual months are now parsed in both languages
  and both orderings — e.g. `02 June, 2030`, `June 2, 2030`,
  `02 de junio de 2030` — alongside numeric dates. Ambiguous numeric dates are
  disambiguated by range (so US `mm/dd/yyyy` like `02/15/16` is read correctly),
  and unparseable/garbled dates now leave the field empty and editable instead
  of showing `NaN`.
- **Amounts read from the correct column.** Totals, subtotals and tax are now
  extracted from the value column on the label's line, ignoring decoys such as a
  `(3.8 %)` tax rate; OCR-split cents (`125 00` → `125.00`) are repaired and a
  dropped-decimal tax larger than the subtotal is recovered (`475` → `4.75`).
- **English field keywords.** `TAX` / `VAT` / `GST` and `TOTAL DUE` /
  `AMOUNT DUE` / `BALANCE DUE` / `GRAND TOTAL` are recognized alongside the
  Spanish forms; RFC (tax id) and UUID are now also extracted from OCR/plain
  text, and the confidence score reflects how many fields were recovered.

### Changed

- **Dependabot cadence** reduced to quarterly (every 3 months) to cut PR noise.

## [1.1.0] - 2026-08-31

Feature-depth release (the **P4** track). A large batch of additive features on
top of `1.0.0`, with **no breaking changes** — the `/api/v1` surface stays
compatible and existing backups still import (backup metadata bumped to `1.1.0`;
only the MAJOR version gates import compatibility, so `1.0.x` backups restore
fine). Migrations `0008`–`0017`.

### Added

- **Richer transactions (P4.1)** — merchant, subtype, reconciled, status and
  `externalId`; tags as a first-class many-to-many entity; per-transaction audit
  history.
- **Credit-card statement modeling (P4.2)** — statement/payment-due days, APR
  and minimum payment, with a corrected balance sign.
- **Budgets depth (P4.3)** — persisted rollover + alert thresholds, an
  available-to-spend indicator, budgets by tag, and overspend alerts wired to
  the scheduler.
- **Smart importer (P4.4)** — merchant/date/currency normalization, per-account
  dedupe in the preview, pending→posted matching, account auto-detect, and an
  import history with undo.
- **Rules & auto-categorization UX (P4.5)** — rule-learning suggestions, a
  merchant condition, and flag-for-review / mark-recurring / ignore actions.
- **CFDI invoices (P4.6)** — extract IVA, create a transaction from a receipt
  with UUID dedupe, plus item-level categorization and splits.
- **Subscription intelligence (P4.7)** and **forecasting (P4.8)** — goal
  completion forecast and a net-worth history chart (1m/6m/1y/5y/all).
- **Global search (P4.9)** across transactions, receipts and subscriptions.
- **Reports depth (P4.10)** — savings rate, debt and credit-utilization
  reports, a merchant report, and custom saved reports.
- **Manual-first multi-currency (P4.11)** — per-account currency with a
  user-entered exchange rate, base-currency aggregation, and cross-currency
  transfers that record both legs.
- **Two-factor authentication (P4.12)** — offline TOTP (RFC 6238, no cloud) with
  one-time backup codes, plus session history and per-session revocation.
- **API maturity (P4.13)** — OpenAPI 3 spec + Swagger UI at `/api/docs`, scoped
  API keys, and user-configured outbound webhooks (HMAC-SHA256 signed) for
  `transaction.created`, `budget.exceeded`, `goal.completed` and
  `subscription.upcoming`.
- **PWA / mobile (P4.14)** — installable PWA with a dedicated offline page, a
  quick-add floating action button, on-device camera receipt capture, and an
  optional client-side app lock (WebAuthn platform authenticator or PIN).

### Changed

- Aggregations (dashboard, reports, net worth, budgets) convert foreign-currency
  amounts to the base currency; per-account and per-card views stay in native
  units.
- Accepted upload types now include CFDI XML (`application/xml` / `text/xml`).

### Security

- Optional offline 2FA (TOTP) and an optional local app lock; both are opt-in
  and do not weaken the existing JWT/session model.

## [1.0.0] - 2026-08-31

First stable release. The `/api/v1` HTTP API and the backup file format are now
**stable** under SemVer — no breaking changes within `1.x`
(see [docs/STABILITY.md](docs/STABILITY.md)). This release is the hardening pass
over the `0.1.0` groundwork: correctness, safety, accessibility, tests and docs.

### Added

- **Per-user categories** — every user gets their own editable copy of the
  default category set at sign-up; no more shared/system categories, so users
  can rename/delete freely without affecting anyone else (migration `0007`).
- **CSV export of transactions** — server-side `GET /api/v1/transactions/export.csv`
  exports the full filtered dataset (RFC-4180, UTF-8 BOM for Excel), respecting
  the active filters.
- **Import dry-run preview** — a non-destructive `POST /api/v1/backup/preview`
  reports per-entity counts and warnings before the destructive replace.
- **Receipts in backups** — attachments (binary inline as base64), receipt
  analyses and line items now export/import with foreign keys remapped.
- **Frontend test suite** — from zero to 50 tests: pure-logic coverage plus
  component/DOM smoke tests (login, create-transaction, backup, Dropdown).
- **Stability policy** — `docs/STABILITY.md` documenting the API/backup
  compatibility guarantees.
- **Deployment & operations docs** — `docs/DEPLOYMENT.md` (reverse-proxy + HTTPS
  for Nginx/Traefik/Caddy, the three backup mechanisms, upgrade/rollback) and
  `CONTRIBUTING.md` + issue/PR templates.

### Changed

- **Accessibility** — aria-labels across the UI, reduced-motion/contrast
  foundations, corrected label semantics and discernible button names,
  keyboard Escape-to-close on every modal, and a WCAG-AA contrast fix for muted
  text in both themes.
- **UI polish** — Apple-design motion primitives (spring-free CSS transitions),
  press feedback, translucent materials, popover anchoring, typography and
  tabular numerals; consistent account-card actions and transaction filter
  controls.
- **Receipt OCR** — audited heuristics; fixed a `TOTAL` regex that captured
  item-count lines (e.g. "TOTAL ARTICULOS: 3") as the receipt total.
- **Performance** — added a composite `transactions(account_id, type)` index
  (migration `0006`), cutting balance/dashboard/net-worth latency ~30% at 20k
  transactions.
- **Multi-arch Docker** — CI now builds `linux/amd64` **and** `linux/arm64`
  natively (no QEMU) and publishes a combined multi-arch manifest.

### Fixed

- Backup import is multi-user safe: it only touches the caller's rows and
  remaps foreign keys, so a backup whose ids overlap another user's data can't
  collide with or clobber it (covered by dedicated isolation tests).
- Assorted UI bugs (NaN "days remaining", stale `Smart Finance` shell metadata,
  misaligned card actions).

### Security

- Startup **refuses to boot in production** on insecure `JWT_SECRET`/
  `ADMIN_PASSWORD` defaults (override with `ALLOW_INSECURE_DEFAULTS=true` for
  the zero-config demo only); loud warning outside production.
- `TRUST_PROXY` wiring so rate limiting keys on the real client IP behind a
  reverse proxy, off by default to prevent IP spoofing.

## [0.1.0] - 2026-09-01

First public release. HomeLedger is a self-hosted personal finance manager with a
SvelteKit 5 frontend and a Fastify + SQLite (Drizzle ORM) backend, packaged as a
single self-contained Docker image and available as a Home Assistant add-on and
HACS integration.

### Added

- **Accounts** — Debit, Credit, Investment, Vouchers and Cash accounts with
  dynamic balance tracking and credit-limit / utilization monitoring.
- **Transactions** — Income/expense recording with month grouping, card grid and
  table views, and filtering.
- **Transfers** — Movements between your own accounts with fund validation.
- **Subscriptions** — Recurring payments with auto-charge, catch-up after
  downtime, and a calendar view.
- **Budgets** — Category budgets with allocation-vs-spent progress and dashboard
  integration.
- **Savings goals** — Wishlist and debt goals with fund/withdraw actions and
  progress tracking.
- **Net worth (Patrimonio)** — Manual assets and liabilities on top of account
  balances, with a dedicated page and history.
- **Categories** — Fully editable categories (including system ones) with
  expense analysis and type classification (Expense / Income / Both).
- **Bank import** — CSV / XLSX / OFX / QIF / JSON with parsers for BBVA,
  Santander and Nu Mexico.
- **Receipts & attachments** — Upload receipts/invoices (images, PDFs), analyze
  them (OCR) with editable fields and a side-by-side preview, and link them to a
  new or existing transaction.
- **Alerts** — Auto-generated (low balance, high credit, due payments, completed
  goals) with persisted per-user settings and manual evaluation.
- **Reports** — 6-month trends, category breakdown, savings rate and monthly
  comparison.
- **Backup** — Full JSON export/import with preview, validation and history.
- **Light / dark theme** — Working theme toggle (dashboard header and Settings),
  persisted and applied before first paint.
- **Multi-currency** — MXN, USD, EUR, COP, ARS, CLP, PEN, BRL.
- **Bilingual UI** — Spanish and English, switchable from Settings and persisted.
- **Custom date picker** — Used consistently across all date inputs (forms and
  filters), localized to the active language.
- **Home Assistant add-on** — Runs the full app inside HA with an Ingress panel;
  multi-arch (amd64 / aarch64 / armv7).
- **Home Assistant integration (HACS)** — Exposes finance sensors, binary sensors
  and services (`homeledger.create_transaction`, `homeledger.create_quick_expense`,
  `homeledger.refresh_data`) via local polling.
- **Docker** — Self-contained image (app + API on port 3000) with zero-config
  demo defaults; `linux/amd64` images published to Docker Hub. (arm64 planned.)

### Security

- Ownership checks on alerts to prevent cross-user access (IDOR).
- Rate limiting on authentication endpoints.
- Minimum password length enforcement.
- Configurable CORS via `CORS_ORIGIN` (reflects request origin when unset).

### Notes

- SQLite database and uploaded attachments live under `DATA_DIR` (`/data` in
  Docker) and survive container rebuilds; deleting the volume wipes data.
- The backup format is versioned; importing a backup replaces all current data
  for the user after explicit confirmation.

### Known issues

- Part of the backend test suite is out of date with the current balance model
  (the app computes account balances dynamically from transactions rather than
  mutating a stored balance). These assertions are scheduled to be updated in a
  follow-up; they do not reflect a defect in the running application.
- ESLint reports pre-existing style issues in some backend source files. Linting
  is not yet enforced in CI and is planned to be cleaned up in a follow-up.

[1.3.0]: https://github.com/TastingRogue/HomeLedger/releases/tag/v1.3.0
[1.2.0]: https://github.com/TastingRogue/HomeLedger/releases/tag/v1.2.0
[1.0.0]: https://github.com/TastingRogue/HomeLedger/releases/tag/v1.0.0
[0.1.0]: https://github.com/TastingRogue/HomeLedger/releases/tag/v0.1.0
