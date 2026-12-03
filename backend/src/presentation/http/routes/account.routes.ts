import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AccountUseCases } from '../../../application/use-cases/accounts/account.use-cases.js';
import { getAuthenticatedUser } from '../middlewares/auth.guard.js';
import {
  createAccountSchema,
  listAccountsQuerySchema,
  updateAccountSchema,
} from '../schemas/account.schemas.js';
import { uuidParamSchema } from '../schemas/common.schemas.js';

export function registerAccountRoutes(
  app: FastifyInstance,
  useCases: AccountUseCases,
  authGuard: preHandlerHookHandler,
): void {
  app.get('/accounts', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const query = listAccountsQuerySchema.parse(request.query);
    return useCases.listAccounts(authUser.id, query);
  });

  app.get('/accounts/:id', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const { id } = uuidParamSchema.parse(request.params);
    const account = await useCases.getAccount(authUser.id, id);
    return { account };
  });

  app.post('/accounts', { preHandler: [authGuard] }, async (request, reply) => {
    const authUser = getAuthenticatedUser(request);
    const body = createAccountSchema.parse(request.body);
    const account = await useCases.createAccount(authUser.id, body);
    return reply.status(201).send({ account });
  });

  app.patch('/accounts/:id', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const { id } = uuidParamSchema.parse(request.params);
    const body = updateAccountSchema.parse(request.body);
    const account = await useCases.updateAccount(authUser.id, id, body);
    return { account };
  });

  app.delete('/accounts/:id', { preHandler: [authGuard] }, async (request, reply) => {
    const authUser = getAuthenticatedUser(request);
    const { id } = uuidParamSchema.parse(request.params);
    await useCases.deleteAccount(authUser.id, id);
    return reply.status(204).send();
  });
}
