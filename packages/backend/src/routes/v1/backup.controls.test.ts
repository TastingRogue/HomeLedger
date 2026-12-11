import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as connection from '../../db/connection.js';
import { backupRoutes } from './backup.routes.js';
import { SnapshotService } from '../../services/snapshot.service.js';
import { getBackupCron, getBackupSchedule } from '../../config/backup.js';
import { stopBackupJob } from '../../scheduler/backup.job.js';

describe('backup controls', () => {
  let sqlite: Database.Database;
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeledger-backups-'));
    vi.stubEnv('DATA_DIR', dir);
    sqlite = new Database(':memory:');
    vi.spyOn(connection, 'getSqlite').mockReturnValue(sqlite);
    fs.mkdirSync(path.join(dir, 'backups'));
  });
  afterEach(() => {
    stopBackupJob(); vi.restoreAllMocks(); vi.unstubAllEnvs(); sqlite.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  async function appFor(role = 'admin') {
    const app = Fastify();
    app.addHook('onRequest', async request => { Object.assign(request, { user: { userId: 1, role } }); });
    await app.register(backupRoutes, { prefix: '/backup' });
    return app;
  }
  it.each(['hourly', 'daily', 'weekly', 'monthly'])('persists and applies the %s schedule', async frequency => {
    const app = await appFor();
    try {
      const result = await app.inject({ method: 'PUT', url: '/backup/schedule', payload: { enabled: true, frequency, retention: 12 } });
      expect(result.statusCode).toBe(200);
      expect(getBackupSchedule()).toEqual({ enabled: true, frequency, retention: 12 });
      expect(result.json().data.cron).toBe(getBackupCron());
    } finally { await app.close(); }
  });
  it('accepts a multipart upload only for admins and never restores on upload', async () => {
    const upload = vi.spyOn(SnapshotService, 'uploadSnapshot').mockResolvedValue({ snapshot: { name: 'homeledger-upload-test.db.gz', size: 4, createdAt: new Date().toISOString() }, users: 2, accounts: 3 });
    const restore = vi.spyOn(SnapshotService, 'restoreSnapshot');
    const payload = Buffer.from('--boundary\r\nContent-Disposition: form-data; name="file"; filename="download.db.gz"\r\nContent-Type: application/gzip\r\n\r\ndata\r\n--boundary--\r\n');
    for (const role of ['user', 'admin']) {
      const app = await appFor(role);
      try {
        const response = await app.inject({ method: 'POST', url: '/backup/snapshots/upload', headers: { 'content-type': 'multipart/form-data; boundary=boundary' }, payload });
        expect(response.statusCode).toBe(role === 'admin' ? 201 : 403);
        if (role === 'user') expect(upload).not.toHaveBeenCalled();
        else expect(response.json().data.users).toBe(2);
      } finally { await app.close(); }
    }
    expect(upload).toHaveBeenCalledWith(Buffer.from('data'));
    expect(restore).not.toHaveBeenCalled();
  });
  it('downloads a snapshot and deletes only confirmed selected files', async () => {
    const name = 'homeledger-test.db.gz';
    fs.writeFileSync(path.join(dir, 'backups', name), 'snapshot');
    const app = await appFor();
    try {
      const download = await app.inject({ url: `/backup/snapshots/${name}/download` });
      expect(download.statusCode).toBe(200); expect(download.body).toBe('snapshot');
      expect(download.headers['cache-control']).toBe('no-store');
      const denied = await app.inject({ method: 'POST', url: '/backup/snapshots/delete', payload: { names: [name] } });
      expect(denied.statusCode).toBeGreaterThanOrEqual(400);
      expect(SnapshotService.listSnapshots()).toHaveLength(1);
      const deleted = await app.inject({ method: 'POST', url: '/backup/snapshots/delete', payload: { confirmed: true, names: [name, name] } });
      expect(deleted.json().data.deleted).toBe(1);
      expect(SnapshotService.listSnapshots()).toHaveLength(0);
    } finally { await app.close(); }
  });
  it('rejects traversal and validates the entire selection before deleting', () => {
    const name = 'homeledger-test.db.gz';
    fs.writeFileSync(path.join(dir, 'backups', name), 'snapshot');
    expect(() => SnapshotService.deleteSnapshots([name, '../homeledger-other.db.gz'])).toThrow();
    expect(() => SnapshotService.snapshotPath('homeledger-..-test.db.gz')).toThrow();
    expect(SnapshotService.listSnapshots()).toHaveLength(1);
  });
  it('creates a real compressed snapshot and cleans up temporary files', async () => {
    sqlite.exec('CREATE TABLE example (id INTEGER); INSERT INTO example VALUES (1)');
    const app = await appFor();
    try {
      const result = await app.inject({ method: 'POST', url: '/backup/snapshots' });
      expect(result.statusCode).toBe(201);
      expect(fs.readdirSync(path.join(dir, 'backups'))).toEqual([result.json().data.snapshot.name]);
    } finally { await app.close(); }
  });
  it.each(['EACCES', 'EPERM', 'EROFS', 'SQLITE_CANTOPEN'])('explains %s backup storage failures', async code => {
    vi.spyOn(sqlite, 'backup').mockRejectedValueOnce(Object.assign(new Error('cannot open'), { code }));
    const app = await appFor();
    try {
      const result = await app.inject({ method: 'POST', url: '/backup/snapshots' });
      expect(result.statusCode).toBe(503);
      expect(result.json().error.code).toBe('SNAPSHOT_STORAGE_ACCESS');
      expect(fs.readdirSync(path.join(dir, 'backups'))).toEqual([]);
    } finally { await app.close(); }
  });
  it('explains delete permission failures and preserves the selected snapshot', async () => {
    const name = 'homeledger-test.db.gz';
    fs.writeFileSync(path.join(dir, 'backups', name), 'snapshot');
    vi.spyOn(fs, 'unlinkSync').mockImplementationOnce(() => { throw Object.assign(new Error('denied'), { code: 'EACCES' }); });
    const app = await appFor();
    try {
      const result = await app.inject({ method: 'POST', url: '/backup/snapshots/delete', payload: { confirmed: true, names: [name] } });
      expect(result.statusCode).toBe(503);
      expect(result.json().error.code).toBe('SNAPSHOT_STORAGE_ACCESS');
      expect(fs.existsSync(path.join(dir, 'backups', name))).toBe(true);
    } finally { await app.close(); }
  });
  it('removes both staging files if the final rename fails', async () => {
    sqlite.exec('CREATE TABLE example (id INTEGER)');
    vi.spyOn(fs, 'renameSync').mockImplementationOnce(() => { throw Object.assign(new Error('full'), { code: 'ENOSPC' }); });
    await expect(SnapshotService.createSnapshot()).rejects.toMatchObject({ code: 'SNAPSHOT_STORAGE_FULL' });
    expect(fs.readdirSync(path.join(dir, 'backups'))).toEqual([]);
  });
  it('denies non-admin schedule, download and deletion requests', async () => {
    const app = await appFor('user');
    try {
      for (const options of [
        { method: 'GET' as const, url: '/backup/schedule' },
        { method: 'PUT' as const, url: '/backup/schedule', payload: { enabled: false, frequency: 'daily', retention: 7 } },
        { method: 'GET' as const, url: '/backup/snapshots/homeledger-test.db.gz/download' },
        { method: 'POST' as const, url: '/backup/snapshots/delete', payload: { confirmed: true, names: ['homeledger-test.db.gz'] } },
      ]) expect((await app.inject(options)).statusCode).toBe(403);
    } finally { await app.close(); }
  });
});
