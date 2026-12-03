import type { Currency } from '../../../domain/enums/domain.enums.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../../domain/errors/domain.error.js';
import type { IAccountRepository } from '../../../domain/repositories/account.repository.js';
import type { ICategoryRepository } from '../../../domain/repositories/category.repository.js';
import type { IIncomeSourceRepository } from '../../../domain/repositories/income-source.repository.js';
import type { IInstallmentPlanRepository } from '../../../domain/repositories/installment-plan.repository.js';
import type { ITransactionRepository } from '../../../domain/repositories/transaction.repository.js';
import type { IUserRepository } from '../../../domain/repositories/user.repository.js';
import {
  type PurchasePaymentMethod,
  type PurchaseSimulationResult,
  PurchaseSimulatorService,
} from '../../../domain/services/purchase-simulator.service.js';

export interface SimulatePurchaseCommand {
  description?: string;
  amount: string;
  currency: Currency;
  paymentMethod: PurchasePaymentMethod;
  cardAccountId?: string | null;
  accountId?: string | null;
  installmentsCount?: number;
  monthlyInterestRate?: string;
  horizonMonths?: number;
  referenceDate?: Date;
}

export class PurchaseSimulationUseCases {
  constructor(
    private readonly userRepository: IUserRepository,
    private readonly accountRepository: IAccountRepository,
    private readonly incomeSourceRepository: IIncomeSourceRepository,
    private readonly categoryRepository: ICategoryRepository,
    private readonly transactionRepository: ITransactionRepository,
    private readonly installmentPlanRepository: IInstallmentPlanRepository,
  ) {}

  public async simulatePurchase(
    userId: string,
    command: SimulatePurchaseCommand,
  ): Promise<PurchaseSimulationResult> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const [accounts, incomeSources, categories, recurringExpenses, activeInstallmentPlans] =
      await Promise.all([
        this.accountRepository.findAllByUser(userId, { includeArchived: false }),
        this.incomeSourceRepository.findAllByUser(userId, true),
        this.categoryRepository.findAllForUser(userId),
        this.transactionRepository.findRecurringExpensesByUser(userId),
        this.installmentPlanRepository.findAllByUser(userId, 'ACTIVE'),
      ]);

    const cardId = command.cardAccountId ?? null;
    let cardAccount = null;
    if (cardId) {
      cardAccount = accounts.find((acc) => acc.id === cardId) ?? null;
      if (!cardAccount) {
        const externalCheck = await this.accountRepository.findById(cardId);
        if (externalCheck && externalCheck.userId !== userId) {
          throw new ForbiddenError('You cannot simulate with another user credit card');
        }
        throw new NotFoundError('Credit card account not found');
      }
      if (cardAccount.type !== 'CREDIT_CARD') {
        throw new ValidationError('cardAccountId must reference a CREDIT_CARD account');
      }
    }

    const cashId = command.accountId ?? null;
    let cashAccount = null;
    if (cashId) {
      cashAccount = accounts.find((acc) => acc.id === cashId) ?? null;
      if (!cashAccount) {
        const externalCheck = await this.accountRepository.findById(cashId);
        if (externalCheck && externalCheck.userId !== userId) {
          throw new ForbiddenError('You cannot simulate with another user account');
        }
        throw new NotFoundError('Account not found');
      }
      if (cashAccount.type === 'CREDIT_CARD') {
        throw new ValidationError('CASH simulation accountId must be a liquid account');
      }
    }

    return PurchaseSimulatorService.simulate({
      ...(command.description ? { description: command.description.trim() } : {}),
      amount: command.amount,
      currency: command.currency,
      paymentMethod: command.paymentMethod,
      installmentsCount: command.installmentsCount ?? 1,
      monthlyInterestRate: command.monthlyInterestRate ?? '0.00',
      preferredCurrency: user.preferredCurrency,
      usdToNioRate: user.baseExchangeRate,
      accounts,
      cardAccount,
      cashAccount,
      incomeSources,
      categories,
      recurringExpenses,
      activeInstallmentPlans,
      horizonMonths: command.horizonMonths ?? 6,
      referenceDate: command.referenceDate,
    });
  }
}
