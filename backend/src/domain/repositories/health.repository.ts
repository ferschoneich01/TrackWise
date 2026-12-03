export interface DatabaseHealthResult {
  connected: boolean;
  latencyMs: number;
  error?: string;
}

export interface IHealthRepository {
  checkDatabase(): Promise<DatabaseHealthResult>;
}
