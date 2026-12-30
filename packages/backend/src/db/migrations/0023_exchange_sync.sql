ALTER TABLE exchange_rates ADD COLUMN source TEXT NOT NULL DEFAULT 'manual';
--> statement-breakpoint
CREATE TABLE exchange_sync (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  currency TEXT NOT NULL,
  base TEXT NOT NULL,
  checked TEXT,
  failed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, currency, base)
);
