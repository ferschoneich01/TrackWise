import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AiAdvisorUseCases } from '../../../application/use-cases/ai/ai-advisor.use-cases.js';
import { getAuthenticatedUser } from '../middlewares/auth.guard.js';
import {
  debtPlanRequestSchema,
  purchaseSimulationSchema,
} from '../schemas/simulation-ai.schemas.js';

export function registerAiRoutes(
  app: FastifyInstance,
  useCases: AiAdvisorUseCases,
  authGuard: preHandlerHookHandler,
): void {
  app.post('/ai/financial-advice', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const body = purchaseSimulationSchema.parse(request.body);
    return useCases.getPurchaseFinancialAdvice(authUser.id, body);
  });

  app.post('/ai/debt-plan', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const body = debtPlanRequestSchema.parse(request.body ?? {});
    return useCases.generateDebtPlan(authUser.id, body);
  });
}
