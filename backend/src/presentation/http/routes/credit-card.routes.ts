import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { CreditCardUseCases } from '../../../application/use-cases/credit-cards/credit-card.use-cases.js';
import { getAuthenticatedUser } from '../middlewares/auth.guard.js';
import { uuidParamSchema } from '../schemas/common.schemas.js';
import {
  cardSummaryQuerySchema,
  createInstallmentPlanSchema,
  payCreditCardSchema,
} from '../schemas/credit-card.schemas.js';

export function registerCreditCardRoutes(
  app: FastifyInstance,
  useCases: CreditCardUseCases,
  authGuard: preHandlerHookHandler,
): void {
  app.get('/credit-cards', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const query = cardSummaryQuerySchema.parse(request.query);
    const cards = await useCases.listCardSummaries(authUser.id, query.referenceDate);
    return { cards };
  });

  app.get('/credit-cards/:id/summary', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const { id } = uuidParamSchema.parse(request.params);
    const query = cardSummaryQuerySchema.parse(request.query);
    const summary = await useCases.getCardSummary(authUser.id, id, query.referenceDate);
    return { summary };
  });

  app.post('/credit-cards/:id/pay', { preHandler: [authGuard] }, async (request, reply) => {
    const authUser = getAuthenticatedUser(request);
    const { id } = uuidParamSchema.parse(request.params);
    const body = payCreditCardSchema.parse(request.body);
    const result = await useCases.payCreditCard(authUser.id, id, body);
    return reply.status(201).send(result);
  });

  app.get('/credit-cards/:id/installments', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const { id } = uuidParamSchema.parse(request.params);
    const installmentPlans = await useCases.listInstallmentPlans(authUser.id, id);
    return { installmentPlans };
  });

  app.post(
    '/credit-cards/:id/installments',
    { preHandler: [authGuard] },
    async (request, reply) => {
      const authUser = getAuthenticatedUser(request);
      const { id } = uuidParamSchema.parse(request.params);
      const body = createInstallmentPlanSchema.parse(request.body);
      const installmentPlan = await useCases.createInstallmentPlan(authUser.id, id, body);
      return reply.status(201).send({ installmentPlan });
    },
  );
}
