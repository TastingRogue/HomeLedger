import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { BACKUP_BODY_LIMIT } from '../../config/backup.js';
import { BackupService, BackupError } from '../../services/backup.service.js';
import { SnapshotService, SnapshotError } from '../../services/snapshot.service.js';
import { requireRole } from '../../middleware/auth.middleware.js';
import type { TokenPayload } from '../../services/auth.service.js';
import fs from 'node:fs';
import multipart from '@fastify/multipart';
import { z } from 'zod';
import { getBackupSchedule, saveBackupSchedule, getBackupCron } from '../../config/backup.js';
import { startBackupJob } from '../../scheduler/backup.job.js';
import { getTimezone } from '../../config/timezone.js';

/**
 * Maps BackupError codes to appropriate HTTP status codes.
 * CONFIRMATION_REQUIRED → 409 Conflict
 * INVALID_FORMAT, MISSING_VERSION, MISSING_EXPORTED_AT, MISSING_DATA,
 * INVALID_DATE_FORMAT, INVALID_VERSION_FORMAT, INVALID_DATA_FIELD → 400 Bad Request
 * INCOMPATIBLE_VERSION → 400 Bad Request
 */
function handleBackupError(error: BackupError, reply: FastifyReply): FastifyReply {
  const statusCode = error.code === 'BACKUP_TOO_LARGE' ? 413 : error.code === 'CONFIRMATION_REQUIRED' ? 409 : 400;
  return reply.status(statusCode).send({
    success: false,
    error: {
      code: error.code,
      message: error.message,
    },
  });
}

/**
 * Registers backup API routes.
 * All routes require authentication (handled by global auth middleware).
 *
 * Prefix: /api/v1/backup (applied when registering this plugin)
 *
 * Requirements: 13.3, 13.4
 */
export async function backupRoutes(app: FastifyInstance): Promise<void> {
  await app.register(multipart, { limits: { fileSize: 64 * 1024 * 1024, files: 1, fields: 0, parts: 1 } });
  app.post('/snapshots/upload', { preHandler: [requireRole(['admin'])] }, async (request, reply) => {
    const file = await request.file();
    if (!file || !file.filename.toLowerCase().endsWith('.db.gz')) {
      throw new SnapshotError('Choose a HomeLedger .db.gz backup.', 'INVALID_SNAPSHOT_CONTENT');
    }
    const bytes = await file.toBuffer();
    const result = await SnapshotService.uploadSnapshot(bytes);
    return reply.status(201).send({ success: true, data: result });
  });
  app.get('/schedule', { preHandler: [requireRole(['admin'])] }, async () => ({ success: true, data: { ...getBackupSchedule(), cron: getBackupCron(), timezone: getTimezone() } }));
  app.put('/schedule', { preHandler: [requireRole(['admin'])] }, async request => {
    const schedule = z.object({ enabled: z.boolean(), frequency: z.enum(['hourly', 'daily', 'weekly', 'monthly', 'custom']), retention: z.number().int().min(1).max(365) }).parse(request.body);
    saveBackupSchedule(schedule); startBackupJob();
    return { success: true, data: { ...getBackupSchedule(), cron: getBackupCron(), timezone: getTimezone() } };
  });
  app.get<{ Params: { name: string } }>('/snapshots/:name/download', { preHandler: [requireRole(['admin'])] }, async (request, reply) => {
    const file = SnapshotService.snapshotPath(request.params.name);
    reply.header('Content-Disposition', `attachment; filename="${request.params.name}"`);
    reply.header('Cache-Control', 'no-store');
    return reply.type('application/gzip').send(fs.createReadStream(file));
  });
  app.post('/snapshots/delete', { preHandler: [requireRole(['admin'])] }, async request => {
    const { names } = z.object({ confirmed: z.literal(true), names: z.array(z.string()).min(1).max(1000) }).parse(request.body);
    return { success: true, data: { deleted: SnapshotService.deleteSnapshots(names) } };
  });
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof Error && 'code' in error && error.code === 'FST_REQ_FILE_TOO_LARGE') return reply.status(413).send({ success: false, error: { code: 'SNAPSHOT_UPLOAD_TOO_LARGE', message: 'Maximum upload size is 64 MiB.' } });
    if (error instanceof SnapshotError) return reply.status(error.code.startsWith('SNAPSHOT_STORAGE_') ? 503 : error.code === 'SNAPSHOT_NOT_FOUND' ? 404 : 400).send({ success: false, error: { code: error.code, message: error.message } });
    if (error instanceof Error && 'code' in error && error.code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
      return handleBackupError(new BackupError('El respaldo JSON supera el límite de 32 MiB. Use un respaldo completo del volumen.', 'BACKUP_TOO_LARGE'), reply);
    }
    throw error;
  });
  /**
   * POST /api/v1/backup/export
   * Export all user data to a JSON backup file.
   * Returns the complete backup object with metadata (version, exportedAt) and all entities.
   *
   * Requirements: 13.3, 13.7
   */
  app.post('/export', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload;

    let backup;
    try { backup = BackupService.export(user.userId); }
    catch (error) { if (error instanceof BackupError) return handleBackupError(error, reply); throw error; }

    return reply.status(200).send({
      success: true,
      data: backup,
    });
  });

  /**
   * POST /api/v1/backup/import
   * Import data from a JSON backup, replacing all current user data atomically.
   * Requires `confirmed: true` in the request body to proceed.
   *
   * Body: { backup: BackupFile, confirmed: boolean }
   *
   * Requirements: 13.4, 13.8, 13.9
   */
  app.post('/import', { bodyLimit: BACKUP_BODY_LIMIT }, async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload;
    const body = request.body as Record<string, unknown> | null;

    if (!body || typeof body !== 'object') {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'INVALID_BODY',
          message: 'El cuerpo de la solicitud debe ser un objeto JSON válido.',
        },
      });
    }

    const confirmed = body['confirmed'] === true;
    const backup = body['backup'] ?? body;

    try {
      BackupService.import(user.userId, backup, confirmed);

      return reply.status(200).send({
        success: true,
        data: { message: 'Datos importados exitosamente. Los datos anteriores han sido reemplazados.' },
      });
    } catch (error) {
      if (error instanceof BackupError) {
        return handleBackupError(error, reply);
      }
      throw error;
    }
  });

  /**
   * POST /api/v1/backup/preview
   * Dry-run for an import: validates the backup and returns a non-destructive
   * summary (per-entity backup counts, current counts to be replaced, warnings).
   * Performs no writes — safe to call before the destructive /import.
   *
   * Body: { backup: BackupFile } (or the backup object directly)
   */
  app.post('/preview', { bodyLimit: BACKUP_BODY_LIMIT }, async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload;
    const body = request.body as Record<string, unknown> | null;

    if (!body || typeof body !== 'object') {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_BODY', message: 'El cuerpo de la solicitud debe ser un objeto JSON válido.' },
      });
    }

    const backup = body['backup'] ?? body;
    try {
      const preview = BackupService.previewImport(user.userId, backup);
      return reply.status(200).send({ success: true, data: preview });
    } catch (error) {
      if (error instanceof BackupError) {
        return handleBackupError(error, reply);
      }
      throw error;
    }
  });

  /**
   * GET /api/v1/backup/history
   * Get backup history for the authenticated user.
   * Note: Full backup history tracking is not yet implemented.
   * Returns an empty array as a placeholder.
   */
  app.get('/history', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload;
    return reply.status(200).send({
      success: true,
      data: BackupService.getHistory(user.userId),
    });
  });

  // ─── Automated whole-DB snapshots (admin only) ───
  // These operate on the entire database file (all users + system data), not a
  // single user's data, so they are restricted to admins.

  /**
   * GET /api/v1/backup/snapshots
   * List the automated gzip snapshots currently on disk (newest first).
   */
  app.get('/snapshots', { preHandler: [requireRole(['admin'])] }, async (_request, reply) => {
    return reply.status(200).send({ success: true, data: SnapshotService.listSnapshots() });
  });

  /**
   * POST /api/v1/backup/snapshots
   * Manually trigger a snapshot now (also applies retention). Useful for admins
   * and for verifying backups without waiting for the schedule.
   */
  app.post('/snapshots', { preHandler: [requireRole(['admin'])] }, async (_request, reply) => {
    const snap = await SnapshotService.createSnapshot();
    const deleted = SnapshotService.applyRetention();
    return reply.status(201).send({ success: true, data: { snapshot: snap, rotatedOut: deleted } });
  });

  /**
   * POST /api/v1/backup/snapshots/:name/restore
   * Restore the entire database from a snapshot. DESTRUCTIVE: replaces all data
   * for all users. Requires `confirmed: true`. A `.pre-restore` safety copy of
   * the current DB is written before the swap.
   */
  app.post<{ Params: { name: string } }>('/snapshots/:name/restore', { preHandler: [requireRole(['admin'])] }, async (
    request,
    reply,
  ) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    if (body['confirmed'] !== true) {
      return reply.status(409).send({
        success: false,
        error: {
          code: 'CONFIRMATION_REQUIRED',
          message: 'Debe confirmar la operación. Toda la base de datos será reemplazada por el respaldo.',
        },
      });
    }
    try {
      await SnapshotService.restoreSnapshot(request.params.name);
      return reply.status(200).send({
        success: true,
        data: { message: 'Base de datos restaurada desde el respaldo. Se guardó una copia previa (.pre-restore).' },
      });
    } catch (error) {
      if (error instanceof SnapshotError) {
        const statusCode = error.code === 'SNAPSHOT_NOT_FOUND' ? 404 : 400;
        return reply.status(statusCode).send({ success: false, error: { code: error.code, message: error.message } });
      }
      throw error;
    }
  });
}
