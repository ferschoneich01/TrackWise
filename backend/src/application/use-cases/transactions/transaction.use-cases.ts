import type { TransactionEntity } from '../../../domain/entities/index.js';
import type {
  Currency,
  IngestionSource,
  TransactionType,
} from '../../../domain/enums/domain.enums.js';
import { ForbiddenError, NotFoundError } from '../../../domain/errors/domain.error.js';
import type {
  ITransactionRepository,
  PaginatedResult,
  TransactionQueryFilters,
} from '../../../domain/repositories/transaction.repository.js';
import type { IUnitOfWork, TransactionalRepositories } from '../../../domain/repositories/unit-of-work.js';
import { CurrencyConverterService } from '../../../domain/services/currency-converter.service.js';
import { TransactionBalanceService } from '../../../domain/services/transaction-balance.service.js';
import { Money } from '../../../domain/value-objects/money.vo.js';

export interface CreateTransactionCommand {
  accountId: string;
  destinationAccountId?: string | null;
  categoryId?: string | null;
  type: TransactionType;
  amount: string;
  currency: Currency;
  exchangeRateSnapshot?: string;
  description?: string | null;
  merchant?: string | null;
  transactionDate?: Date;
  isRecurring?: boolean;
  recurrenceRule?: string | null;
  ingestionSource?: IngestionSource;
  rawIngestionText?: string | null;
}

export interface UpdateTransactionCommand {
  accountId?: string;
  destinationAccountId?: string | null;
  categoryId?: string | null;
  type?: TransactionType;
  amount?: string;
  currency?: Currency;
  exchangeRateSnapshot?: string;
  description?: string | null;
  merchant?: string | null;
  transactionDate?: Date;
  isRecurring?: boolean;
  recurrenceRule?: string | null;
}

export class TransactionUseCases {
  constructor(
    private readonly unitOfWork: IUnitOfWork,
    private readonly transactionRepository: ITransactionRepository,
  ) {}

  public async listTransactions(
    userId: string,
    filters: TransactionQueryFilters,
  ): Promise<PaginatedResult<TransactionEntity>> {
    return this.transactionRepository.findManyByUser(userId, filters);
  }

  public async getTransaction(userId: string, transactionId: string): Promise<TransactionEntity> {
    const tx = await this.transactionRepository.findById(transactionId);
    if (!tx) {
      throw new NotFoundError('Transaction not found');
    }
    if (tx.userId !== userId) {
      throw new ForbiddenError('You cannot access another user transaction');
    }
    return tx;
  }

  public async createTransaction(
    userId: string,
    command: CreateTransactionCommand,
  ): Promise<TransactionEntity> {
    return this.unitOfWork.runInTransaction(async (repos) => {
      const user = await repos.users.findById(userId);
      if (!user) {
        throw new NotFoundError('User not found');
      }

      const sourceAccount = await this.getOwnedAccount(repos, userId, command.accountId);
      const destAccount = command.destinationAccountId
        ? await this.getOwnedAccount(repos, userId, command.destinationAccountId)
        : null;

      if (command.categoryId) {
        await this.verifyCategoryAccessible(repos, userId, command.categoryId);
      }

      const rateSnapshot = CurrencyConverterService.formatRate(
        command.exchangeRateSnapshot ?? user.baseExchangeRate,
      );
      const amountMoney = Money.of(command.amount, command.currency);

      const balances = TransactionBalanceService.computeApply(sourceAccount, destAccount, {
        type: command.type,
        amount: amountMoney.toFixed(),
        currency: command.currency,
        exchangeRateSnapshot: rateSnapshot,
      });

      await repos.accounts.update(sourceAccount.id, {
        balance: balances.nextSourceBalance,
      });
      if (destAccount && balances.nextDestinationBalance !== undefined) {
        await repos.accounts.update(destAccount.id, {
          balance: balances.nextDestinationBalance,
        });
      }

      return repos.transactions.create({
        userId,
        accountId: sourceAccount.id,
        destinationAccountId: destAccount?.id ?? null,
        categoryId: command.categoryId ?? null,
        type: command.type,
        amount: amountMoney.toFixed(),
        currency: command.currency,
        exchangeRateSnapshot: rateSnapshot,
        description: command.description?.trim() ?? null,
        merchant: command.merchant?.trim() ?? null,
        transactionDate: command.transactionDate ?? new Date(),
        isRecurring: command.isRecurring ?? false,
        recurrenceRule: command.recurrenceRule?.trim() ?? null,
        ingestionSource: command.ingestionSource ?? 'MANUAL',
        rawIngestionText: command.rawIngestionText ?? null,
      });
    });
  }

  public async updateTransaction(
    userId: string,
    transactionId: string,
    command: UpdateTransactionCommand,
  ): Promise<TransactionEntity> {
    return this.unitOfWork.runInTransaction(async (repos) => {
      const existing = await repos.transactions.findById(transactionId);
      if (!existing) {
        throw new NotFoundError('Transaction not found');
      }
      if (existing.userId !== userId) {
        throw new ForbiddenError('You cannot modify another user transaction');
      }

      // 1. Revert existing balance impact
      const oldSource = await this.getOwnedAccount(repos, userId, existing.accountId);
      const oldDest = existing.destinationAccountId
        ? await this.getOwnedAccount(repos, userId, existing.destinationAccountId)
        : null;

      const reverted = TransactionBalanceService.computeRevert(oldSource, oldDest, {
        type: existing.type,
        amount: existing.amount,
        currency: existing.currency,
        exchangeRateSnapshot: existing.exchangeRateSnapshot,
      });

      await repos.accounts.update(oldSource.id, { balance: reverted.nextSourceBalance });
      if (oldDest && reverted.nextDestinationBalance !== undefined) {
        await repos.accounts.update(oldDest.id, { balance: reverted.nextDestinationBalance });
      }

      // 2. Apply updated transaction impact on fresh account states
      const nextAccountId = command.accountId ?? existing.accountId;
      const nextDestAccountId =
        command.destinationAccountId !== undefined
          ? command.destinationAccountId
          : existing.destinationAccountId;
      const nextType = command.type ?? existing.type;
      const nextCurrency = command.currency ?? existing.currency;
      const nextAmount = Money.of(command.amount ?? existing.amount, nextCurrency).toFixed();
      const nextRate = CurrencyConverterService.formatRate(
        command.exchangeRateSnapshot ?? existing.exchangeRateSnapshot,
      );

      if (command.categoryId) {
        await this.verifyCategoryAccessible(repos, userId, command.categoryId);
      }

      const newSource = await this.getOwnedAccount(repos, userId, nextAccountId);
      const newDest = nextDestAccountId
        ? await this.getOwnedAccount(repos, userId, nextDestAccountId)
        : null;

      const applied = TransactionBalanceService.computeApply(newSource, newDest, {
        type: nextType,
        amount: nextAmount,
        currency: nextCurrency,
        exchangeRateSnapshot: nextRate,
      });

      await repos.accounts.update(newSource.id, { balance: applied.nextSourceBalance });
      if (newDest && applied.nextDestinationBalance !== undefined) {
        await repos.accounts.update(newDest.id, { balance: applied.nextDestinationBalance });
      }

      return repos.transactions.update(transactionId, {
        accountId: nextAccountId,
        destinationAccountId: nextDestAccountId,
        ...(command.categoryId !== undefined ? { categoryId: command.categoryId } : {}),
        type: nextType,
        amount: nextAmount,
        currency: nextCurrency,
        exchangeRateSnapshot: nextRate,
        ...(command.description !== undefined
          ? { description: command.description ? command.description.trim() : null }
          : {}),
        ...(command.merchant !== undefined
          ? { merchant: command.merchant ? command.merchant.trim() : null }
          : {}),
        ...(command.transactionDate !== undefined
          ? { transactionDate: command.transactionDate }
          : {}),
        ...(command.isRecurring !== undefined ? { isRecurring: command.isRecurring } : {}),
        ...(command.recurrenceRule !== undefined
          ? { recurrenceRule: command.recurrenceRule ? command.recurrenceRule.trim() : null }
          : {}),
      });
    });
  }

  public async deleteTransaction(userId: string, transactionId: string): Promise<void> {
    await this.unitOfWork.runInTransaction(async (repos) => {
      const existing = await repos.transactions.findById(transactionId);
      if (!existing) {
        throw new NotFoundError('Transaction not found');
      }
      if (existing.userId !== userId) {
        throw new ForbiddenError('You cannot delete another user transaction');
      }

      const source = await this.getOwnedAccount(repos, userId, existing.accountId);
      const dest = existing.destinationAccountId
        ? await this.getOwnedAccount(repos, userId, existing.destinationAccountId)
        : null;

      const reverted = TransactionBalanceService.computeRevert(source, dest, {
        type: existing.type,
        amount: existing.amount,
        currency: existing.currency,
        exchangeRateSnapshot: existing.exchangeRateSnapshot,
      });

      await repos.accounts.update(source.id, { balance: reverted.nextSourceBalance });
      if (dest && reverted.nextDestinationBalance !== undefined) {
        await repos.accounts.update(dest.id, { balance: reverted.nextDestinationBalance });
      }

      await repos.transactions.delete(transactionId);
    });
  }

  private async getOwnedAccount(
    repos: TransactionalRepositories,
    userId: string,
    accountId: string,
  ) {
    const account = await repos.accounts.findById(accountId);
    if (!account) {
      throw new NotFoundError(`Account "${accountId}" not found`);
    }
    if (account.userId !== userId) {
      throw new ForbiddenError('You cannot use another user account');
    }
    return account;
  }

  private async verifyCategoryAccessible(
    repos: TransactionalRepositories,
    userId: string,
    categoryId: string,
  ): Promise<void> {
    const category = await repos.categories.findById(categoryId);
    if (!category) {
      throw new NotFoundError('Category not found');
    }
    if (category.userId !== null && category.userId !== userId) {
      throw new ForbiddenError('You cannot use another user category');
    }
  }
}
