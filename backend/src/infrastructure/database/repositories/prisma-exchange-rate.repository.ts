import type { ExchangeRateEntity } from '../../../domain/entities/index.js';
import type {
  CreateExchangeRateInput,
  IExchangeRateRepository,
} from '../../../domain/repositories/exchange-rate.repository.js';
import { type PrismaDbClient, mapExchangeRateEntity } from './prisma-mappers.js';

export class PrismaExchangeRateRepository implements IExchangeRateRepository {
  constructor(private readonly db: PrismaDbClient) {}

  public async findLatestForUser(userId: string): Promise<ExchangeRateEntity | null> {
    const row = await this.db.exchangeRate.findFirst({
      where: { userId },
      orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }],
    });
    return row ? mapExchangeRateEntity(row) : null;
  }

  public async listByUser(userId: string, limit = 30): Promise<ExchangeRateEntity[]> {
    const rows = await this.db.exchangeRate.findMany({
      where: { userId },
      orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }],
      take: limit,
    });
    return rows.map(mapExchangeRateEntity);
  }

  public async create(input: CreateExchangeRateInput): Promise<ExchangeRateEntity> {
    const row = await this.db.exchangeRate.create({
      data: {
        userId: input.userId,
        baseCurrency: input.baseCurrency ?? 'USD',
        targetCurrency: input.targetCurrency ?? 'NIO',
        rate: input.rate,
        source: input.source,
        effectiveDate: input.effectiveDate ?? new Date(),
      },
    });
    return mapExchangeRateEntity(row);
  }
}
