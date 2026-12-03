import type { ExchangeRateEntity } from '../entities/index.js';
import type { Currency, ExchangeRateSource } from '../enums/domain.enums.js';

export interface CreateExchangeRateInput {
  userId: string | null;
  baseCurrency?: Currency;
  targetCurrency?: Currency;
  rate: string;
  source: ExchangeRateSource;
  effectiveDate?: Date;
}

export interface IExchangeRateRepository {
  findLatestForUser(userId: string): Promise<ExchangeRateEntity | null>;
  listByUser(userId: string, limit?: number): Promise<ExchangeRateEntity[]>;
  create(input: CreateExchangeRateInput): Promise<ExchangeRateEntity>;
}
