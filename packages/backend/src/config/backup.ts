import path from 'node:path';
import { SettingsService } from '../services/settings.service.js';

export const BACKUP_SCHEDULES = { hourly: '0 * * * *', daily: '0 3 * * *', weekly: '0 3 * * 0', monthly: '0 3 1 * *' } as const;
export type BackupSchedule = { enabled: boolean; frequency: keyof typeof BACKUP_SCHEDULES | 'custom'; retention: number };
function savedSchedule(): BackupSchedule | null {
  const value = SettingsService.get('backup_schedule');
  return value ? JSON.parse(value) as BackupSchedule : null;
}
export function getBackupSchedule(): BackupSchedule {
  return savedSchedule() ?? { enabled: isBackupEnabled(), retention: getBackupRetention(), frequency: (Object.entries(BACKUP_SCHEDULES).find(([, cron]) => cron === getBackupCron())?.[0] ?? 'custom') as BackupSchedule['frequency'] };
}
export function saveBackupSchedule(value: BackupSchedule): void { SettingsService.set('backup_schedule', JSON.stringify(value)); }

/**
 * Automated backup configuration.
 *
 * The scheduler periodically writes a gzip-compressed snapshot of the whole
 * SQLite database to `DATA_DIR/backups`, keeping only the newest
 * `BACKUP_RETENTION` snapshots (older ones are rotated out). Snapshots are
 * whole-DB (all users + system data), compressed with gzip for minimal disk use.
 */

/** Whether the scheduled backup job runs. Default: enabled. */
export function isBackupEnabled(): boolean {
  const saved = savedSchedule(); if (saved) return saved.enabled;
  const raw = process.env['BACKUP_ENABLED']?.trim().toLowerCase();
  // Enabled unless explicitly turned off.
  return raw !== 'false' && raw !== '0' && raw !== 'no';
}

/** How many snapshots to keep. Default: 7. Clamped to at least 1. */
export function getBackupRetention(): number {
  const saved = savedSchedule(); if (saved) return saved.retention;
  const raw = process.env['BACKUP_RETENTION']?.trim();
  const n = raw ? parseInt(raw, 10) : NaN;
  if (!Number.isFinite(n) || n < 1) return 7;
  return Math.floor(n);
}

/** Cron expression for the backup job. Default: daily at 03:00. */
export function getBackupCron(): string {
  const saved = savedSchedule(); if (saved && saved.frequency !== 'custom') return BACKUP_SCHEDULES[saved.frequency];
  const raw = process.env['BACKUP_CRON']?.trim();
  return raw && raw.length > 0 ? raw : '0 3 * * *';
}

/** Directory where snapshots live (under DATA_DIR so they persist with the volume). */
export function getBackupDir(): string {
  const dataDir = process.env['DATA_DIR'] || './data';
  return path.resolve(dataDir, 'backups');
}

/** Filename prefix + extension for snapshots. */
export const SNAPSHOT_PREFIX = 'homeledger-';
export const SNAPSHOT_EXT = '.db.gz';

/** Bounded portable JSON backup; envelope headroom is reserved for HTTP requests. */
export const MAX_BACKUP_JSON_BYTES = 32 * 1024 * 1024;
export const BACKUP_BODY_LIMIT = MAX_BACKUP_JSON_BYTES + 1024;
