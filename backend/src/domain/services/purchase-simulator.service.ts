import { Decimal } from 'decimal.js';
import type {
  AccountEntity,
  CategoryEntity,
  IncomeSourceEntity,
  InstallmentPlanEntity,
  TransactionEntity,
} from '../entities/index.js';
import type { Currency } from '../enums/domain.enums.js';
import { ValidationError } from '../errors/domain.error.js';
import { Money } from '../value-objects/money.vo.js';
import {
  type ProjectedPaycheckEvent,
  computeMonthlyFixedAndBudgetedOutflows,
  formatUtcMonth,
  projectMonthPaychecks,
} from './cashflow-projection.helper.js';
import { CurrencyConverterService } from './currency-converter.service.js';

export type PurchasePaymentMethod = 'CASH' | 'CREDIT_INSTALLMENTS';
export type SimulationRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface PurchaseSimulationInput {
  amount: Decimal.Value;
  currency: Currency;
  paymentMethod: PurchasePaymentMethod;
  installmentsCount: number;
  monthlyInterestRate: Decimal.Value;
  description?: string;
  preferredCurrency: Currency;
  usdToNioRate: Decimal.Value;
  accounts: ReadonlyArray<AccountEntity>;
  cardAccount?: AccountEntity | null;
  cashAccount?: AccountEntity | null;
  incomeSources: ReadonlyArray<IncomeSourceEntity>;
  categories: ReadonlyArray<CategoryEntity>;
  recurringExpenses: ReadonlyArray<TransactionEntity>;
  activeInstallmentPlans: ReadonlyArray<InstallmentPlanEntity>;
  horizonMonths?: number;
  referenceDate?: Date | string;
}

export interface MonthlySimulationPoint {
  month: string;
  projectedIncome: string;
  fixedExpenses: string;
  budgetReserve: string;
  existingInstallments: string;
  purchaseImpact: string;
  baselineNetCashflow: string;
  withPurchaseNetCashflow: string;
  baselineEndingBalance: string;
  withPurchaseEndingBalance: string;
  paycheckEvents: ProjectedPaycheckEvent[];
}

export interface PurchaseSimulationResult {
  preferredCurrency: Currency;
  exchangeRateUsed: string;
  purchase: {
    description?: string;
    originalAmount: string;
    originalCurrency: Currency;
    normalizedAmount: string;
    paymentMethod: PurchasePaymentMethod;
    installmentsCount: number;
    monthlyInterestRate: string;
    monthlyInstallment: string;
    totalPayable: string;
    totalInterest: string;
    cardImpact: {
      cardAccountId: string;
      cardName: string;
      availableCreditBefore: string;
      availableCreditAfter: string;
      fitsWithinCreditLimit: boolean;
    } | null;
  };
  initialLiquidBalance: string;
  horizonMonths: number;
  monthlyProjections: MonthlySimulationPoint[];
  riskAssessment: {
    level: SimulationRiskLevel;
    committedIncomePercentage: string;
    debtToIncomePercentage: string;
    hasLiquidityDeficit: boolean;
    exceedsCreditLimit: boolean;
    reasons: string[];
  };
  chartData: {
    labels: string[];
    baselineBalanceSeries: number[];
    simulatedBalanceSeries: number[];
    incomeSeries: number[];
    totalOutflowWithPurchaseSeries: number[];
  };
}

function calculateCreditInstallmentsSchedule(
  principalMoney: Money,
  installmentsCount: number,
  monthlyRatePct: Decimal,
): {
  perMonthAmounts: Money[];
  representativeMonthly: Money;
  totalPayable: Money;
  totalInterest: Money;
} {
  if (monthlyRatePct.isZero()) {
    const allocated = principalMoney.allocateInstallments(installmentsCount);
    return {
      perMonthAmounts: allocated,
      representativeMonthly: allocated[0]!,
      totalPayable: principalMoney,
      totalInterest: Money.zero(principalMoney.currency),
    };
  }

  const r = monthlyRatePct.dividedBy(100);
  if (installmentsCount === 1) {
    const single = Money.of(principalMoney.amount.times(r.plus(1)), principalMoney.currency);
    return {
      perMonthAmounts: [single],
      representativeMonthly: single,
      totalPayable: single,
      totalInterest: single.subtract(principalMoney),
    };
  }

  const onePlusR = r.plus(1);
  const factor = onePlusR.pow(installmentsCount);
  const monthlyDecimal = principalMoney.amount
    .times(r.times(factor))
    .dividedBy(factor.minus(1))
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  const monthlyMoney = Money.of(monthlyDecimal, principalMoney.currency);
  const perMonthAmounts = Array.from({ length: installmentsCount }, () => monthlyMoney);
  const totalPayable = monthlyMoney.multiply(installmentsCount);
  const totalInterest = Money.of(
    Decimal.max(0, totalPayable.amount.minus(principalMoney.amount)),
    principalMoney.currency,
  );

  return {
    perMonthAmounts,
    representativeMonthly: monthlyMoney,
    totalPayable,
    totalInterest,
  };
}

export class PurchaseSimulatorService {
  public static simulate(input: PurchaseSimulationInput): PurchaseSimulationResult {
    const horizonMonths = input.horizonMonths ?? 6;
    if (!Number.isInteger(horizonMonths) || horizonMonths < 1 || horizonMonths > 24) {
      throw new ValidationError('horizonMonths must be an integer between 1 and 24');
    }

    const rateFormatted = CurrencyConverterService.formatRate(input.usdToNioRate);
    const originalMoney = Money.of(input.amount, input.currency);
    if (originalMoney.amount.lte(0)) {
      throw new ValidationError('Purchase amount must be greater than zero');
    }

    const monthlyRate = new Decimal(input.monthlyInterestRate);
    if (!monthlyRate.isFinite() || monthlyRate.lt(0)) {
      throw new ValidationError('monthlyInterestRate cannot be negative');
    }

    const installmentsCount =
      input.paymentMethod === 'CASH' ? 1 : input.installmentsCount;
    if (!Number.isInteger(installmentsCount) || installmentsCount < 1) {
      throw new ValidationError('installmentsCount must be at least 1');
    }

    const targetCurrency = input.preferredCurrency;
    const normalizedPrincipal = CurrencyConverterService.toMoney(
      originalMoney.toFixed(),
      originalMoney.currency,
      targetCurrency,
      rateFormatted,
    );

    const refDate = input.referenceDate ? new Date(input.referenceDate) : new Date();
    if (Number.isNaN(refDate.getTime())) {
      throw new ValidationError('Invalid referenceDate');
    }
    const startYear = refDate.getUTCFullYear();
    const startMonth0 = refDate.getUTCMonth();

    // Liquid starting balance (either specific cashAccount or sum of all active liquid accounts)
    const liquidAccounts = input.cashAccount
      ? [input.cashAccount]
      : input.accounts.filter((acc) => !acc.isArchived && acc.type !== 'CREDIT_CARD');

    const initialLiquidMoney = CurrencyConverterService.consolidateBuckets(
      liquidAccounts.map((acc) => ({ amount: acc.balance, currency: acc.currency })),
      targetCurrency,
      rateFormatted,
    );

    // Purchase payment schedule
    let purchaseSchedule: Money[];
    let representativeMonthly: Money;
    let totalPayable: Money;
    let totalInterest: Money;

    if (input.paymentMethod === 'CASH') {
      purchaseSchedule = [normalizedPrincipal];
      representativeMonthly = normalizedPrincipal;
      totalPayable = normalizedPrincipal;
      totalInterest = Money.zero(targetCurrency);
    } else {
      const calc = calculateCreditInstallmentsSchedule(
        normalizedPrincipal,
        installmentsCount,
        monthlyRate,
      );
      purchaseSchedule = calc.perMonthAmounts;
      representativeMonthly = calc.representativeMonthly;
      totalPayable = calc.totalPayable;
      totalInterest = calc.totalInterest;
    }

    // Credit card limit check (when cardAccount is provided)
    let cardImpact: PurchaseSimulationResult['purchase']['cardImpact'] = null;
    if (input.cardAccount) {
      if (input.cardAccount.type !== 'CREDIT_CARD') {
        throw new ValidationError('Selected cardAccount is not a CREDIT_CARD');
      }
      const cardCurrency = input.cardAccount.currency;
      const cardLimit = Money.of(input.cardAccount.creditLimit ?? '0.00', cardCurrency);
      const cardBalance = Money.of(input.cardAccount.balance, cardCurrency);
      const availableBefore = Money.of(
        Decimal.max(0, cardLimit.amount.minus(cardBalance.amount)),
        cardCurrency,
      );
      const purchaseInCardCurrency = CurrencyConverterService.toMoney(
        originalMoney.toFixed(),
        originalMoney.currency,
        cardCurrency,
        rateFormatted,
      );
      const rawAfter = availableBefore.amount.minus(purchaseInCardCurrency.amount);
      const fitsWithinCreditLimit = rawAfter.gte(0);

      cardImpact = {
        cardAccountId: input.cardAccount.id,
        cardName: input.cardAccount.name,
        availableCreditBefore: availableBefore.toFixed(),
        availableCreditAfter: Money.of(Decimal.max(0, rawAfter), cardCurrency).toFixed(),
        fitsWithinCreditLimit,
      };
    }

    const outflowsBreakdown = computeMonthlyFixedAndBudgetedOutflows(
      input.categories,
      input.recurringExpenses,
      targetCurrency,
      rateFormatted,
    );

    const activePlans = input.activeInstallmentPlans.filter(
      (p) => p.status === 'ACTIVE' && p.paidInstallments < p.installmentsCount,
    );

    let runningBaseline = initialLiquidMoney;
    let runningWithPurchase = initialLiquidMoney;
    let hasLiquidityDeficit = initialLiquidMoney.amount.lt(0);

    const monthlyProjections: MonthlySimulationPoint[] = [];
    const labels: string[] = [];
    const baselineBalanceSeries: number[] = [];
    const simulatedBalanceSeries: number[] = [];
    const incomeSeries: number[] = [];
    const totalOutflowWithPurchaseSeries: number[] = [];

    for (let monthIdx = 0; monthIdx < horizonMonths; monthIdx++) {
      const monthStr = formatUtcMonth(startYear, startMonth0 + monthIdx);
      const { totalIncome, events } = projectMonthPaychecks(
        input.incomeSources,
        startYear,
        startMonth0 + monthIdx,
        targetCurrency,
        rateFormatted,
      );

      let existingInstallments = Money.zero(targetCurrency);
      for (const plan of activePlans) {
        const remainingInstallments = plan.installmentsCount - plan.paidInstallments;
        if (monthIdx < remainingInstallments) {
          const convertedInstallment = CurrencyConverterService.toMoney(
            plan.monthlyInstallment,
            plan.currency,
            targetCurrency,
            plan.exchangeRateSnapshot || rateFormatted,
          );
          existingInstallments = existingInstallments.add(convertedInstallment);
        }
      }

      const purchaseImpact =
        monthIdx < purchaseSchedule.length
          ? purchaseSchedule[monthIdx]!
          : Money.zero(targetCurrency);

      const baselineTotalOutflow = outflowsBreakdown.totalOutflows.add(existingInstallments);
      const withPurchaseTotalOutflow = baselineTotalOutflow.add(purchaseImpact);

      const baselineNet = totalIncome.subtract(baselineTotalOutflow);
      const withPurchaseNet = totalIncome.subtract(withPurchaseTotalOutflow);

      runningBaseline = runningBaseline.add(baselineNet);
      runningWithPurchase = runningWithPurchase.add(withPurchaseNet);

      if (runningWithPurchase.amount.lt(0)) {
        hasLiquidityDeficit = true;
      }

      monthlyProjections.push({
        month: monthStr,
        projectedIncome: totalIncome.toFixed(),
        fixedExpenses: outflowsBreakdown.fixedExpenses.toFixed(),
        budgetReserve: outflowsBreakdown.budgetReserve.toFixed(),
        existingInstallments: existingInstallments.toFixed(),
        purchaseImpact: purchaseImpact.toFixed(),
        baselineNetCashflow: baselineNet.toFixed(),
        withPurchaseNetCashflow: withPurchaseNet.toFixed(),
        baselineEndingBalance: runningBaseline.toFixed(),
        withPurchaseEndingBalance: runningWithPurchase.toFixed(),
        paycheckEvents: events,
      });

      labels.push(monthStr);
      baselineBalanceSeries.push(Number(runningBaseline.toFixed()));
      simulatedBalanceSeries.push(Number(runningWithPurchase.toFixed()));
      incomeSeries.push(Number(totalIncome.toFixed()));
      totalOutflowWithPurchaseSeries.push(Number(withPurchaseTotalOutflow.toFixed()));
    }

    const month0 = monthlyProjections[0]!;
    const m0Income = new Decimal(month0.projectedIncome);
    const m0TotalOutflows = new Decimal(month0.fixedExpenses)
      .plus(month0.budgetReserve)
      .plus(month0.existingInstallments)
      .plus(month0.purchaseImpact);
    const m0DebtOutflows = new Decimal(month0.existingInstallments).plus(
      input.paymentMethod === 'CREDIT_INSTALLMENTS' ? month0.purchaseImpact : '0.00',
    );

    const committedIncomePct = m0Income.gt(0)
      ? m0TotalOutflows.dividedBy(m0Income).times(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      : m0TotalOutflows.gt(0)
        ? new Decimal('100.00')
        : new Decimal('0.00');

    const debtToIncomePct = m0Income.gt(0)
      ? m0DebtOutflows.dividedBy(m0Income).times(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      : m0DebtOutflows.gt(0)
        ? new Decimal('100.00')
        : new Decimal('0.00');

    const exceedsCreditLimit = cardImpact !== null && !cardImpact.fitsWithinCreditLimit;
    const reasons: string[] = [];

    if (exceedsCreditLimit) {
      reasons.push('La compra excede el crédito disponible actual de la tarjeta seleccionada.');
    }
    if (hasLiquidityDeficit) {
      reasons.push('El flujo proyectado cae en saldo negativo en al menos uno de los próximos meses.');
    }
    if (m0Income.lte(0)) {
      reasons.push('No se detectaron fuentes de ingreso activas para respaldar el gasto.');
    }
    if (committedIncomePct.gt(75)) {
      reasons.push(
        `El ${committedIncomePct.toFixed(2)}% de tu ingreso mensual quedaría comprometido (umbral alto > 75%).`,
      );
    } else if (committedIncomePct.gt(50)) {
      reasons.push(
        `El ${committedIncomePct.toFixed(2)}% de tu ingreso mensual quedaría comprometido (nivel moderado 50%-75%).`,
      );
    } else {
      reasons.push(
        `El ${committedIncomePct.toFixed(2)}% de tu ingreso mensual quedaría comprometido, manteniendo holgura saludable.`,
      );
    }

    let level: SimulationRiskLevel = 'LOW';
    if (exceedsCreditLimit || hasLiquidityDeficit || m0Income.lte(0) || committedIncomePct.gt(75)) {
      level = 'HIGH';
    } else if (committedIncomePct.gt(50)) {
      level = 'MEDIUM';
    }

    return {
      preferredCurrency: targetCurrency,
      exchangeRateUsed: rateFormatted,
      purchase: {
        ...(input.description ? { description: input.description } : {}),
        originalAmount: originalMoney.toFixed(),
        originalCurrency: originalMoney.currency,
        normalizedAmount: normalizedPrincipal.toFixed(),
        paymentMethod: input.paymentMethod,
        installmentsCount,
        monthlyInterestRate: monthlyRate.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
        monthlyInstallment: representativeMonthly.toFixed(),
        totalPayable: totalPayable.toFixed(),
        totalInterest: totalInterest.toFixed(),
        cardImpact,
      },
      initialLiquidBalance: initialLiquidMoney.toFixed(),
      horizonMonths,
      monthlyProjections,
      riskAssessment: {
        level,
        committedIncomePercentage: committedIncomePct.toFixed(2),
        debtToIncomePercentage: debtToIncomePct.toFixed(2),
        hasLiquidityDeficit,
        exceedsCreditLimit,
        reasons,
      },
      chartData: {
        labels,
        baselineBalanceSeries,
        simulatedBalanceSeries,
        incomeSeries,
        totalOutflowWithPurchaseSeries,
      },
    };
  }
}
