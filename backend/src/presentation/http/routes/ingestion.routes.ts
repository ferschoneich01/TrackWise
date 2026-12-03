import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type {
  IInboundEmailIngestionHandler,
  InboundEmailWebhookVerifierPort,
} from '../../../application/ports/inbound-email-webhook.port.js';
import type { IngestionUseCases } from '../../../application/use-cases/ingestion/ingestion.use-cases.js';
import { getAuthenticatedUser } from '../middlewares/auth.guard.js';
import { importStatementSchema, parseTextSchema } from '../schemas/ingestion.schemas.js';

export function registerIngestionRoutes(
  app: FastifyInstance,
  useCases: IngestionUseCases,
  authGuard: preHandlerHookHandler,
): void {
  app.post('/transactions/parse-text', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const body = parseTextSchema.parse(request.body);
    return useCases.parseNotificationText(authUser.id, body);
  });

  app.post('/transactions/import-statement', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const body = importStatementSchema.parse(request.body);
    return useCases.previewStatementImport(authUser.id, body);
  });
}

export function registerWebhookRoutes(
  app: FastifyInstance,
  verifier: InboundEmailWebhookVerifierPort,
  handler: IInboundEmailIngestionHandler,
): void {
  app.register(async (webhookScope) => {
    webhookScope.addContentTypeParser(
      'application/json',
      { parseAs: 'buffer' },
      (request, body, done) => {
        const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
        (request as unknown as { rawBody?: Buffer }).rawBody = buf;
        try {
          const parsed = buf.length > 0 ? JSON.parse(buf.toString('utf8')) : {};
          done(null, parsed);
        } catch (err) {
          done(err as Error, undefined);
        }
      },
    );

    webhookScope.post('/webhooks/inbound-email', async (request) => {
      const rawBody =
        (request as unknown as { rawBody?: Buffer }).rawBody ??
        JSON.stringify(request.body ?? {});

      const message = verifier.verifyAndNormalize({
        rawBody,
        headers: request.headers as Record<string, string | string[] | undefined>,
        parsedBody: request.body,
      });

      return handler.handleInboundEmail(message);
    });
  });
}
