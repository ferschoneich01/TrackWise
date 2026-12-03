import { Decimal } from 'decimal.js';
import type { AccountEntity } from '../entities/index.js';
import type { Currency, TransactionType } from '../enums/domain.enums.js';
import { ValidationError } from '../errors/domain.error.js';
import { Money } from '../value-objects/money.vo.js';
import { CurrencyConverterService } from './currency-converter.service.js';

export interface BalanceMutationInput {
  type: TransactionType;
  amount: Decimal.Value;
  currency: Currency;
  exchangeRateSnapshot: Decimal.Value;
}

export interface ComputedBalanceResult {
  nextSourceBalance: string;
  nextDestinationBalance?: string;
}

/**
 * Pure domain service computing deterministic account balance transitions
 * for INCOME, EXPENSE, TRANSFER, and CREDIT_CARD_PAYMENT.
 */
export class TransactionBalanceService {
  public static computeApply(
    sourceAccount: AccountEntity,
    destinationAccount: AccountEntity | null,
    tx: BalanceMutationInput,
  ): ComputedBalanceResult {
    const rate = CurrencyConverterService.normalizeRate(tx.exchangeRateSnapshot);
    const txInSource = CurrencyConverterService.toMoney(
      tx.amount,
      tx.currency,
      sourceAccount.currency,
      rate,
    );

    if (txInSource.amount.lte(0)) {
      throw new ValidationError('Transaction amount must be greater than zero');
    }

    const sourceBalance = Money.of(sourceAccount.balance, sourceAccount.currency);

    if (tx.type === 'INCOME') {
      if (destinationAccount !== null) {
        throw new ValidationError('INCOME transactions cannot specify destinationAccountId');
      }
      if (sourceAccount.type === 'CREDIT_CARD') {
        const nextDebt = Decimal.max(0, sourceBalance.amount.minus(txInSource.amount));
        return { nextSourceBalance: Money.of(nextDebt, sourceAccount.currency).toFixed() };
      }
      return { nextSourceBalance: sourceBalance.add(txInSource).toFixed() };
    }

    if (tx.type === 'EXPENSE') {
      if (destinationAccount !== null) {
        throw new ValidationError('EXPENSE transactions cannot specify destinationAccountId');
      }
      if (sourceAccount.type === 'CREDIT_CARD') {
        const nextDebt = sourceBalance.add(txInSource);
        if (sourceAccount.creditLimit !== null) {
          const limit = Money.of(sourceAccount.creditLimit, sourceAccount.currency);
          if (nextDebt.amount.gt(limit.amount)) {
            throw new ValidationError(
              `Purchase exceeds available credit limit on "${sourceAccount.name}"`,
            );
          }
        }
        return { nextSourceBalance: nextDebt.toFixed() };
      }

      const nextLiquid = sourceBalance.subtract(txInSource);
      if (nextLiquid.amount.lt(0)) {
        throw new ValidationError(
          `Insufficient funds on account "${sourceAccount.name}" for this expense`,
        );
      }
      return { nextSourceBalance: nextLiquid.toFixed() };
    }

    // TRANSFER or CREDIT_CARD_PAYMENT
    if (!destinationAccount) {
      throw new ValidationError(`${tx.type} requires a valid destinationAccountId`);
    }
    if (destinationAccount.id === sourceAccount.id) {
      throw new ValidationError('Source and destination accounts must be different');
    }
    if (sourceAccount.type === 'CREDIT_CARD') {
      throw new ValidationError(`${tx.type} cannot originate from a CREDIT_CARD account`);
    }

    const nextSourceLiquid = sourceBalance.subtract(txInSource);
    if (nextSourceLiquid.amount.lt(0)) {
      throw new ValidationError(
        `Insufficient funds on source account "${sourceAccount.name}"`,
      );
    }

    const txInDest = CurrencyConverterService.toMoney(
      tx.amount,
      tx.currency,
      destinationAccount.currency,
      rate,
    );
    const destBalance = Money.of(destinationAccount.balance, destinationAccount.currency);

    if (tx.type === 'CREDIT_CARD_PAYMENT') {
      if (destinationAccount.type !== 'CREDIT_CARD') {
        throw new ValidationError(
          'CREDIT_CARD_PAYMENT destination account must be of type CREDIT_CARD',
        );
      }
      const nextCardDebt = destBalance.subtract(txInDest);
      if (nextCardDebt.amount.lt(0)) {
        throw new ValidationError(
          `Payment exceeds current credit card debt on "${destinationAccount.name}"`,
        );
      }
      return {
        nextSourceBalance: nextSourceLiquid.toFixed(),
        nextDestinationBalance: nextCardDebt.toFixed(),
      };
    }

    // TRANSFER between non-credit-card accounts
    if (destinationAccount.type === 'CREDIT_CARD') {
      throw new ValidationError(
        'Use CREDIT_CARD_PAYMENT instead of TRANSFER when paying a credit card',
      );
    }

    return {
      nextSourceBalance: nextSourceLiquid.toFixed(),
      nextDestinationBalance: destBalance.add(txInDest).toFixed(),
    };
  }

  public static computeRevert(
    sourceAccount: AccountEntity,
    destinationAccount: AccountEntity | null,
    tx: BalanceMutationInput,
  ): ComputedBalanceResult {
    const rate = CurrencyConverterService.normalizeRate(tx.exchangeRateSnapshot);
    const txInSource = CurrencyConverterService.toMoney(
      tx.amount,
      tx.currency,
      sourceAccount.currency,
      rate,
    );
    const sourceBalance = Money.of(sourceAccount.balance, sourceAccount.currency);

    if (tx.type === 'INCOME') {
      if (sourceAccount.type === 'CREDIT_CARD') {
        return { nextSourceBalance: sourceBalance.add(txInSource).toFixed() };
      }
      const nextBalance = Decimal.max(0, sourceBalance.amount.minus(txInSource.amount));
      return { nextSourceBalance: Money.of(nextBalance, sourceAccount.currency).toFixed() };
    }

    if (tx.type === 'EXPENSE') {
      if (sourceAccount.type === 'CREDIT_CARD') {
        const nextDebt = Decimal.max(0, sourceBalance.amount.minus(txInSource.amount));
        return { nextSourceBalance: Money.of(nextDebt, sourceAccount.currency).toFixed() };
      }
      return { nextSourceBalance: sourceBalance.add(txInSource).toFixed() };
    }

    if (!destinationAccount) {
      throw new ValidationError(`Cannot revert ${tx.type} without destination account`);
    }

    const txInDest = CurrencyConverterService.toMoney(
      tx.amount,
      tx.currency,
      destinationAccount.currency,
      rate,
    );
    const destBalance = Money.of(destinationAccount.balance, destinationAccount.currency);
    const restoredSource = sourceBalance.add(txInSource).toFixed();

    if (tx.type === 'CREDIT_CARD_PAYMENT') {
      return {
        nextSourceBalance: restoredSource,
        nextDestinationBalance: destBalance.add(txInDest).toFixed(),
      };
    }

    const revertedDest = Decimal.max(0, destBalance.amount.minus(txInDest.amount));
    return {
      nextSourceBalance: restoredSource,
      nextDestinationBalance: Money.of(revertedDest, destinationAccount.currency).toFixed(),
    };
  }
}
