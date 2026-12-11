import { z } from 'zod';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { BudgetService, BudgetError } from '../../services/budget.service.js';
import { createBudgetSchema, updateBudgetSchema } from '../../validators/budget.schema.js';
import type { TokenPayload } from '../../services/auth.service.js';
import { BudgetComparisonService } from '../../services/budget-comparison.service.js';
import { AlertService } from '../../services/alert.service.js';

/**
 * Maps BudgetError codes to HTTP status codes.
 * BUDGET_NOT_FOUND → 404 Not Found
 * CATEGORY_NOT_FOUND, INVALID_PERIOD, NEXT_BUDGET_NOT_FOUND → 400 Bad Request
 */
function handleBudgetError(error: BudgetError, reply: FastifyReply): FastifyReply {
  const statusCode = error.code === 'BUDGET_NOT_FOUND' ? 404 : 400;
  return reply.status(statusCode).send({
    success: false,
    error: {
      code: error.code,
      message: error.message,
    },
  });
}

/**
 * Registers budget API routes.
 * All routes require authentication (handled by global auth middleware).
 *
 * Prefix: /api/v1/budgets (applied when registering this plugin)
 *
 * Requirements: 7.2
 */
export async function budgetRoutes(app: FastifyInstance): Promise<void> {
  const comparisonMonth = z.string().regex(/^(20\d{2}|21\d{2})-(0[1-9]|1[0-2])$/);
  app.get('/comparison', async request => {
    const { month, mode, from, until } = z.object({ month: comparisonMonth, mode: z.enum(['full', 'elapsed']).default('full'), from: z.string().date().optional(), until: z.string().date().optional() }).refine(q => (!q.from && !q.until) || (!!q.from && !!q.until && q.from <= q.until && Date.parse(q.until) - Date.parse(q.from) <= 366 * 86400000)).parse(request.query);
    return { success: true, data: BudgetComparisonService.compare((request.user as TokenPayload).userId, month, mode, undefined, from && until ? { start: from, end: until } : undefined) };
  });
  app.get('/comparison/history', async (request, reply) => {
    const { month, categoryId } = z.object({ month: comparisonMonth, categoryId: z.coerce.number().int().positive() }).parse(request.query);
    const data = BudgetComparisonService.history((request.user as TokenPayload).userId, categoryId, month);
    if (!data) return reply.code(404).send({ success: false, error: { code: 'CATEGORY_NOT_FOUND', message: 'Category not found' } });
    return { success: true, data };
  });
  app.get('/comparison/rules', async request => ({ success: true, data: BudgetComparisonService.rules((request.user as TokenPayload).userId) }));
  app.put('/comparison/rules', async (request, reply) => {
    const rule = z.object({ categoryId: z.number().int().positive(), enabled: z.boolean(), percentThreshold: z.number().finite().positive().max(10000), minimumDifference: z.number().finite().positive().max(999999999.99).multipleOf(0.01) }).strict().parse(request.body);
    const userId = (request.user as TokenPayload).userId;
    if (!BudgetComparisonService.saveRule(userId, rule)) return reply.code(400).send({ success: false, error: { code: 'CATEGORY_NOT_FOUND', message: 'Select one of your expense categories' } });
    AlertService.evaluateBudgetChanges(userId);
    return { success: true, data: rule };
  });
  const monthQuery = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), categoryId: z.coerce.number().int().positive().optional() });
  app.get('/overview', async request => {
    const { month } = monthQuery.parse(request.query);
    return { success: true, data: BudgetService.getMonthOverview((request.user as TokenPayload).userId, month) };
  });
  app.get('/overview/activity', async request => {
    const { month, categoryId, until, from } = monthQuery.extend({ from: z.string().date().optional(), until: z.string().date().optional() }).refine(q => q.from ? !!q.until && q.from.slice(0, 7) === q.month && q.from <= q.until && Date.parse(q.until) - Date.parse(q.from) <= 366 * 86400000 : !q.until || q.until.slice(0, 7) === q.month).parse(request.query);
    return { success: true, data: BudgetService.getMonthActivity((request.user as TokenPayload).userId, month, categoryId, until, from) };
  });
  /**
   * GET /api/v1/budgets/summary
   * Get budget summary: spent vs available for the current period.
   * Must be registered BEFORE /:id to avoid route conflicts.
   */
  app.get('/summary', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload;

    try {
      const summary = BudgetService.getSummary(user.userId);

      return reply.status(200).send({
        success: true,
        data: summary,
      });
    } catch (error) {
      if (error instanceof BudgetError) {
        return handleBudgetError(error, reply);
      }
      throw error;
    }
  });

  /**
   * GET /api/v1/budgets
   * List active budgets for the current period with spending progress.
   */
  app.get('/', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload;
    const { month } = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() }).parse(request.query);
    const currentBudgets = BudgetService.getCurrent(user.userId, month);

    return reply.status(200).send({
      success: true,
      data: currentBudgets,
    });
  });

  /**
   * GET /api/v1/budgets/:id
   * Get budget detail with per-category progress.
   */
  app.get('/:id/activity', async (request: FastifyRequest<{ Params: { id: string } }>, reply) => {
    const id = z.coerce.number().int().positive().parse(request.params.id);
    const filters = z.object({ categoryId: z.coerce.number().int().positive().optional(), tagId: z.coerce.number().int().positive().optional() }).parse(request.query);
    try {
      return { success: true, data: BudgetService.getActivity(id, (request.user as TokenPayload).userId, filters.categoryId, filters.tagId) };
    } catch (error) {
      if (error instanceof BudgetError) return handleBudgetError(error, reply);
      throw error;
    }
  });

  app.get('/:id', async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = request.user as TokenPayload;
    const id = parseInt(request.params.id, 10);

    if (isNaN(id)) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'INVALID_PARAM',
          message: 'El ID del presupuesto debe ser un número válido',
        },
      });
    }

    const budget = BudgetService.getById(id, user.userId);

    if (!budget) {
      return reply.status(404).send({
        success: false,
        error: {
          code: 'BUDGET_NOT_FOUND',
          message: 'Presupuesto no encontrado',
        },
      });
    }

    return reply.status(200).send({
      success: true,
      data: budget,
    });
  });

  /**
   * POST /api/v1/budgets
   * Create a new budget with category allocations.
   */
  app.post('/', async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as TokenPayload;

    const parsed = createBudgetSchema.parse(request.body);

    try {
      const budget = BudgetService.create(user.userId, parsed);

      return reply.status(201).send({
        success: true,
        data: budget,
      });
    } catch (error) {
      if (error instanceof BudgetError) {
        return handleBudgetError(error, reply);
      }
      throw error;
    }
  });

  /**
   * PUT /api/v1/budgets/:id
   * Edit an existing budget.
   */
  app.put('/:id', async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = request.user as TokenPayload;
    const id = parseInt(request.params.id, 10);

    if (isNaN(id)) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'INVALID_PARAM',
          message: 'El ID del presupuesto debe ser un número válido',
        },
      });
    }

    const parsed = updateBudgetSchema.parse(request.body);

    try {
      const updated = BudgetService.update(id, user.userId, parsed);

      return reply.status(200).send({
        success: true,
        data: updated,
      });
    } catch (error) {
      if (error instanceof BudgetError) {
        return handleBudgetError(error, reply);
      }
      throw error;
    }
  });

  /**
   * DELETE /api/v1/budgets/:id
   * Delete a budget and its category allocations.
   */
  app.delete('/:id', async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = request.user as TokenPayload;
    const id = parseInt(request.params.id, 10);

    if (isNaN(id)) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'INVALID_PARAM',
          message: 'El ID del presupuesto debe ser un número válido',
        },
      });
    }

    try {
      BudgetService.delete(id, user.userId);

      return reply.status(200).send({
        success: true,
        data: { message: 'Presupuesto eliminado exitosamente' },
      });
    } catch (error) {
      if (error instanceof BudgetError) {
        return handleBudgetError(error, reply);
      }
      throw error;
    }
  });
}
