ALTER TABLE accounts ADD COLUMN rate_mode TEXT NOT NULL DEFAULT 'custom';
--> statement-breakpoint
ALTER TABLE transactions ADD COLUMN fx_rate REAL;
--> statement-breakpoint
ALTER TABLE transactions ADD COLUMN fx_source TEXT;
--> statement-breakpoint
UPDATE transactions SET fx_rate = (SELECT exchange_rate FROM accounts WHERE id = transactions.account_id),
  fx_source = 'migrated';
--> statement-breakpoint
CREATE TABLE exchange_rates (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  currency TEXT NOT NULL,
  base TEXT NOT NULL,
  effective TEXT NOT NULL,
  rate REAL NOT NULL CHECK(rate > 0),
  PRIMARY KEY (user_id, currency, base, effective)
);
