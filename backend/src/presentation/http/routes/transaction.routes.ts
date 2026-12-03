import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { TransactionUseCases } from '../../../application/use-cases/transactions/transaction.use-cases.js';
import { getAuthenticatedUser } from '../middlewares/auth.guard.js';
import { uuidParamSchema } from '../schemas/common.schemas.js';
import {
  createTransactionSchema,
  listTransactionsQuerySchema,
  updateTransactionSchema,
} from '../schemas/transaction.schemas.js';

export function registerTransactionRoutes(
  app: FastifyInstance,
  useCases: TransactionUseCases,
  authGuard: preHandlerHookHandler,
): void {
  app.get('/transactions', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const query = listTransactionsQuerySchema.parse(request.query);
    return useCases.listTransactions(authUser.id, query);
  });

  app.get('/transactions/:id', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const { id } = uuidParamSchema.parse(request.params);
    const transaction = await useCases.getTransaction(authUser.id, id);
    return { transaction };
  });

  app.post('/transactions', { preHandler: [authGuard] }, async (request, reply) => {
    const authUser = getAuthenticatedUser(request);
    const body = createTransactionSchema.parse(request.body);
    const transaction = await useCases.createTransaction(authUser.id, body);
    return reply.status(201).send({ transaction });
  });

  app.patch('/transactions/:id', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const { id } = uuidParamSchema.parse(request.params);
    const body = updateTransactionSchema.parse(request.body);
    const transaction = await useCases.updateTransaction(authUser.id, id, body);
    return { transaction };
  });

  app.delete('/transactions/:id', { preHandler: [authGuard] }, async (request, reply) => {
    const authUser = getAuthenticatedUser(request);
    const { id } = uuidParamSchema.parse(request.params);
    await useCases.deleteTransaction(authUser.id, id);
    return reply.status(204).send();
  });
}
