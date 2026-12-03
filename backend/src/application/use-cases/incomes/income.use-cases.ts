import type { IncomeSourceEntity } from '../../../domain/entities/index.js';
import type { Currency, IncomeFrequency } from '../../../domain/enums/domain.enums.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../../domain/errors/domain.error.js';
import type { IAccountRepository } from '../../../domain/repositories/account.repository.js';
import type { IIncomeSourceRepository } from '../../../domain/repositories/income-source.repository.js';
import type { IUserRepository } from '../../../domain/repositories/user.repository.js';
import { CurrencyConverterService } from '../../../domain/services/currency-converter.service.js';
import { Money } from '../../../domain/value-objects/money.vo.js';

export interface CreateIncomeCommand {
  targetAccountId?: string | null;
  name: string;
  amount: string;
  currency: Currency;
  frequency: IncomeFrequency;
  paymentDays: number[];
  isActive?: boolean;
  notes?: string | null;
}

export interface UpdateIncomeCommand {
  targetAccountId?: string | null;
  name?: string;
  amount?: string;
  currency?: Currency;
  frequency?: IncomeFrequency;
  paymentDays?: number[];
  isActive?: boolean;
  notes?: string | null;
}

export interface IncomesOverviewResult {
  preferredCurrency: Currency;
  exchangeRateUsed: string;
  estimatedMonthlyTotal: string;
  incomes: IncomeSourceEntity[];
}

function monthlyMultiplier(frequency: IncomeFrequency, paymentDaysCount: number): number {
  switch (frequency) {
    case 'WEEKLY':
      return 4;
    case 'BIWEEKLY':
      return Math.max(2, paymentDaysCount || 2);
    case 'MONTHLY':
      return 1;
    case 'CUSTOM':
      return Math.max(1, paymentDaysCount || 1);
  }
}

export class IncomeUseCases {
  constructor(
    private readonly incomeRepository: IIncomeSourceRepository,
    private readonly accountRepository: IAccountRepository,
    private readonly userRepository: IUserRepository,
  ) {}

  public async listIncomes(
    userId: string,
    activeOnly = false,
  ): Promise<IncomesOverviewResult> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const incomes = await this.incomeRepository.findAllByUser(userId, activeOnly);
    const activeMonthlyItems = incomes
      .filter((inc) => inc.isActive)
      .map((inc) => {
        const multiplier = monthlyMultiplier(inc.frequency, inc.paymentDays.length);
        const monthly = Money.of(inc.amount, inc.currency).multiply(multiplier);
        return { amount: monthly.toFixed(), currency: inc.currency };
      });

    const estimatedMonthlyTotal = CurrencyConverterService.consolidateBuckets(
      activeMonthlyItems,
      user.preferredCurrency,
      user.baseExchangeRate,
    );

    return {
      preferredCurrency: user.preferredCurrency,
      exchangeRateUsed: CurrencyConverterService.formatRate(user.baseExchangeRate),
      estimatedMonthlyTotal: estimatedMonthlyTotal.toFixed(),
      incomes,
    };
  }

  public async getIncome(userId: string, incomeId: string): Promise<IncomeSourceEntity> {
    const income = await this.incomeRepository.findById(incomeId);
    if (!income) {
      throw new NotFoundError('Income source not found');
    }
    if (income.userId !== userId) {
      throw new ForbiddenError('You cannot access another user income source');
    }
    return income;
  }

  public async createIncome(
    userId: string,
    input: CreateIncomeCommand,
  ): Promise<IncomeSourceEntity> {
    const amount = Money.of(input.amount, input.currency);
    if (amount.amount.lte(0)) {
      throw new ValidationError('Income amount must be greater than zero');
    }

    if (input.targetAccountId) {
      await this.verifyAccountOwnership(userId, input.targetAccountId);
    }

    const uniqueSortedDays = Array.from(new Set(input.paymentDays)).sort((a, b) => a - b);

    return this.incomeRepository.create({
      userId,
      targetAccountId: input.targetAccountId ?? null,
      name: input.name.trim(),
      amount: amount.toFixed(),
      currency: input.currency,
      frequency: input.frequency,
      paymentDays: uniqueSortedDays,
      isActive: input.isActive ?? true,
      notes: input.notes?.trim() ?? null,
    });
  }

  public async updateIncome(
    userId: string,
    incomeId: string,
    input: UpdateIncomeCommand,
  ): Promise<IncomeSourceEntity> {
    const existing = await this.getIncome(userId, incomeId);

    if (input.targetAccountId) {
      await this.verifyAccountOwnership(userId, input.targetAccountId);
    }

    const nextCurrency = input.currency ?? existing.currency;
    const nextAmount =
      input.amount !== undefined ? Money.of(input.amount, nextCurrency) : undefined;
    if (nextAmount && nextAmount.amount.lte(0)) {
      throw new ValidationError('Income amount must be greater than zero');
    }

    const uniqueSortedDays = input.paymentDays
      ? Array.from(new Set(input.paymentDays)).sort((a, b) => a - b)
      : undefined;

    return this.incomeRepository.update(incomeId, {
      ...(input.targetAccountId !== undefined ? { targetAccountId: input.targetAccountId } : {}),
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(nextAmount !== undefined ? { amount: nextAmount.toFixed() } : {}),
      ...(input.currency !== undefined ? { currency: input.currency } : {}),
      ...(input.frequency !== undefined ? { frequency: input.frequency } : {}),
      ...(uniqueSortedDays !== undefined ? { paymentDays: uniqueSortedDays } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.notes !== undefined
        ? { notes: input.notes ? input.notes.trim() : null }
        : {}),
    });
  }

  public async deleteIncome(userId: string, incomeId: string): Promise<void> {
    await this.getIncome(userId, incomeId);
    await this.incomeRepository.delete(incomeId);
  }

  private async verifyAccountOwnership(userId: string, accountId: string): Promise<void> {
    const account = await this.accountRepository.findById(accountId);
    if (!account) {
      throw new NotFoundError('Target account not found');
    }
    if (account.userId !== userId) {
      throw new ForbiddenError('Cannot link income to another user account');
    }
  }
}
