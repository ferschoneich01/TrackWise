import type { ExchangeRateEntity } from '../../../domain/entities/index.js';
import type { Currency, ExchangeRateSource } from '../../../domain/enums/domain.enums.js';
import { NotFoundError } from '../../../domain/errors/domain.error.js';
import type { IExchangeRateRepository } from '../../../domain/repositories/exchange-rate.repository.js';
import type { IUnitOfWork } from '../../../domain/repositories/unit-of-work.js';
import type { IUserRepository } from '../../../domain/repositories/user.repository.js';
import {
  type ConversionResult,
  CurrencyConverterService,
} from '../../../domain/services/currency-converter.service.js';

export interface CurrentExchangeRateResult {
  baseCurrency: Currency;
  targetCurrency: Currency;
  rate: string;
  preferredCurrency: Currency;
  latestEntry: ExchangeRateEntity | null;
}

export class ExchangeRateUseCases {
  constructor(
    private readonly unitOfWork: IUnitOfWork,
    private readonly userRepository: IUserRepository,
    private readonly exchangeRateRepository: IExchangeRateRepository,
  ) {}

  public async getCurrent(userId: string): Promise<CurrentExchangeRateResult> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const latestEntry = await this.exchangeRateRepository.findLatestForUser(userId);

    return {
      baseCurrency: 'USD',
      targetCurrency: 'NIO',
      rate: CurrencyConverterService.formatRate(user.baseExchangeRate),
      preferredCurrency: user.preferredCurrency,
      latestEntry,
    };
  }

  public async updateCurrent(
    userId: string,
    input: { rate: string; source?: ExchangeRateSource; effectiveDate?: Date },
  ): Promise<ExchangeRateEntity> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const normalizedRate = CurrencyConverterService.formatRate(input.rate);

    return this.unitOfWork.runInTransaction(async (repos) => {
      await repos.users.update(userId, { baseExchangeRate: normalizedRate });
      return repos.exchangeRates.create({
        userId,
        baseCurrency: 'USD',
        targetCurrency: 'NIO',
        rate: normalizedRate,
        source: input.source ?? 'MANUAL',
        effectiveDate: input.effectiveDate ?? new Date(),
      });
    });
  }

  public async listHistory(userId: string, limit = 30): Promise<ExchangeRateEntity[]> {
    return this.exchangeRateRepository.listByUser(userId, limit);
  }

  public async convertAmount(
    userId: string,
    input: { amount: string; from: Currency; to: Currency; rate?: string },
  ): Promise<ConversionResult> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const activeRate = input.rate ?? user.baseExchangeRate;
    return CurrencyConverterService.convert({
      amount: input.amount,
      from: input.from,
      to: input.to,
      usdToNioRate: activeRate,
    });
  }
}
