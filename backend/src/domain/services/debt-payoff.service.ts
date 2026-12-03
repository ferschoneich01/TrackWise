import { Decimal } from 'decimal.js';
import type {
  AccountEntity,
  CategoryEntity,
  IncomeSourceEntity,
  InstallmentPlanEntity,
  TransactionEntity,
} from '../entities/index.js';
import type { Currency, DebtStrategy } from '../enums/domain.enums.js';
import { ValidationError } from '../errors/domain.error.js';
import { Money } from '../value-objects/money.vo.js';
import {
  computeMonthlyFixedAndBudgetedOutflows,
  formatUtcMonth,
  projectMonthPaychecks,
  resolveUniquePaycheckDatesForMonth,
} from './cashflow-projection.helper.js';
import { CurrencyConverterService } from './currency-converter.service.js';

export interface DebtPlanInput {
  preferredCurrency: Currency;
  usdToNioRate: Decimal.Value;
  creditCards: ReadonlyArray<AccountEntity>;
  incomeSources: ReadonlyArray<IncomeSourceEntity>;
  categories: ReadonlyArray<CategoryEntity>;
  recurringExpenses: ReadonlyArray<TransactionEntity>;
  activeInstallmentPlans: ReadonlyArray<InstallmentPlanEntity>;
  monthlySurplusOverride?: Decimal.Value;
  maxMonths?: number;
  referenceDate?: Date | string;
}

export interface InitialDebtSummary {
  accountId: string;
  accountName: string;
  originalCurrency: Currency;
  balance: string;
  annualInterestRate: string;
  minimumPayment: string;
}

export interface PaycheckPaymentAllocation {
  date: string;
  day: number;
  amount: string;
}

export interface MonthlyDebtAccountPayment {
  accountId: string;
  accountName: string;
  startingBalance: string;
  interestAccrued: string;
  payment: string;
  endingBalance: string;
  isTargetPriority: boolean;
  paycheckAllocations: PaycheckPaymentAllocation[];
}

export interface MonthlyDebtScheduleEntry {
  monthIndex: number;
  month: string;
  totalPayment: string;
  totalInterest: string;
  remainingTotalDebt: string;
  debtPayments: MonthlyDebtAccountPayment[];
}

export interface DebtStrategySchedule {
  strategy: DebtStrategy;
  monthsToDebtFree: number;
  isFullyPaidOff: boolean;
  totalPaid: string;
  totalInterestPaid: string;
  firstDebtClearedMonth: number | null;
  payoffOrder: Array<{
    accountId: string;
    accountName: string;
    paidOffInMonth: number | null;
  }>;
  monthlySchedule: MonthlyDebtScheduleEntry[];
}

export interface DebtPlanComparisonResult {
  currency: Currency;
  exchangeRateUsed: string;
  estimatedMonthlyIncome: string;
  monthlyFixedAndBudgeted: string;
  totalInitialMinimums: string;
  monthlySurplus: string;
  initialDebts: InitialDebtSummary[];
  avalanche: DebtStrategySchedule;
  snowball: DebtStrategySchedule;
  comparison: {
    interestSavedByAvalanche: string;
    monthsSavedByAvalanche: number;
    firstDebtClearedMonthAvalanche: number | null;
    firstDebtClearedMonthSnowball: number | null;
    recommendedMathematicalStrategy: 'AVALANCHE' | 'SNOWBALL' | 'TIE';
  };
}

interface WorkingDebt {
  accountId: string;
  accountName: string;
  originalCurrency: Currency;
  balance: Decimal;
  annualInterestRate: Decimal;
  minimumPaymentPct: Decimal;
  initialMinimum: Decimal;
  paidOffInMonth: number | null;
}

function minimumFloorForCurrency(currency: Currency): Decimal {
  return currency === 'NIO' ? new Decimal('200.00') : new Decimal('10.00');
}

function computeMonthlyMinimum(
  balance: Decimal,
  interestAccrued: Decimal,
  minimumPct: Decimal,
  currency: Currency,
): Decimal {
  if (balance.lte(0)) {
    return new Decimal('0.00');
  }
  const balanceWithInterest = balance.plus(interestAccrued);
  const pctAmount = balance
    .times(minimumPct.dividedBy(100))
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const floor = minimumFloorForCurrency(currency);
  const rawMinimum = Decimal.max(floor, pctAmount);
  return Decimal.min(balanceWithInterest, rawMinimum).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

function splitPaymentAcrossPaychecks(
  paymentAmount: Decimal,
  currency: Currency,
  paycheckDates: ReadonlyArray<{ day: number; date: string }>,
): PaycheckPaymentAllocation[] {
  if (paycheckDates.length === 0) {
    return [];
  }
  if (paymentAmount.lte(0)) {
    return paycheckDates.map((p) => ({
      date: p.date,
      day: p.day,
      amount: '0.00',
    }));
  }

  const slices = Money.of(paymentAmount, currency).allocateInstallments(paycheckDates.length);
  return paycheckDates.map((p, idx) => ({
    date: p.date,
    day: p.day,
    amount: slices[idx]!.toFixed(),
  }));
}

function sortDebtsByStrategy(debts: WorkingDebt[], strategy: DebtStrategy): WorkingDebt[] {
  const active = debts.filter((d) => d.balance.gt(0));
  if (strategy === 'AVALANCHE') {
    return active.sort((a, b) => {
      const rateDiff = b.annualInterestRate.comparedTo(a.annualInterestRate);
      if (rateDiff !== 0) return rateDiff;
      return a.balance.comparedTo(b.balance);
    });
  }

  return active.sort((a, b) => {
    const balDiff = a.balance.comparedTo(b.balance);
    if (balDiff !== 0) return balDiff;
    return b.annualInterestRate.comparedTo(a.annualInterestRate);
  });
}

function simulateStrategy(params: {
  strategy: DebtStrategy;
  initialDebts: WorkingDebt[];
  monthlySurplus: Decimal;
  incomeSources: ReadonlyArray<IncomeSourceEntity>;
  currency: Currency;
  startYear: number;
  startMonth0: number;
  maxMonths: number;
}): DebtStrategySchedule {
  const debts: WorkingDebt[] = params.initialDebts.map((d) => ({ ...d }));
  const totalInitialMinimums = debts.reduce(
    (sum, d) => sum.plus(d.initialMinimum),
    new Decimal('0.00'),
  );
  const baseMonthlyBudget = totalInitialMinimums.plus(params.monthlySurplus);

  let totalPaid = new Decimal('0.00');
  let totalInterestPaid = new Decimal('0.00');
  let firstDebtClearedMonth: number | null = null;
  const monthlySchedule: MonthlyDebtScheduleEntry[] = [];

  for (let monthIdx = 0; monthIdx < params.maxMonths; monthIdx++) {
    const activeDebts = debts.filter((d) => d.balance.gt(0));
    if (activeDebts.length === 0) {
      break;
    }

    const monthNumber = monthIdx + 1;
    const monthStr = formatUtcMonth(params.startYear, params.startMonth0 + monthIdx);
    const paycheckDates = resolveUniquePaycheckDatesForMonth(
      params.incomeSources,
      params.startYear,
      params.startMonth0 + monthIdx,
    );

    const prioritized = sortDebtsByStrategy(debts, params.strategy);
    const targetAccountId = prioritized[0]!.accountId;

    // 1. Accrue monthly interest and compute minimum payments required
    const interestByAccount = new Map<string, Decimal>();
    const minPaymentByAccount = new Map<string, Decimal>();
    let totalMinimumsThisMonth = new Decimal('0.00');
    let monthTotalInterest = new Decimal('0.00');

    for (const debt of activeDebts) {
      const monthlyRate = debt.annualInterestRate.dividedBy(100).dividedBy(12);
      const interest = debt.balance
        .times(monthlyRate)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const minPay = computeMonthlyMinimum(
        debt.balance,
        interest,
        debt.minimumPaymentPct,
        params.currency,
      );

      interestByAccount.set(debt.accountId, interest);
      minPaymentByAccount.set(debt.accountId, minPay);
      totalMinimumsThisMonth = totalMinimumsThisMonth.plus(minPay);
      monthTotalInterest = monthTotalInterest.plus(interest);
    }

    // Rollover pool ensures freed minimums + monthly surplus snowball into priority targets
    let extraPool = Decimal.max(
      0,
      baseMonthlyBudget.minus(totalMinimumsThisMonth),
    ).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const paymentByAccount = new Map<string, Decimal>();
    for (const debt of activeDebts) {
      paymentByAccount.set(debt.accountId, minPaymentByAccount.get(debt.accountId)!);
    }

    for (const debt of prioritized) {
      if (extraPool.lte(0)) break;
      const interest = interestByAccount.get(debt.accountId)!;
      const currentAssigned = paymentByAccount.get(debt.accountId)!;
      const maxPayable = debt.balance.plus(interest);
      const headroom = Decimal.max(0, maxPayable.minus(currentAssigned));
      const extraApplied = Decimal.min(extraPool, headroom);
      paymentByAccount.set(debt.accountId, currentAssigned.plus(extraApplied));
      extraPool = extraPool.minus(extraApplied);
    }

    // 2. Apply payments and compute paycheck splits
    const debtPayments: MonthlyDebtAccountPayment[] = [];
    let monthTotalPayment = new Decimal('0.00');
    let remainingTotalDebt = new Decimal('0.00');

    for (const debt of activeDebts) {
      const startingBalance = debt.balance;
      const interestAccrued = interestByAccount.get(debt.accountId)!;
      const payment = paymentByAccount.get(debt.accountId)!;
      const endingBalance = Decimal.max(
        0,
        startingBalance.plus(interestAccrued).minus(payment),
      ).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

      debt.balance = endingBalance;
      totalPaid = totalPaid.plus(payment);
      totalInterestPaid = totalInterestPaid.plus(interestAccrued);
      monthTotalPayment = monthTotalPayment.plus(payment);
      remainingTotalDebt = remainingTotalDebt.plus(endingBalance);

      if (endingBalance.isZero() && debt.paidOffInMonth === null) {
        debt.paidOffInMonth = monthNumber;
        if (firstDebtClearedMonth === null) {
          firstDebtClearedMonth = monthNumber;
        }
      }

      debtPayments.push({
        accountId: debt.accountId,
        accountName: debt.accountName,
        startingBalance: startingBalance.toFixed(2),
        interestAccrued: interestAccrued.toFixed(2),
        payment: payment.toFixed(2),
        endingBalance: endingBalance.toFixed(2),
        isTargetPriority: debt.accountId === targetAccountId,
        paycheckAllocations: splitPaymentAcrossPaychecks(payment, params.currency, paycheckDates),
      });
    }

    monthlySchedule.push({
      monthIndex: monthNumber,
      month: monthStr,
      totalPayment: monthTotalPayment.toFixed(2),
      totalInterest: monthTotalInterest.toFixed(2),
      remainingTotalDebt: remainingTotalDebt.toFixed(2),
      debtPayments,
    });
  }

  const isFullyPaidOff = debts.every((d) => d.balance.isZero());

  return {
    strategy: params.strategy,
    monthsToDebtFree: monthlySchedule.length,
    isFullyPaidOff,
    totalPaid: totalPaid.toFixed(2),
    totalInterestPaid: totalInterestPaid.toFixed(2),
    firstDebtClearedMonth,
    payoffOrder: debts
      .slice()
      .sort((a, b) => (a.paidOffInMonth ?? 9999) - (b.paidOffInMonth ?? 9999))
      .map((d) => ({
        accountId: d.accountId,
        accountName: d.accountName,
        paidOffInMonth: d.paidOffInMonth,
      })),
    monthlySchedule,
  };
}

export class DebtPayoffCalculatorService {
  public static generateComparison(input: DebtPlanInput): DebtPlanComparisonResult {
    const rateFormatted = CurrencyConverterService.formatRate(input.usdToNioRate);
    const maxMonths = input.maxMonths ?? 60;
    if (!Number.isInteger(maxMonths) || maxMonths < 1 || maxMonths > 120) {
      throw new ValidationError('maxMonths must be an integer between 1 and 120');
    }

    const refDate = input.referenceDate ? new Date(input.referenceDate) : new Date();
    if (Number.isNaN(refDate.getTime())) {
      throw new ValidationError('Invalid referenceDate');
    }
    const startYear = refDate.getUTCFullYear();
    const startMonth0 = refDate.getUTCMonth();

    const { totalIncome: estimatedMonthlyIncomeMoney } = projectMonthPaychecks(
      input.incomeSources,
      startYear,
      startMonth0,
      input.preferredCurrency,
      rateFormatted,
    );

    const outflows = computeMonthlyFixedAndBudgetedOutflows(
      input.categories,
      input.recurringExpenses,
      input.preferredCurrency,
      rateFormatted,
    );

    // Build normalized working debts from active credit cards with positive debt balance
    const activeCards = input.creditCards.filter(
      (acc) => !acc.isArchived && acc.type === 'CREDIT_CARD' && new Decimal(acc.balance).gt(0),
    );

    const initialWorkingDebts: WorkingDebt[] = activeCards.map((card) => {
      const convertedBalance = CurrencyConverterService.toMoney(
        card.balance,
        card.currency,
        input.preferredCurrency,
        rateFormatted,
      );
      const annualRate = new Decimal(card.interestRate ?? '36.00');
      const minPct = new Decimal(card.minimumPaymentPct ?? '5.00');
      const m1Interest = convertedBalance.amount
        .times(annualRate.dividedBy(100).dividedBy(12))
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const initialMinimum = computeMonthlyMinimum(
        convertedBalance.amount,
        m1Interest,
        minPct,
        input.preferredCurrency,
      );

      return {
        accountId: card.id,
        accountName: card.name,
        originalCurrency: card.currency,
        balance: convertedBalance.amount,
        annualInterestRate: annualRate,
        minimumPaymentPct: minPct,
        initialMinimum,
        paidOffInMonth: null,
      };
    });

    const totalInitialMinimums = initialWorkingDebts.reduce(
      (sum, d) => sum.plus(d.initialMinimum),
      new Decimal('0.00'),
    );

    const monthlySurplus =
      input.monthlySurplusOverride !== undefined
        ? new Decimal(input.monthlySurplusOverride).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        : Decimal.max(
            0,
            estimatedMonthlyIncomeMoney.amount
              .minus(outflows.totalOutflows.amount)
              .minus(totalInitialMinimums),
          ).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    if (monthlySurplus.lt(0)) {
      throw new ValidationError('monthlySurplusOverride cannot be negative');
    }

    const avalanche = simulateStrategy({
      strategy: 'AVALANCHE',
      initialDebts: initialWorkingDebts,
      monthlySurplus,
      incomeSources: input.incomeSources,
      currency: input.preferredCurrency,
      startYear,
      startMonth0,
      maxMonths,
    });

    const snowball = simulateStrategy({
      strategy: 'SNOWBALL',
      initialDebts: initialWorkingDebts,
      monthlySurplus,
      incomeSources: input.incomeSources,
      currency: input.preferredCurrency,
      startYear,
      startMonth0,
      maxMonths,
    });

    const interestSaved = new Decimal(snowball.totalInterestPaid)
      .minus(avalanche.totalInterestPaid)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const monthsSaved = snowball.monthsToDebtFree - avalanche.monthsToDebtFree;

    let recommendedMathematicalStrategy: 'AVALANCHE' | 'SNOWBALL' | 'TIE' = 'TIE';
    if (interestSaved.gt(0) || monthsSaved > 0) {
      recommendedMathematicalStrategy = 'AVALANCHE';
    } else if (interestSaved.lt(0) || monthsSaved < 0) {
      recommendedMathematicalStrategy = 'SNOWBALL';
    }

    return {
      currency: input.preferredCurrency,
      exchangeRateUsed: rateFormatted,
      estimatedMonthlyIncome: estimatedMonthlyIncomeMoney.toFixed(),
      monthlyFixedAndBudgeted: outflows.totalOutflows.toFixed(),
      totalInitialMinimums: totalInitialMinimums.toFixed(2),
      monthlySurplus: monthlySurplus.toFixed(2),
      initialDebts: initialWorkingDebts.map((d) => ({
        accountId: d.accountId,
        accountName: d.accountName,
        originalCurrency: d.originalCurrency,
        balance: d.balance.toFixed(2),
        annualInterestRate: d.annualInterestRate.toFixed(2),
        minimumPayment: d.initialMinimum.toFixed(2),
      })),
      avalanche,
      snowball,
      comparison: {
        interestSavedByAvalanche: interestSaved.toFixed(2),
        monthsSavedByAvalanche: monthsSaved,
        firstDebtClearedMonthAvalanche: avalanche.firstDebtClearedMonth,
        firstDebtClearedMonthSnowball: snowball.firstDebtClearedMonth,
        recommendedMathematicalStrategy,
      },
    };
  }
}
