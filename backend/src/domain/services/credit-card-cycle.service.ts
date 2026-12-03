import { Decimal } from 'decimal.js';
import type {
  AccountEntity,
  InstallmentPlanEntity,
  TransactionEntity,
} from '../entities/index.js';
import type { Currency } from '../enums/domain.enums.js';
import { ValidationError } from '../errors/domain.error.js';
import { Money } from '../value-objects/money.vo.js';
import { CurrencyConverterService } from './currency-converter.service.js';

const MS_PER_DAY = 86_400_000;

export interface CreditCardCycleDates {
  referenceDate: Date;
  cycleStartDate: Date;
  cycleCutOffDate: Date;
  cycleEndTimestamp: Date;
  paymentDueDate: Date;
  daysUntilDue: number;
}

export interface ActiveInstallmentSummaryItem {
  id: string;
  description: string;
  currency: Currency;
  installmentsCount: number;
  paidInstallments: number;
  remainingInstallments: number;
  monthlyInstallmentInCardCurrency: string;
  remainingPrincipalInCardCurrency: string;
  interestRate: string;
}

export interface CreditCardSummaryInput {
  account: AccountEntity;
  transactionsInCycle: ReadonlyArray<TransactionEntity>;
  activeInstallmentPlans: ReadonlyArray<InstallmentPlanEntity>;
  fallbackUsdToNioRate: Decimal.Value;
  referenceDate?: Date | string;
}

export interface CreditCardSummaryResult {
  accountId: string;
  accountName: string;
  institution: string | null;
  currency: Currency;
  cutOffDay: number;
  paymentDueDay: number;
  cycleStartDate: string;
  cycleCutOffDate: string;
  paymentDueDate: string;
  daysUntilDue: number;
  creditLimit: string;
  currentBalance: string;
  availableCredit: string;
  utilizationPercentage: string;
  currentCyclePurchases: string;
  currentCyclePayments: string;
  monthlyInstallmentsDue: string;
  futureInstallmentsPrincipal: string;
  noInterestPayment: string;
  minimumPayment: string;
  activeInstallmentPlans: ActiveInstallmentSummaryItem[];
}

function daysInUtcMonth(year: number, monthIndex0: number): number {
  return new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
}

function clampUtcDate(year: number, monthIndex0: number, targetDay: number): Date {
  const normalizedDate = new Date(Date.UTC(year, monthIndex0, 1));
  const y = normalizedDate.getUTCFullYear();
  const m = normalizedDate.getUTCMonth();
  const maxDay = daysInUtcMonth(y, m);
  return new Date(Date.UTC(y, m, Math.min(targetDay, maxDay)));
}

function addUtcDays(date: Date, days: number): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days),
  );
}

function endOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999),
  );
}

function normalizeToUtcMidnight(input?: Date | string): Date {
  const source = input ? new Date(input) : new Date();
  if (Number.isNaN(source.getTime())) {
    throw new ValidationError('Invalid reference date for credit card cycle calculation');
  }
  return new Date(Date.UTC(source.getUTCFullYear(), source.getUTCMonth(), source.getUTCDate()));
}

function validateDayOfMonth(day: number, fieldName: string): void {
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    throw new ValidationError(`${fieldName} must be an integer between 1 and 31`);
  }
}

function computeDueDateForCutOff(
  cutOffDate: Date,
  cutOffDay: number,
  paymentDueDay: number,
): Date {
  const y = cutOffDate.getUTCFullYear();
  const m = cutOffDate.getUTCMonth();

  if (paymentDueDay > cutOffDay) {
    return clampUtcDate(y, m, paymentDueDay);
  }
  return clampUtcDate(y, m + 1, paymentDueDay);
}

function formatUtcDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Pure domain calculator for Nicaraguan credit card cycles, Tasa 0 / interest-bearing
 * installments, no-interest payment, and minimum payment.
 */
export class CreditCardCycleCalculator {
  public static computeCycleDates(
    cutOffDay: number,
    paymentDueDay: number,
    referenceDateInput?: Date | string,
  ): CreditCardCycleDates {
    validateDayOfMonth(cutOffDay, 'cutOffDay');
    validateDayOfMonth(paymentDueDay, 'paymentDueDay');

    const referenceDate = normalizeToUtcMidnight(referenceDateInput);
    const refYear = referenceDate.getUTCFullYear();
    const refMonth = referenceDate.getUTCMonth();

    const thisMonthCutOff = clampUtcDate(refYear, refMonth, cutOffDay);

    let prevCutOff: Date;
    let cycleCutOffDate: Date;

    if (referenceDate.getTime() <= thisMonthCutOff.getTime()) {
      prevCutOff = clampUtcDate(refYear, refMonth - 1, cutOffDay);
      cycleCutOffDate = thisMonthCutOff;
    } else {
      prevCutOff = thisMonthCutOff;
      cycleCutOffDate = clampUtcDate(refYear, refMonth + 1, cutOffDay);
    }

    const cycleStartDate = addUtcDays(prevCutOff, 1);
    const cycleEndTimestamp = endOfUtcDay(cycleCutOffDate);

    const prevStatementDueDate = computeDueDateForCutOff(prevCutOff, cutOffDay, paymentDueDay);
    const currentCyclePaymentDueDate = computeDueDateForCutOff(
      cycleCutOffDate,
      cutOffDay,
      paymentDueDay,
    );

    const paymentDueDate =
      referenceDate.getTime() <= prevStatementDueDate.getTime()
        ? prevStatementDueDate
        : currentCyclePaymentDueDate;

    const daysUntilDue = Math.max(
      0,
      Math.round((paymentDueDate.getTime() - referenceDate.getTime()) / MS_PER_DAY),
    );

    return {
      referenceDate,
      cycleStartDate,
      cycleCutOffDate,
      cycleEndTimestamp,
      paymentDueDate,
      daysUntilDue,
    };
  }

  public static calculateInstallmentMonthlyAmount(
    totalAmount: Decimal.Value,
    currency: Currency,
    installmentsCount: number,
    annualInterestRatePct: Decimal.Value,
  ): Money {
    if (!Number.isInteger(installmentsCount) || installmentsCount <= 0) {
      throw new ValidationError('installmentsCount must be a positive integer');
    }

    const principal = Money.of(totalAmount, currency);
    if (principal.amount.lte(0)) {
      throw new ValidationError('Installment plan totalAmount must be greater than zero');
    }

    const annualRate = new Decimal(annualInterestRatePct);
    if (!annualRate.isFinite() || annualRate.lt(0)) {
      throw new ValidationError('interestRate cannot be negative');
    }

    if (annualRate.isZero()) {
      const exactDivide = principal.amount
        .dividedBy(installmentsCount)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      return Money.of(exactDivide, currency);
    }

    const monthlyRate = annualRate.dividedBy(100).dividedBy(12);
    const onePlusR = monthlyRate.plus(1);
    const factor = onePlusR.pow(installmentsCount);
    const monthly = principal.amount.times(monthlyRate.times(factor)).dividedBy(factor.minus(1));

    return Money.of(monthly, currency);
  }

  public static calculateSummary(input: CreditCardSummaryInput): CreditCardSummaryResult {
    const { account, transactionsInCycle, activeInstallmentPlans, fallbackUsdToNioRate } = input;

    if (account.type !== 'CREDIT_CARD') {
      throw new ValidationError(`Account "${account.name}" is not a CREDIT_CARD`);
    }
    if (account.cutOffDay === null || account.paymentDueDay === null) {
      throw new ValidationError(
        `Credit card "${account.name}" is missing cutOffDay or paymentDueDay configuration`,
      );
    }

    const cardCurrency = account.currency;
    const cycle = CreditCardCycleCalculator.computeCycleDates(
      account.cutOffDay,
      account.paymentDueDay,
      input.referenceDate,
    );

    const creditLimit = Money.of(account.creditLimit ?? '0.00', cardCurrency);
    const currentBalance = Money.of(account.balance, cardCurrency);
    const rawAvailable = creditLimit.subtract(currentBalance);
    const availableCredit = rawAvailable.amount.lt(0)
      ? Money.zero(cardCurrency)
      : rawAvailable;

    const utilizationPercentage = creditLimit.amount.gt(0)
      ? currentBalance.amount
          .dividedBy(creditLimit.amount)
          .times(100)
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
          .toFixed(2)
      : '0.00';

    const startMs = cycle.cycleStartDate.getTime();
    const endMs = cycle.cycleEndTimestamp.getTime();

    let currentCyclePurchases = Money.zero(cardCurrency);
    let currentCyclePayments = Money.zero(cardCurrency);

    for (const tx of transactionsInCycle) {
      const txMs = new Date(tx.transactionDate).getTime();
      if (txMs < startMs || txMs > endMs) {
        continue;
      }

      const rate = tx.exchangeRateSnapshot || fallbackUsdToNioRate;
      const converted = CurrencyConverterService.toMoney(tx.amount, tx.currency, cardCurrency, rate);

      if (tx.type === 'EXPENSE' && tx.accountId === account.id && tx.installmentPlanId === null) {
        currentCyclePurchases = currentCyclePurchases.add(converted);
      } else if (
        (tx.type === 'CREDIT_CARD_PAYMENT' && tx.destinationAccountId === account.id) ||
        (tx.type === 'INCOME' && tx.accountId === account.id)
      ) {
        currentCyclePayments = currentCyclePayments.add(converted);
      }
    }

    let monthlyInstallmentsDue = Money.zero(cardCurrency);
    let futureInstallmentsPrincipal = Money.zero(cardCurrency);
    const activePlanItems: ActiveInstallmentSummaryItem[] = [];

    for (const plan of activeInstallmentPlans) {
      if (plan.status !== 'ACTIVE' || plan.paidInstallments >= plan.installmentsCount) {
        continue;
      }

      const rate = plan.exchangeRateSnapshot || fallbackUsdToNioRate;
      const remainingInstallments = plan.installmentsCount - plan.paidInstallments;
      const monthlyDue = CurrencyConverterService.toMoney(
        plan.monthlyInstallment,
        plan.currency,
        cardCurrency,
        rate,
      );

      const totalPlanInCardCurrency = CurrencyConverterService.toMoney(
        plan.totalAmount,
        plan.currency,
        cardCurrency,
        rate,
      );
      const alreadyPaidApprox = monthlyDue.multiply(plan.paidInstallments);
      const isZeroInterest = new Decimal(plan.interestRate).isZero();

      const totalRemaining = isZeroInterest
        ? Money.of(
            Decimal.max(0, totalPlanInCardCurrency.amount.minus(alreadyPaidApprox.amount)),
            cardCurrency,
          )
        : monthlyDue.multiply(remainingInstallments);

      // Final installment collects any rounding cent difference when Tasa 0
      const effectiveMonthlyDue =
        remainingInstallments === 1 && isZeroInterest
          ? totalRemaining
          : Money.of(Decimal.min(monthlyDue.amount, totalRemaining.amount), cardCurrency);

      const futurePrincipal = Money.of(
        Decimal.max(0, totalRemaining.amount.minus(effectiveMonthlyDue.amount)),
        cardCurrency,
      );

      monthlyInstallmentsDue = monthlyInstallmentsDue.add(effectiveMonthlyDue);
      futureInstallmentsPrincipal = futureInstallmentsPrincipal.add(futurePrincipal);

      activePlanItems.push({
        id: plan.id,
        description: plan.description,
        currency: plan.currency,
        installmentsCount: plan.installmentsCount,
        paidInstallments: plan.paidInstallments,
        remainingInstallments,
        monthlyInstallmentInCardCurrency: effectiveMonthlyDue.toFixed(),
        remainingPrincipalInCardCurrency: totalRemaining.toFixed(),
        interestRate: new Decimal(plan.interestRate).toFixed(2),
      });
    }

    // Pago de contado (no generar intereses) = deuda actual exigible en el ciclo
    // (descontando el capital futuro de cuotas que aún no vencen).
    const noInterestAmount = Decimal.max(
      0,
      currentBalance.amount.minus(futureInstallmentsPrincipal.amount),
    );
    const noInterestPayment = Money.of(noInterestAmount, cardCurrency);

    const minPct = new Decimal(account.minimumPaymentPct ?? '5.00').dividedBy(100);
    const revolvingPortion = Decimal.max(
      0,
      noInterestPayment.amount.minus(monthlyInstallmentsDue.amount),
    );
    const rawMinimum = monthlyInstallmentsDue.amount.plus(revolvingPortion.times(minPct));
    const minimumPayment = Money.of(
      Decimal.min(noInterestPayment.amount, rawMinimum),
      cardCurrency,
    );

    return {
      accountId: account.id,
      accountName: account.name,
      institution: account.institution,
      currency: cardCurrency,
      cutOffDay: account.cutOffDay,
      paymentDueDay: account.paymentDueDay,
      cycleStartDate: formatUtcDateOnly(cycle.cycleStartDate),
      cycleCutOffDate: formatUtcDateOnly(cycle.cycleCutOffDate),
      paymentDueDate: formatUtcDateOnly(cycle.paymentDueDate),
      daysUntilDue: cycle.daysUntilDue,
      creditLimit: creditLimit.toFixed(),
      currentBalance: currentBalance.toFixed(),
      availableCredit: availableCredit.toFixed(),
      utilizationPercentage,
      currentCyclePurchases: currentCyclePurchases.toFixed(),
      currentCyclePayments: currentCyclePayments.toFixed(),
      monthlyInstallmentsDue: monthlyInstallmentsDue.toFixed(),
      futureInstallmentsPrincipal: futureInstallmentsPrincipal.toFixed(),
      noInterestPayment: noInterestPayment.toFixed(),
      minimumPayment: minimumPayment.toFixed(),
      activeInstallmentPlans: activePlanItems,
    };
  }
}
