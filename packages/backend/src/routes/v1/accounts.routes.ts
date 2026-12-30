import { configureSync, referenceRate, subscriptions, syncSchema } from '../../services/exchange-sync.js';
import { history, saveQuote, today } from '../../services/fx.js';
import { getInstanceCurrency } from '../../config/currency.js';
import { z } from 'zod';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { AccountService, AccountError } from '../../services/account.service.js';
import { createAccountSchema, updateAccountSchema } from '../../validators/account.schema.js';
import type { TokenPayload } from '../../services/auth.service.js';

/**
 * Maps AccountError codes to HTTP status codes.
 * DUPLICATE_ACCOUNT_NAME → 409 Conflict
 * ACCOUNT_NOT_FOUND → 404 Not Found
 */
function handleAccountError(error: AccountError, reply: FastifyReply): FastifyReply {
  const statusCode = error.code === 'ACCOUNT_NOT_FOUND' ? 404 : error.code === 'INVALID_CURRENCY' ? 400 : 409;
  return reply.status(statusCode).send({
    success: false,
    error: {
      code: error.code,
      message: error.message,
    },
  });
}

/**
 * Registers account API routes.
 * All routes require authentication (handled by global auth middleware).
 *
 * Prefix: /api/v1/accounts (applied when registering this plugin)
 *
 * Requirements: 1.1, 1.3, 1.4, 1.5, 1.6, 1.7
 */
export async function accountRoutes(app: FastifyInstance): Promise<void> {
  app.get('/rates/preview', {config:{rateLimit:{max:30,timeWindow:'1 minute'}}}, async (request,reply) => {
    const {currency,base} = syncSchema.omit({enabled:true}).parse(request.query);
    if (currency === base) return {success:true,data:{rate:1,effective:today()}};
    try {
      return {success:true, data:await referenceRate(currency,base)};
    } catch {
      return reply.status(503).send({success:false,error:{code:'FX_UNAVAILABLE',message:'Rate unavailable'}});
    }
  });
  app.put('/rates/sync', async request => {
    const user = (request.user as TokenPayload).userId;
    await configureSync(user, syncSchema.parse(request.body));
    return { success:true, data:{ rates:history(user), sync:subscriptions(user) } };
  });
  app.get('/rates', async request => ({
    success: true, data: { base: getInstanceCurrency(), today: today(), sync:subscriptions((request.user as TokenPayload).userId), rates: history((request.user as TokenPayload).userId) },
  }));
  app.put('/rates', async request => {
    const user = (request.user as TokenPayload).userId;
    const { adopt } = z.object({ adopt: z.array(z.number().int().positive()).max(1000).optional() }).parse(request.body);
    saveQuote(user, request.body, adopt);
    return { success: true, data: history(user) };
  });
  app.patch<{ Params: { id: string } }>('/:id/reactivate', async (request, reply) => {
    const id = z.coerce.number().int().positive().parse(request.params.id);
    const body = z.object({ name: z.string().trim().min(1).max(100).optional() }).parse(request.body ?? {});
    try { return { success: true, data: await AccountService.reactivate(id, (request.user as TokenPayload).userId, body.name) }; }
    catch (error) { if (error instanceof AccountError) return handleAccountError(error, reply); throw error; }
  });
  /**
   * GET /api/v1/accounts
   * List all active accounts for the authenticated user with calculated balances.
   */
  app.get('/', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload;
    const query = z.object({ status: z.enum(['Activo', 'Inactivo']).default('Activo') }).parse(request.query);
    const accounts = await AccountService.getActive(user.userId, query.status);

    // Calculate balance for each account
    const accountsWithBalance = await Promise.all(
      accounts.map(async (account) => {
        const calculatedBalance = await AccountService.calculateBalance(account.id);
        return { ...account, calculatedBalance };
      })
    );

    return reply.status(200).send({
      success: true,
      data: accountsWithBalance,
    });
  });

  /**
   * GET /api/v1/accounts/:id
   * Get account detail with calculated balance.
   */
  app.get('/:id', async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = request.user as TokenPayload;
    const id = parseInt(request.params.id, 10);

    if (isNaN(id)) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'INVALID_PARAM',
          message: 'El ID de la cuenta debe ser un número válido',
        },
      });
    }

    const account = await AccountService.getById(id, user.userId);

    if (!account) {
      return reply.status(404).send({
        success: false,
        error: {
          code: 'ACCOUNT_NOT_FOUND',
          message: 'Cuenta no encontrada',
        },
      });
    }

    // Defense-in-depth: getById is now user-scoped, but keep the explicit check.
    if (account.userId !== user.userId) {
      return reply.status(404).send({
        success: false,
        error: {
          code: 'ACCOUNT_NOT_FOUND',
          message: 'Cuenta no encontrada',
        },
      });
    }

    const balance = await AccountService.calculateBalance(id);

    return reply.status(200).send({
      success: true,
      data: {
        ...account,
        calculatedBalance: balance,
      },
    });
  });

  /**
   * GET /api/v1/accounts/:id/statement
   * Credit-card statement summary (P4.2): owed, available credit, utilization,
   * next statement/due dates, APR, minimum payment, plus the payment history
   * (transfers INTO this credit account, newest first).
   */
  app.get('/:id/statement', async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = request.user as TokenPayload;
    const id = parseInt(request.params.id, 10);
    if (isNaN(id)) {
      return reply.status(400).send({ success: false, error: { code: 'INVALID_PARAM', message: 'El ID de la cuenta debe ser un número válido' } });
    }
    // Ownership check (getById is user-scoped).
    const account = await AccountService.getById(id, user.userId);
    if (!account || account.userId !== user.userId) {
      return reply.status(404).send({ success: false, error: { code: 'ACCOUNT_NOT_FOUND', message: 'Cuenta no encontrada' } });
    }
    try {
      const statement = await AccountService.getCreditStatement(id);
      const payments = AccountService.getCreditPayments(id, user.userId);
      return reply.status(200).send({ success: true, data: { ...statement, payments } });
    } catch (error) {
      if (error instanceof AccountError) {
        return handleAccountError(error, reply);
      }
      throw error;
    }
  });

  /**
   * POST /api/v1/accounts
   * Create a new account with validation.
   */
  app.post('/', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload;

    const parsed = createAccountSchema.parse(request.body);

    try {
      const account = await AccountService.create(user.userId, parsed);

      return reply.status(201).send({
        success: true,
        data: account,
      });
    } catch (error) {
      if (error instanceof AccountError) {
        return handleAccountError(error, reply);
      }
      throw error;
    }
  });

  /**
   * PUT /api/v1/accounts/:id
   * Edit an existing account with validation.
   */
  app.put('/:id', async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = request.user as TokenPayload;
    const id = parseInt(request.params.id, 10);

    if (isNaN(id)) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'INVALID_PARAM',
          message: 'El ID de la cuenta debe ser un número válido',
        },
      });
    }

    // Verify account exists and belongs to user (getById is user-scoped; kept explicit)
    const existing = await AccountService.getById(id, user.userId);
    if (!existing || existing.userId !== user.userId) {
      return reply.status(404).send({
        success: false,
        error: {
          code: 'ACCOUNT_NOT_FOUND',
          message: 'Cuenta no encontrada',
        },
      });
    }

    const parsed = updateAccountSchema.parse(request.body);

    try {
      const updated = await AccountService.update(id, user.userId, parsed);

      return reply.status(200).send({
        success: true,
        data: updated,
      });
    } catch (error) {
      if (error instanceof AccountError) {
        return handleAccountError(error, reply);
      }
      throw error;
    }
  });

  /**
   * PATCH /api/v1/accounts/:id/deactivate
   * Deactivate an account.
   */
  app.patch('/:id/deactivate', async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = request.user as TokenPayload;
    const id = parseInt(request.params.id, 10);

    if (isNaN(id)) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'INVALID_PARAM',
          message: 'El ID de la cuenta debe ser un número válido',
        },
      });
    }

    // Verify account exists and belongs to user (getById is user-scoped; kept explicit)
    const existing = await AccountService.getById(id, user.userId);
    if (!existing || existing.userId !== user.userId) {
      return reply.status(404).send({
        success: false,
        error: {
          code: 'ACCOUNT_NOT_FOUND',
          message: 'Cuenta no encontrada',
        },
      });
    }

    try {
      await AccountService.deactivate(id, user.userId);

      return reply.status(200).send({
        success: true,
        data: { message: 'Cuenta desactivada exitosamente' },
      });
    } catch (error) {
      if (error instanceof AccountError) {
        return handleAccountError(error, reply);
      }
      throw error;
    }
  });
}
