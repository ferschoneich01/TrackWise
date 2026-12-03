import type { FastifyReply, FastifyRequest } from 'fastify';
import type { CheckHealthUseCase } from '../../../application/use-cases/health/check-health.use-case.js';

export class HealthController {
  constructor(private readonly checkHealthUseCase: CheckHealthUseCase) {}

  public async handle(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await this.checkHealthUseCase.execute();
    const httpStatus = result.status === 'ok' ? 200 : 503;
    await reply.status(httpStatus).send(result);
  }
}
