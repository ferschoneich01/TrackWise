import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { PurchaseSimulationUseCases } from '../../../application/use-cases/simulations/purchase-simulation.use-cases.js';
import { getAuthenticatedUser } from '../middlewares/auth.guard.js';
import { purchaseSimulationSchema } from '../schemas/simulation-ai.schemas.js';

export function registerSimulationRoutes(
  app: FastifyInstance,
  useCases: PurchaseSimulationUseCases,
  authGuard: preHandlerHookHandler,
): void {
  app.post('/simulations/purchase', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const body = purchaseSimulationSchema.parse(request.body);
    return useCases.simulatePurchase(authUser.id, body);
  });
}
