import type { AccountEntity } from '../../../domain/entities/index.js';
import type { AccountType, Currency } from '../../../domain/enums/domain.enums.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../../domain/errors/domain.error.js';
import type { AccountFilters, IAccountRepository } from '../../../domain/repositories/account.repository.js';
import type { IUserRepository } from '../../../domain/repositories/user.repository.js';
import { CurrencyConverterService } from '../../../domain/services/currency-converter.service.js';
import { Money } from '../../../domain/value-objects/money.vo.js';

export interface CreateAccountCommand {
  name: string;
  institution?: string | null;
  type: AccountType;
  currency: Currency;
  balance?: string;
  creditLimit?: string | null;
  cutOffDay?: number | null;
  paymentDueDay?: number | null;
  interestRate?: string | null;
  minimumPaymentPct?: string | null;
  color?: string | null;
  icon?: string | null;
}

export interface UpdateAccountCommand {
  name?: string;
  institution?: string | null;
  balance?: string;
  creditLimit?: string | null;
  cutOffDay?: number | null;
  paymentDueDay?: number | null;
  interestRate?: string | null;
  minimumPaymentPct?: string | null;
  color?: string | null;
  icon?: string | null;
  isArchived?: boolean;
}

export interface AccountsConsolidatedOverview {
  preferredCurrency: Currency;
  exchangeRateUsed: string;
  totalLiquidBalance: string;
  totalCreditCardDebt: string;
  netWorth: string;
  accounts: AccountEntity[];
}

export class AccountUseCases {
  constructor(
    private readonly accountRepository: IAccountRepository,
    private readonly userRepository: IUserRepository,
  ) {}

  public async listAccounts(
    userId: string,
    filters?: AccountFilters,
  ): Promise<AccountsConsolidatedOverview> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const accounts = await this.accountRepository.findAllByUser(userId, filters);
    const activeAccounts = accounts.filter((acc) => !acc.isArchived);

    const liquidBuckets = activeAccounts
      .filter((acc) => acc.type !== 'CREDIT_CARD')
      .map((acc) => ({ amount: acc.balance, currency: acc.currency }));

    const debtBuckets = activeAccounts
      .filter((acc) => acc.type === 'CREDIT_CARD')
      .map((acc) => ({ amount: acc.balance, currency: acc.currency }));

    const totalLiquid = CurrencyConverterService.consolidateBuckets(
      liquidBuckets,
      user.preferredCurrency,
      user.baseExchangeRate,
    );
    const totalDebt = CurrencyConverterService.consolidateBuckets(
      debtBuckets,
      user.preferredCurrency,
      user.baseExchangeRate,
    );
    const netWorth = totalLiquid.subtract(totalDebt);

    return {
      preferredCurrency: user.preferredCurrency,
      exchangeRateUsed: CurrencyConverterService.formatRate(user.baseExchangeRate),
      totalLiquidBalance: totalLiquid.toFixed(),
      totalCreditCardDebt: totalDebt.toFixed(),
      netWorth: netWorth.toFixed(),
      accounts,
    };
  }

  public async getAccount(userId: string, accountId: string): Promise<AccountEntity> {
    const account = await this.accountRepository.findById(accountId);
    if (!account) {
      throw new NotFoundError('Account not found');
    }
    if (account.userId !== userId) {
      throw new ForbiddenError('You cannot access another user account');
    }
    return account;
  }

  public async createAccount(
    userId: string,
    input: CreateAccountCommand,
  ): Promise<AccountEntity> {
    const balance = Money.of(input.balance ?? '0.00', input.currency);
    if (balance.amount.lt(0)) {
      throw new ValidationError('Initial balance cannot be negative');
    }

    if (input.type === 'CREDIT_CARD') {
      if (!input.creditLimit || Money.of(input.creditLimit, input.currency).amount.lte(0)) {
        throw new ValidationError('Credit card accounts require a positive creditLimit');
      }
      if (input.cutOffDay == null || input.paymentDueDay == null) {
        throw new ValidationError('Credit card accounts require cutOffDay and paymentDueDay');
      }
    }

    return this.accountRepository.create({
      userId,
      name: input.name.trim(),
      institution: input.institution?.trim() ?? null,
      type: input.type,
      currency: input.currency,
      balance: balance.toFixed(),
      creditLimit:
        input.creditLimit !== undefined && input.creditLimit !== null
          ? Money.of(input.creditLimit, input.currency).toFixed()
          : null,
      cutOffDay: input.cutOffDay ?? null,
      paymentDueDay: input.paymentDueDay ?? null,
      interestRate: input.interestRate ?? null,
      minimumPaymentPct: input.type === 'CREDIT_CARD' ? (input.minimumPaymentPct ?? '5.00') : null,
      color: input.color ?? null,
      icon: input.icon ?? null,
    });
  }

  public async updateAccount(
    userId: string,
    accountId: string,
    input: UpdateAccountCommand,
  ): Promise<AccountEntity> {
    const existing = await this.getAccount(userId, accountId);

    const nextBalance =
      input.balance !== undefined ? Money.of(input.balance, existing.currency).toFixed() : undefined;
    const nextLimit =
      input.creditLimit !== undefined
        ? input.creditLimit === null
          ? null
          : Money.of(input.creditLimit, existing.currency).toFixed()
        : undefined;

    return this.accountRepository.update(accountId, {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.institution !== undefined
        ? { institution: input.institution ? input.institution.trim() : null }
        : {}),
      ...(nextBalance !== undefined ? { balance: nextBalance } : {}),
      ...(nextLimit !== undefined ? { creditLimit: nextLimit } : {}),
      ...(input.cutOffDay !== undefined ? { cutOffDay: input.cutOffDay } : {}),
      ...(input.paymentDueDay !== undefined ? { paymentDueDay: input.paymentDueDay } : {}),
      ...(input.interestRate !== undefined ? { interestRate: input.interestRate } : {}),
      ...(input.minimumPaymentPct !== undefined
        ? { minimumPaymentPct: input.minimumPaymentPct }
        : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
      ...(input.icon !== undefined ? { icon: input.icon } : {}),
      ...(input.isArchived !== undefined ? { isArchived: input.isArchived } : {}),
    });
  }

  public async deleteAccount(userId: string, accountId: string): Promise<void> {
    await this.getAccount(userId, accountId);
    await this.accountRepository.delete(accountId);
  }
}
