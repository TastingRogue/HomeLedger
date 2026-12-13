import { z } from 'zod';
import sharp from 'sharp';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { UserService } from '../../services/user.service.js';
import { AuthService, AuthError } from '../../services/auth.service.js';
import { registerSchema, loginSchema, refreshTokenSchema, totpCodeSchema } from '../../validators/auth.schema.js';
import { authRateLimitPlugin } from '../../middleware/rate-limit.middleware.js';
import type { TokenPayload } from '../../services/auth.service.js';
import { sessionResponse, resolveRefreshToken, clearSessionCookie } from '../../utils/browser-session.js';

/**
 * Auth API routes.
 * These are PUBLIC routes (no auth middleware required for login/register/refresh).
 *
 * Endpoints:
 *   POST /api/v1/auth/register  - Create a new user
 *   POST /api/v1/auth/login     - Login and get tokens
 *   POST /api/v1/auth/refresh   - Refresh access token
 *   POST /api/v1/auth/logout    - Invalidate refresh token
 *   GET  /api/v1/auth/me        - Get current user profile
 */
export async function authRoutes(app: FastifyInstance): Promise<void> {
  // Stricter, per-IP rate limiting for auth routes (brute-force protection).
  // Encapsulated to this plugin scope, so it only affects /api/v1/auth/*.
  await authRateLimitPlugin(app);

  /**
   * POST /api/v1/auth/register
   * Create a new user. First user becomes admin.
   */
  app.post('/register', async (request: FastifyRequest, reply: FastifyReply) => {
    const parsed = registerSchema.parse(request.body);

    try {
      const result = await AuthService.register(parsed);

      return reply.status(201).send({
        success: true,
        data: sessionResponse(request, reply, result),
      });
    } catch (error) {
      if (error instanceof AuthError) {
        let statusCode = 400;
        if (error.code === 'EMAIL_EXISTS') statusCode = 409;
        else if (error.code === 'REGISTRATION_CLOSED' || error.code === 'EMAIL_NOT_ALLOWED') statusCode = 403;
        return reply.status(statusCode).send({
          success: false,
          error: {
            code: error.code,
            message: error.message,
          },
        });
      }
      throw error;
    }
  });

  /**
   * POST /api/v1/auth/login
   * Authenticate with email/password, returns access + refresh tokens.
   */
  app.post('/login', async (request: FastifyRequest, reply: FastifyReply) => {
    const parsed = loginSchema.parse(request.body);

    try {
      const result = await AuthService.login(parsed, {
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
      });

      return reply.status(200).send({
        success: true,
        data: sessionResponse(request, reply, result),
      });
    } catch (error) {
      if (error instanceof AuthError) {
        return reply.status(401).send({
          success: false,
          error: {
            code: error.code,
            message: error.message,
          },
        });
      }
      throw error;
    }
  });

  /**
   * POST /api/v1/auth/refresh
   * Issue a new access token using a valid refresh token.
   */
  app.post('/refresh', async (request: FastifyRequest, reply: FastifyReply) => {
    const parsed = refreshTokenSchema.parse(request.body);

    try {
      const result = await AuthService.refresh(resolveRefreshToken(request, parsed.refreshToken));

      return reply.status(200).send({
        success: true,
        data: result,
      });
    } catch (error) {
      if (error instanceof AuthError) {
        return reply.status(401).send({
          success: false,
          error: {
            code: error.code,
            message: error.message,
          },
        });
      }
      throw error;
    }
  });

  /**
   * POST /api/v1/auth/logout
   * Invalidate the refresh token.
   */
  app.post('/logout', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as Record<string, unknown> | null;
    const refreshToken = body?.refreshToken as string | undefined;

    if (refreshToken) {
      await AuthService.logout(resolveRefreshToken(request, refreshToken));
    }

    clearSessionCookie(request, reply);
    return reply.status(200).send({
      success: true,
      data: { message: 'Sesión cerrada exitosamente' },
    });
  });

  /**
   * GET /api/v1/auth/me
   * Get the current authenticated user's profile.
   */
  app.get('/me', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload | null;

    if (!user) {
      return reply.status(401).send({
        success: false,
        error: { code: 'NOT_AUTHENTICATED', message: 'No autenticado' },
      });
    }

    // Query DB for full user data
    const { getDb } = await import('../../db/connection.js');
    const { users } = await import('../../db/schema.js');
    const { eq } = await import('drizzle-orm');
    const db = getDb();
    const dbUser = db.select({ id: users.id, name: users.name, email: users.email, role: users.role, avatar: users.avatar, createdAt: users.createdAt }).from(users).where(eq(users.id, user.userId)).get();

    if (!dbUser) {
      return reply.status(404).send({ success: false, error: { code: 'USER_NOT_FOUND', message: 'Usuario no encontrado' } });
    }

    return reply.status(200).send({
      success: true,
      data: dbUser,
    });
  });

  /**
   * PUT /api/v1/auth/me
   * Update current user's profile (name).
   */
  app.put('/me', { bodyLimit: 1401000 }, async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload | null;
    if (!user) {
      return reply.status(401).send({ success: false, error: { code: 'NOT_AUTHENTICATED', message: 'No autenticado' } });
    }

    const body = z.object({ name: z.string().trim().min(1).max(100).optional(), avatar: z.string().max(1400000).nullable().optional() }).parse(request.body);
    let avatar = body.avatar;
    if (avatar) {
      const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(avatar);
      try {
        if (!match?.[2]) throw new Error('Invalid image');
        const input = Buffer.from(match[2], 'base64');
        if (input.length > 1000000) throw new Error('Image too large');
        const image = sharp(input, { limitInputPixels: 16000000, animated: false });
        const metadata = await image.metadata();
        if (!['png', 'jpeg', 'webp'].includes(metadata.format ?? '')) throw new Error('Invalid image');
        const output = await image.rotate().resize(256, 256, { fit: 'cover' }).jpeg({ quality: 80 }).toBuffer();
        avatar = `data:image/jpeg;base64,${output.toString('base64')}`;
      } catch {
        return reply.status(400).send({ success: false, error: { code: 'INVALID_AVATAR', message: 'Choose a PNG, JPEG or WebP image under 1 MB and 16 megapixels.' } });
      }
    }

    const { getDb } = await import('../../db/connection.js');
    const { users } = await import('../../db/schema.js');
    const { eq } = await import('drizzle-orm');
    const db = getDb();

    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (body.name !== undefined) updates.name = body.name;
    if (avatar !== undefined) updates.avatar = avatar;

    const result = db.update(users).set(updates as any).where(eq(users.id, user.userId)).returning().get();

    return reply.status(200).send({
      success: true,
      data: { id: result!.id, name: result!.name, email: result!.email, role: result!.role, avatar: result!.avatar },
    });
  });

  /**
   * POST /api/v1/auth/change-password
   * Change user's password (requires current password).
   */
  app.post('/change-password', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload | null;
    if (!user) {
      return reply.status(401).send({ success: false, error: { code: 'NOT_AUTHENTICATED', message: 'No autenticado' } });
    }

    const body = request.body as Record<string, unknown> | null;
    const currentPassword = body?.currentPassword as string | undefined;
    const newPassword = body?.newPassword as string | undefined;

    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || !currentPassword || !newPassword) {
      return reply.status(400).send({ success: false, error: { code: 'BAD_REQUEST', message: 'Se requieren contraseña actual y nueva' } });
    }

    if (newPassword.length < 8) {
      return reply.status(400).send({ success: false, error: { code: 'WEAK_PASSWORD', message: 'La nueva contraseña debe tener al menos 8 caracteres' } });
    }

    const { getDb } = await import('../../db/connection.js');
    const { users } = await import('../../db/schema.js');
    const { eq } = await import('drizzle-orm');
    const bcrypt = await import('bcrypt');
    const db = getDb();

    const dbUser = db.select().from(users).where(eq(users.id, user.userId)).get();
    if (!dbUser) {
      return reply.status(404).send({ success: false, error: { code: 'USER_NOT_FOUND', message: 'Usuario no encontrado' } });
    }

    const isValid = await bcrypt.compare(currentPassword, dbUser.passwordHash);
    if (!isValid) {
      return reply.status(401).send({ success: false, error: { code: 'INVALID_PASSWORD', message: 'La contraseña actual es incorrecta' } });
    }

    await UserService.resetPassword(user.userId, newPassword);
    clearSessionCookie(request, reply);

    return reply.status(200).send({ success: true, data: { message: 'Contraseña actualizada exitosamente' } });
  });

  /**
   * POST /api/v1/auth/revoke-all-sessions
   * Revoke all refresh tokens for the current user.
   */
  app.post('/revoke-all-sessions', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload | null;
    if (!user) {
      return reply.status(401).send({ success: false, error: { code: 'NOT_AUTHENTICATED', message: 'No autenticado' } });
    }

    const { getDb } = await import('../../db/connection.js');
    const { refreshTokens } = await import('../../db/schema.js');
    const { eq } = await import('drizzle-orm');
    const db = getDb();

    db.delete(refreshTokens).where(eq(refreshTokens.userId, user.userId)).run();

    return reply.status(200).send({ success: true, data: { message: 'Todas las sesiones han sido cerradas' } });
  });

  // =========================================
  // TOTP 2FA (P4.12)
  // =========================================

  /**
   * GET /api/v1/auth/2fa/status
   * Report whether TOTP is enabled/pending and how many backup codes remain.
   */
  app.get('/2fa/status', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload | null;
    if (!user) {
      return reply.status(401).send({ success: false, error: { code: 'NOT_AUTHENTICATED', message: 'No autenticado' } });
    }
    try {
      const status = AuthService.getTotpStatus(user.userId);
      return reply.status(200).send({ success: true, data: status });
    } catch (error) {
      return handleAuthError(error, reply);
    }
  });

  /**
   * POST /api/v1/auth/2fa/enroll
   * Begin enrollment: returns a secret + otpauth URI (2FA not yet active).
   */
  app.post('/2fa/enroll', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload | null;
    if (!user) {
      return reply.status(401).send({ success: false, error: { code: 'NOT_AUTHENTICATED', message: 'No autenticado' } });
    }
    try {
      const enrollment = await AuthService.beginTotpEnrollment(user.userId);
      return reply.status(200).send({ success: true, data: enrollment });
    } catch (error) {
      return handleAuthError(error, reply);
    }
  });

  /**
   * POST /api/v1/auth/2fa/confirm
   * Confirm enrollment with a valid code; activates 2FA and returns backup codes.
   */
  app.post('/2fa/confirm', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload | null;
    if (!user) {
      return reply.status(401).send({ success: false, error: { code: 'NOT_AUTHENTICATED', message: 'No autenticado' } });
    }
    const parsed = totpCodeSchema.parse(request.body);
    try {
      const result = await AuthService.confirmTotpEnrollment(user.userId, parsed.code);
      return reply.status(200).send({ success: true, data: result });
    } catch (error) {
      return handleAuthError(error, reply);
    }
  });

  /**
   * POST /api/v1/auth/2fa/disable
   * Disable 2FA (requires a valid current TOTP or backup code).
   */
  app.post('/2fa/disable', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload | null;
    if (!user) {
      return reply.status(401).send({ success: false, error: { code: 'NOT_AUTHENTICATED', message: 'No autenticado' } });
    }
    const parsed = totpCodeSchema.parse(request.body);
    try {
      await AuthService.disableTotp(user.userId, parsed.code);
      return reply.status(200).send({ success: true, data: { message: 'Verificación en dos pasos desactivada' } });
    } catch (error) {
      return handleAuthError(error, reply);
    }
  });

  // =========================================
  // Sessions (P4.12)
  // =========================================

  /**
   * GET /api/v1/auth/sessions
   * List the current user's active sessions. If a refreshToken query param is
   * supplied, the matching session is flagged as current.
   */
  app.get('/sessions', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload | null;
    if (!user) {
      return reply.status(401).send({ success: false, error: { code: 'NOT_AUTHENTICATED', message: 'No autenticado' } });
    }
    const query = request.query as Record<string, unknown> | null;
    const marker = typeof query?.refreshToken === 'string' ? query.refreshToken : 'cookie';
    const currentToken = resolveRefreshToken(request, marker);
    const sessions = AuthService.listSessions(user.userId, currentToken);
    return reply.status(200).send({ success: true, data: sessions });
  });

  /**
   * DELETE /api/v1/auth/sessions/:id
   * Revoke a single session by id.
   */
  app.delete('/sessions/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload | null;
    if (!user) {
      return reply.status(401).send({ success: false, error: { code: 'NOT_AUTHENTICATED', message: 'No autenticado' } });
    }
    const params = request.params as Record<string, string>;
    const sessionId = Number(params.id);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return reply.status(400).send({ success: false, error: { code: 'BAD_REQUEST', message: 'Id de sesión inválido' } });
    }
    try {
      AuthService.revokeSession(sessionId, user.userId);
      return reply.status(200).send({ success: true, data: { message: 'Sesión revocada' } });
    } catch (error) {
      return handleAuthError(error, reply);
    }
  });
}

/**
 * Map AuthError codes to HTTP statuses for the 2FA/session endpoints.
 */
function handleAuthError(error: unknown, reply: FastifyReply) {
  if (error instanceof AuthError) {
    let statusCode = 400;
    if (error.code === 'USER_NOT_FOUND' || error.code === 'SESSION_NOT_FOUND') statusCode = 404;
    else if (error.code === 'TOTP_INVALID') statusCode = 401;
    return reply.status(statusCode).send({
      success: false,
      error: { code: error.code, message: error.message },
    });
  }
  throw error;
}
