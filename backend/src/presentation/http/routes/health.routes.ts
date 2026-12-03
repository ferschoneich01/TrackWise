import type { FastifyInstance } from 'fastify';
import type { HealthController } from '../controllers/health.controller.js';

export function registerHealthRoutes(app: FastifyInstance, controller: HealthController): void {
  app.get(
    '/health',
    {
      config: {
        rateLimit: false,
      },
    },
    (request, reply) => controller.handle(request, reply),
  );
}
