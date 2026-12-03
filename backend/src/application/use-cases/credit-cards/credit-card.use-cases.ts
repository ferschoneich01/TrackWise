import { Decimal } from 'decimal.js';
import type { InstallmentPlanEntity, TransactionEntity } from '../../../domain/entities/index.js';
import type { Currency } from '../../../domain/enums/domain.enums.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../../domain/errors/domain.error.js';
import type { IAccountRepository } from '../../../domain/repositories/account.repository.js';
import type { IInstallmentPlanRepository } from '../../../domain/repositories/installment-plan.repository.js';
import type { ITransactionRepository } from '../../../domain/repositories/transaction.repository.js';
import type { IUnitOfWork } from '../../../domain/repositories/unit-of-work.js';
import type { IUserRepository } from '../../../domain/repositories/user.repository.js';
import {
  CreditCardCycleCalculator,
  type CreditCardSummaryResult,
} from '../../../domain/services/credit-card-cycle.service.js';
import { CurrencyConverterService } from '../../../domain/services/currency-converter.service.js';
import { TransactionBalanceService } from '../../../domain/services/transaction-balance.service.js';
import { Money } from '../../../domain/value-objects/money.vo.js';

export interface PayCreditCardCommand {
  sourceAccountId: string;
  amount: string;
  currency?: Currency;
  paymentDate?: Date;
  description?: string;
  installmentPlanIdsToAdvance?: string[];
}

export interface PayCreditCardResult {
  paymentTransaction: TransactionEntity;
  sourceAccountBalance: string;
  creditCardSummary: CreditCardSummaryResult;
}

export interface CreateInstallmentPlanCommand {
  description: string;
  totalAmount: string;
  currency?: Currency;
  installmentsCount: number;
  interestRate?: string;
  categoryId?: string | null;
  startDate?: Date;
}

export class CreditCardUseCases {
  constructor(
    private readonly unitOfWork: IUnitOfWork,
    private readonly userRepository: IUserRepository,
    private readonly accountRepository: IAccountRepository,
    private readonly transactionRepository: ITransactionRepository,
    private readonly installmentPlanRepository: IInstallmentPlanRepository,
  ) {}

  public async listCardSummaries(
    userId: string,
    referenceDate?: Date,
  ): Promise<CreditCardSummaryResult[]> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const cards = await this.accountRepository.findAllByUser(userId, {
      type: 'CREDIT_CARD',
      includeArchived: false,
    });

    const summaries: CreditCardSummaryResult[] = [];
    for (const card of cards) {
      if (card.cutOffDay === null || card.paymentDueDay === null) {
        continue;
      }
      const summary = await this.buildSummaryForCard(
        userId,
        card.id,
        user.baseExchangeRate,
        referenceDate,
      );
      summaries.push(summary);
    }

    return summaries;
  }

  public async getCardSummary(
    userId: string,
    cardAccountId: string,
    referenceDate?: Date,
  ): Promise<CreditCardSummaryResult> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    return this.buildSummaryForCard(userId, cardAccountId, user.baseExchangeRate, referenceDate);
  }

  public async payCreditCard(
    userId: string,
    cardAccountId: string,
    command: PayCreditCardCommand,
  ): Promise<PayCreditCardResult> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const paymentDate = command.paymentDate ?? new Date();
    const exchangeRateSnapshot = CurrencyConverterService.formatRate(user.baseExchangeRate);

    const txResult = await this.unitOfWork.runInTransaction(async (repos) => {
      const cardAccount = await repos.accounts.findById(cardAccountId);
      if (!cardAccount) {
        throw new NotFoundError('Credit card account not found');
      }
      if (cardAccount.userId !== userId) {
        throw new ForbiddenError('You cannot pay another user credit card');
      }
      if (cardAccount.type !== 'CREDIT_CARD') {
        throw new ValidationError('Target account is not a CREDIT_CARD');
      }

      const sourceAccount = await repos.accounts.findById(command.sourceAccountId);
      if (!sourceAccount) {
        throw new NotFoundError('Source payment account not found');
      }
      if (sourceAccount.userId !== userId) {
        throw new ForbiddenError('You cannot pay from another user account');
      }

      const paymentCurrency = command.currency ?? cardAccount.currency;
      const paymentMoney = Money.of(command.amount, paymentCurrency);

      const balances = TransactionBalanceService.computeApply(sourceAccount, cardAccount, {
        type: 'CREDIT_CARD_PAYMENT',
        amount: paymentMoney.toFixed(),
        currency: paymentCurrency,
        exchangeRateSnapshot,
      });

      const updatedSource = await repos.accounts.update(sourceAccount.id, {
        balance: balances.nextSourceBalance,
      });
      await repos.accounts.update(cardAccount.id, {
        balance: balances.nextDestinationBalance!,
      });

      const paymentTransaction = await repos.transactions.create({
        userId,
        accountId: sourceAccount.id,
        destinationAccountId: cardAccount.id,
        type: 'CREDIT_CARD_PAYMENT',
        amount: paymentMoney.toFixed(),
        currency: paymentCurrency,
        exchangeRateSnapshot,
        description: command.description?.trim() ?? `Pago tarjeta ${cardAccount.name}`,
        transactionDate: paymentDate,
        ingestionSource: 'MANUAL',
      });

      if (command.installmentPlanIdsToAdvance?.length) {
        for (const planId of command.installmentPlanIdsToAdvance) {
          const plan = await repos.installmentPlans.findById(planId);
          if (!plan || plan.userId !== userId || plan.accountId !== cardAccount.id) {
            throw new ValidationError(`Invalid installmentPlanId "${planId}" for this credit card`);
          }
          if (plan.status === 'ACTIVE' && plan.paidInstallments < plan.installmentsCount) {
            const nextPaid = plan.paidInstallments + 1;
            const completed = nextPaid >= plan.installmentsCount;
            await repos.installmentPlans.update(plan.id, {
              paidInstallments: nextPaid,
              status: completed ? 'COMPLETED' : 'ACTIVE',
            });
          }
        }
      }

      return {
        paymentTransaction,
        sourceAccountBalance: updatedSource.balance,
      };
    });

    const creditCardSummary = await this.buildSummaryForCard(
      userId,
      cardAccountId,
      user.baseExchangeRate,
      paymentDate,
    );

    return {
      ...txResult,
      creditCardSummary,
    };
  }

  public async listInstallmentPlans(
    userId: string,
    cardAccountId: string,
  ): Promise<InstallmentPlanEntity[]> {
    const card = await this.accountRepository.findById(cardAccountId);
    if (!card) {
      throw new NotFoundError('Credit card account not found');
    }
    if (card.userId !== userId) {
      throw new ForbiddenError('You cannot access another user credit card');
    }
    return this.installmentPlanRepository.findAllByAccount(userId, cardAccountId);
  }

  public async createInstallmentPlan(
    userId: string,
    cardAccountId: string,
    command: CreateInstallmentPlanCommand,
  ): Promise<InstallmentPlanEntity> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const rateSnapshot = CurrencyConverterService.formatRate(user.baseExchangeRate);
    const startDate = command.startDate ?? new Date();

    return this.unitOfWork.runInTransaction(async (repos) => {
      const card = await repos.accounts.findById(cardAccountId);
      if (!card) {
        throw new NotFoundError('Credit card account not found');
      }
      if (card.userId !== userId) {
        throw new ForbiddenError('You cannot modify another user credit card');
      }
      if (card.type !== 'CREDIT_CARD') {
        throw new ValidationError('Installment plans can only be attached to CREDIT_CARD accounts');
      }

      if (command.categoryId) {
        const category = await repos.categories.findById(command.categoryId);
        if (!category || (category.userId !== null && category.userId !== userId)) {
          throw new NotFoundError('Category not found');
        }
      }

      const planCurrency = command.currency ?? card.currency;
      const totalMoney = Money.of(command.totalAmount, planCurrency);
      const interestRate = new Decimal(command.interestRate ?? '0.00')
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        .toFixed(2);

      const monthlyInstallment = CreditCardCycleCalculator.calculateInstallmentMonthlyAmount(
        totalMoney.toFixed(),
        planCurrency,
        command.installmentsCount,
        interestRate,
      );

      // Reserve total purchase principal against card credit limit & current balance
      const balances = TransactionBalanceService.computeApply(card, null, {
        type: 'EXPENSE',
        amount: totalMoney.toFixed(),
        currency: planCurrency,
        exchangeRateSnapshot: rateSnapshot,
      });

      await repos.accounts.update(card.id, {
        balance: balances.nextSourceBalance,
      });

      const plan = await repos.installmentPlans.create({
        userId,
        accountId: card.id,
        categoryId: command.categoryId ?? null,
        description: command.description.trim(),
        totalAmount: totalMoney.toFixed(),
        currency: planCurrency,
        exchangeRateSnapshot: rateSnapshot,
        installmentsCount: command.installmentsCount,
        monthlyInstallment: monthlyInstallment.toFixed(),
        interestRate,
        paidInstallments: 0,
        startDate,
        nextDueDate: null,
        status: 'ACTIVE',
      });

      await repos.transactions.create({
        userId,
        accountId: card.id,
        categoryId: command.categoryId ?? null,
        installmentPlanId: plan.id,
        type: 'EXPENSE',
        amount: totalMoney.toFixed(),
        currency: planCurrency,
        exchangeRateSnapshot: rateSnapshot,
        description: `${command.description.trim()} (${command.installmentsCount} cuotas)`,
        transactionDate: startDate,
        ingestionSource: 'MANUAL',
      });

      return plan;
    });
  }

  private async buildSummaryForCard(
    userId: string,
    cardAccountId: string,
    fallbackUsdToNioRate: string,
    referenceDate?: Date,
  ): Promise<CreditCardSummaryResult> {
    const card = await this.accountRepository.findById(cardAccountId);
    if (!card) {
      throw new NotFoundError('Credit card account not found');
    }
    if (card.userId !== userId) {
      throw new ForbiddenError('You cannot access another user credit card');
    }
    if (card.type !== 'CREDIT_CARD') {
      throw new ValidationError('Selected account is not a CREDIT_CARD');
    }
    if (card.cutOffDay === null || card.paymentDueDay === null) {
      throw new ValidationError('Credit card is missing cutOffDay or paymentDueDay');
    }

    const cycleDates = CreditCardCycleCalculator.computeCycleDates(
      card.cutOffDay,
      card.paymentDueDay,
      referenceDate,
    );

    const [transactionsInCycle, activeInstallmentPlans] = await Promise.all([
      this.transactionRepository.findAllForAccountInRange(
        userId,
        card.id,
        cycleDates.cycleStartDate,
        cycleDates.cycleEndTimestamp,
      ),
      this.installmentPlanRepository.findAllByAccount(userId, card.id, 'ACTIVE'),
    ]);

    return CreditCardCycleCalculator.calculateSummary({
      account: card,
      transactionsInCycle,
      activeInstallmentPlans,
      fallbackUsdToNioRate,
      referenceDate,
    });
  }
}
