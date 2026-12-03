import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { ExchangeRateUseCases } from '../../../application/use-cases/exchange-rates/exchange-rate.use-cases.js';
import { getAuthenticatedUser } from '../middlewares/auth.guard.js';
import {
  convertCurrencySchema,
  exchangeRateHistoryQuerySchema,
  updateExchangeRateSchema,
} from '../schemas/exchange-rate.schemas.js';

export function registerExchangeRateRoutes(
  app: FastifyInstance,
  useCases: ExchangeRateUseCases,
  authGuard: preHandlerHookHandler,
): void {
  app.get('/exchange-rates/current', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    return useCases.getCurrent(authUser.id);
  });

  app.put('/exchange-rates/current', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const body = updateExchangeRateSchema.parse(request.body);
    const exchangeRate = await useCases.updateCurrent(authUser.id, body);
    return { exchangeRate };
  });

  app.get('/exchange-rates/history', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const query = exchangeRateHistoryQuerySchema.parse(request.query);
    const history = await useCases.listHistory(authUser.id, query.limit);
    return { history };
  });

  app.post('/exchange-rates/convert', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const body = convertCurrencySchema.parse(request.body);
    return useCases.convertAmount(authUser.id, body);
  });
}
