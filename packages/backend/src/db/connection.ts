import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as schema from './schema.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let dbInstance: ReturnType<typeof drizzle<typeof schema>> | null = null;
let sqliteInstance: Database.Database | null = null;

/**
 * Returns the path to the SQLite database file.
 * Uses DATA_DIR env var or defaults to ./data relative to project root.
 */
function getDatabasePath(): string {
  const dataDir = process.env['DATA_DIR'] || './data';
  const resolvedDir = path.resolve(dataDir);

  if (!fs.existsSync(resolvedDir)) {
    fs.mkdirSync(resolvedDir, { recursive: true });
  }

  const dbPath = path.join(resolvedDir, 'homeledger.db');

  // Migrate installs created before the rename: the DB used to be
  // `smart-finance.db`. If the new file doesn't exist yet but the legacy one
  // does, rename it (and its WAL/SHM sidecars) in place so existing data
  // survives the upgrade. Best-effort and idempotent — once renamed, or on a
  // fresh install, this is a no-op.
  const legacyPath = path.join(resolvedDir, 'smart-finance.db');
  if (!fs.existsSync(dbPath) && fs.existsSync(legacyPath)) {
    try {
      fs.renameSync(legacyPath, dbPath);
      for (const suffix of ['-wal', '-shm']) {
        const legacySidecar = legacyPath + suffix;
        if (fs.existsSync(legacySidecar)) fs.renameSync(legacySidecar, dbPath + suffix);
      }
    } catch {
      // If the rename fails (permissions, cross-device), fall back to the
      // legacy file so we never strand the user's data on a fresh empty DB.
      if (fs.existsSync(legacyPath)) return legacyPath;
    }
  }

  return dbPath;
}

/**
 * Public accessor for the SQLite database file path (used by the backup/snapshot
 * service). Resolves the same `DATA_DIR`-based path the connection uses.
 */
export function getDatabaseFilePath(): string {
  return getDatabasePath();
}

/**
 * Returns the path to the migrations directory.
 */
function getMigrationsPath(): string {
  return path.resolve(__dirname, 'migrations');
}

/**
 * Creates and configures a new SQLite connection with WAL mode and busy timeout.
 */
function createSqliteConnection(): Database.Database {
  const dbPath = getDatabasePath();
  const sqlite = new Database(dbPath);
  // SQLite's built-in lower() handles ASCII only.
  sqlite.function('hl_fold', { deterministic: true }, value =>
    String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  );

  // Enable WAL mode for better concurrent read performance
  sqlite.pragma('journal_mode = WAL');

  // Set busy timeout to 5000ms to handle concurrent access gracefully
  sqlite.pragma('busy_timeout = 5000');

  // Enable foreign keys enforcement
  sqlite.pragma('foreign_keys = ON');

  return sqlite;
}

/**
 * Returns the singleton Drizzle ORM database instance.
 * Creates the connection on first call with WAL mode and busy timeout configured.
 */
export function getDb(): ReturnType<typeof drizzle<typeof schema>> {
  if (!dbInstance) {
    sqliteInstance = createSqliteConnection();
    dbInstance = drizzle(sqliteInstance, { schema });
  }
  return dbInstance;
}

/**
 * Returns the raw better-sqlite3 connection instance.
 * Useful for direct SQL operations or transaction management.
 */
export function getSqlite(): Database.Database {
  if (!sqliteInstance) {
    getDb(); // Ensures connection is created
  }
  return sqliteInstance!;
}

/**
 * Runs all pending database migrations.
 * Should be called on application startup to ensure schema is up to date.
 */
export function initializeDatabase(): void {
  const db = getDb();
  const sqliteConn = getSqlite();
  const migrationsFolder = getMigrationsPath();

  // Disable foreign-key enforcement for the duration of the migration run.
  // Several migrations use the SQLite "12-step table rebuild" pattern (e.g.
  // 0007_per_user_categories: DROP TABLE categories → recreate → rename). Those
  // files begin with `PRAGMA foreign_keys=OFF`, but that pragma is a NO-OP
  // inside a transaction — and Drizzle's migrator wraps every migration in one.
  // So FK enforcement stayed ON and `DROP TABLE categories` failed on any DB
  // that still had child rows, aborting the whole batch (leaving 0007+ unapplied
  // and columns like transactions.merchant missing). Toggling the pragma HERE,
  // outside any transaction, actually takes effect for the migrate() run. We
  // restore it right after so normal runtime keeps FK integrity.
  sqliteConn.pragma('foreign_keys = OFF');
  try {
    migrate(db, { migrationsFolder });
  } finally {
    sqliteConn.pragma('foreign_keys = ON');
  }

  // Reconcile the `attachments` table with schema.ts. The base migration (0000)
  // created it without `transfer_id` / `original_name` and without the
  // transfer_id index. These are applied here (idempotently) rather than as an
  // ADD COLUMN migration on purpose: existing installs may already have the
  // columns from a previous run of this patch, and a plain ADD COLUMN migration
  // would then fail. Guarding by table_info keeps it safe for every DB state —
  // fresh installs and upgrades alike.
  const sqlite = getSqlite();
  const cols = sqlite.pragma('table_info(attachments)') as { name: string }[];
  const colNames = cols.map(c => c.name);
  if (!colNames.includes('transfer_id')) {
    sqlite.exec('ALTER TABLE attachments ADD COLUMN transfer_id integer');
  }
  if (!colNames.includes('original_name')) {
    sqlite.exec('ALTER TABLE attachments ADD COLUMN original_name text');
  }
  // Index declared in schema.ts but not present in migration 0000.
  sqlite.exec('CREATE INDEX IF NOT EXISTS attachments_transfer_id_idx ON attachments (transfer_id)');

  // Note: `categories.key` is added by migration 0003_add_category_key (a clean
  // new column, safe as a real migration since no prior install has it).
}

/**
 * Closes the database connection and resets the singleton.
 * Useful for graceful shutdown and testing.
 */
export function closeDatabase(): void {
  if (sqliteInstance) {
    sqliteInstance.close();
    sqliteInstance = null;
    dbInstance = null;
  }
}
