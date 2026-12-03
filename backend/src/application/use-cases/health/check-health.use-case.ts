import type { DatabaseHealthResult, IHealthRepository } from '../../../domain/repositories/health.repository.js';

export interface HealthCheckResponse {
  status: 'ok' | 'error';
  service: string;
  version: string;
  environment: string;
  timestamp: string;
  uptimeSeconds: number;
  checks: {
    database: {
      status: 'up' | 'down';
      latencyMs: number;
      error?: string;
    };
  };
}

export interface CheckHealthDependencies {
  healthRepository: IHealthRepository;
  serviceVersion: string;
  environment: string;
}

export class CheckHealthUseCase {
  constructor(private readonly deps: CheckHealthDependencies) {}

  public async execute(): Promise<HealthCheckResponse> {
    const dbCheck: DatabaseHealthResult = await this.deps.healthRepository.checkDatabase();

    return {
      status: dbCheck.connected ? 'ok' : 'error',
      service: 'trackwise-backend',
      version: this.deps.serviceVersion,
      environment: this.deps.environment,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      checks: {
        database: {
          status: dbCheck.connected ? 'up' : 'down',
          latencyMs: dbCheck.latencyMs,
          ...(dbCheck.error ? { error: dbCheck.error } : {}),
        },
      },
    };
  }
}
