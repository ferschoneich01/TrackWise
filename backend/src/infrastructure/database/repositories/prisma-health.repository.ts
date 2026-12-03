import type {
  DatabaseHealthResult,
  IHealthRepository,
} from '../../../domain/repositories/health.repository.js';
import type { PrismaService } from '../prisma/prisma.service.js';

export class PrismaHealthRepository implements IHealthRepository {
  constructor(private readonly prisma: PrismaService) {}

  public async checkDatabase(): Promise<DatabaseHealthResult> {
    const startedAt = performance.now();

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      const latencyMs = Number((performance.now() - startedAt).toFixed(2));
      return {
        connected: true,
        latencyMs,
      };
    } catch (error) {
      const latencyMs = Number((performance.now() - startedAt).toFixed(2));
      const message = error instanceof Error ? error.message : 'Unknown database connection error';
      return {
        connected: false,
        latencyMs,
        error: message,
      };
    }
  }
}
