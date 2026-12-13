ALTER TABLE users ADD COLUMN avatar TEXT;
--> statement-breakpoint
ALTER TABLE goals ADD COLUMN tracking_mode TEXT NOT NULL DEFAULT 'manual';
--> statement-breakpoint
ALTER TABLE goals ADD COLUMN linked_account_ids TEXT NOT NULL DEFAULT '[]';
