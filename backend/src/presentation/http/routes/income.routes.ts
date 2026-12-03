import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { IncomeUseCases } from '../../../application/use-cases/incomes/income.use-cases.js';
import { getAuthenticatedUser } from '../middlewares/auth.guard.js';
import { uuidParamSchema } from '../schemas/common.schemas.js';
import {
  createIncomeSchema,
  listIncomesQuerySchema,
  updateIncomeSchema,
} from '../schemas/income.schemas.js';

export function registerIncomeRoutes(
  app: FastifyInstance,
  useCases: IncomeUseCases,
  authGuard: preHandlerHookHandler,
): void {
  app.get('/incomes', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const query = listIncomesQuerySchema.parse(request.query);
    return useCases.listIncomes(authUser.id, query.activeOnly ?? false);
  });

  app.get('/incomes/:id', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const { id } = uuidParamSchema.parse(request.params);
    const income = await useCases.getIncome(authUser.id, id);
    return { income };
  });

  app.post('/incomes', { preHandler: [authGuard] }, async (request, reply) => {
    const authUser = getAuthenticatedUser(request);
    const body = createIncomeSchema.parse(request.body);
    const income = await useCases.createIncome(authUser.id, body);
    return reply.status(201).send({ income });
  });

  app.patch('/incomes/:id', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const { id } = uuidParamSchema.parse(request.params);
    const body = updateIncomeSchema.parse(request.body);
    const income = await useCases.updateIncome(authUser.id, id, body);
    return { income };
  });

  app.delete('/incomes/:id', { preHandler: [authGuard] }, async (request, reply) => {
    const authUser = getAuthenticatedUser(request);
    const { id } = uuidParamSchema.parse(request.params);
    await useCases.deleteIncome(authUser.id, id);
    return reply.status(204).send();
  });
}
