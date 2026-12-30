# Manual exchange rates · phase 1

1. Keep the installation base separate from interface language. Block relabeling existing financial data. Support MXN, USD, EUR, GBP, COP, ARS, CLP, PEN, BRL, PLN, JPY, CNY, KRW, RUB and TRY.
2. Store private dated rates per user and currency. Quote one foreign unit in base units. Allow explicit account rates and transaction overrides. Reject missing rates. No external services or scheduled downloads.
3. Snapshot each transaction’s rate. Preserve old valuations as migrated estimates. Keep accounts and transfers in native units. Never rewrite previous transactions on a rate change.
4. Apply the same historical conversion in the ledger, dashboard, reports, goals, budgets, category alerts and Home Assistant. Keep current balances at current rates.
5. Include rates in personal and full backups. Test migration, restore, isolation, dated entries, overrides and both themes. Verify all 13 language packs, build and Pages before release.

Automatic providers, gains/losses reports and conversion of an existing installation to a new base are outside phase 1.

## Phase 2 · Optional reference rates

In Settings → Exchange rates, enable daily updates separately for each foreign currency. The server requests only the pair from https://api.frankfurter.dev/v2/rates. Frankfurter sees the server IP. No account identifiers, balances or transactions are sent. Enablement starts a lookup. The scheduler checks at startup and hourly, skipping pairs already checked successfully that day. An offline installation keeps its last quote. The service retries failed requests on the next hourly check. Source dates may lag on holidays or weekends.

A manual quote wins on its date. A later automatic quote can become current. Turn updates off to stop future lookups. Custom accounts and recorded transactions remain unchanged. Personal JSON restores retain quote provenance and disable lookups until re-enabled. Full database restores preserve preferences.

## Phase 3 · Monthly exchange impact

Reports compares posted foreign income minus expenses from the first of this month through today, grouped by original currency. The left amount uses recorded rates and the right amount uses current account rates. Their difference estimates the effect of exchange rates on these same flows. It excludes pending and future entries, opening balances and transfers. This is not a realized gain, a tax calculation or a new transaction. Changing the installation base with existing data remains unsupported.
