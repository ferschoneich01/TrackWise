import { Decimal } from 'decimal.js';
import type {
  CategoryEntity,
  IncomeSourceEntity,
  TransactionEntity,
} from '../entities/index.js';
import type { Currency } from '../enums/domain.enums.js';
import { Money } from '../value-objects/money.vo.js';
import { CurrencyConverterService } from './currency-converter.service.js';

export interface ProjectedPaycheckEvent {
  day: number;
  date: string;
  sourceName: string;
  amount: string;
}

export interface MonthlyOutflowsBreakdown {
  fixedExpenses: Money;
  budgetReserve: Money;
  totalOutflows: Money;
}

export function daysInUtcMonth(year: number, monthIndex0: number): number {
  return new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
}

export function formatUtcMonth(year: number, monthIndex0: number): string {
  return new Date(Date.UTC(year, monthIndex0, 1)).toISOString().slice(0, 7);
}

export function resolveIncomeDaysForMonth(
  income: IncomeSourceEntity,
  year: number,
  monthIndex0: number,
): number[] {
  const maxDay = daysInUtcMonth(year, monthIndex0);
  let rawDays: number[];

  switch (income.frequency) {
    case 'WEEKLY':
      rawDays = [7, 14, 21, 28];
      break;
    case 'BIWEEKLY':
      rawDays = income.paymentDays.length > 0 ? income.paymentDays : [15, 30];
      break;
    case 'MONTHLY':
      rawDays = income.paymentDays.length > 0 ? [income.paymentDays[0]!] : [1];
      break;
    case 'CUSTOM':
      rawDays = income.paymentDays.length > 0 ? income.paymentDays : [15];
      break;
  }

  return rawDays
    .map((day) => Math.min(Math.max(1, day), maxDay))
    .sort((a, b) => a - b);
}

export function projectMonthPaychecks(
  incomeSources: ReadonlyArray<IncomeSourceEntity>,
  year: number,
  monthIndex0: number,
  targetCurrency: Currency,
  usdToNioRate: Decimal.Value,
): { totalIncome: Money; events: ProjectedPaycheckEvent[] } {
  const normalizedDate = new Date(Date.UTC(year, monthIndex0, 1));
  const y = normalizedDate.getUTCFullYear();
  const m = normalizedDate.getUTCMonth();

  let totalIncome = Money.zero(targetCurrency);
  const events: ProjectedPaycheckEvent[] = [];

  for (const income of incomeSources) {
    if (!income.isActive) {
      continue;
    }

    const amountInTarget = CurrencyConverterService.toMoney(
      income.amount,
      income.currency,
      targetCurrency,
      usdToNioRate,
    );
    const days = resolveIncomeDaysForMonth(income, y, m);

    for (const day of days) {
      totalIncome = totalIncome.add(amountInTarget);
      const dateStr = new Date(Date.UTC(y, m, day)).toISOString().slice(0, 10);
      events.push({
        day,
        date: dateStr,
        sourceName: income.name,
        amount: amountInTarget.toFixed(),
      });
    }
  }

  events.sort((a, b) => a.day - b.day);
  return { totalIncome, events };
}

export function resolveUniquePaycheckDatesForMonth(
  incomeSources: ReadonlyArray<IncomeSourceEntity>,
  year: number,
  monthIndex0: number,
): Array<{ day: number; date: string }> {
  const normalizedDate = new Date(Date.UTC(year, monthIndex0, 1));
  const y = normalizedDate.getUTCFullYear();
  const m = normalizedDate.getUTCMonth();
  const maxDay = daysInUtcMonth(y, m);

  const uniqueDays = new Set<number>();
  for (const income of incomeSources) {
    if (!income.isActive) continue;
    for (const day of resolveIncomeDaysForMonth(income, y, m)) {
      uniqueDays.add(day);
    }
  }

  if (uniqueDays.size === 0) {
    uniqueDays.add(Math.min(15, maxDay));
    uniqueDays.add(Math.min(30, maxDay));
  }

  return Array.from(uniqueDays)
    .sort((a, b) => a - b)
    .map((day) => ({
      day,
      date: new Date(Date.UTC(y, m, day)).toISOString().slice(0, 10),
    }));
}

/**
 * Computes monthly fixed recurring expenses and remaining category budget reserves,
 * avoiding double-counting when a recurring expense belongs to a budgeted category.
 */
export function computeMonthlyFixedAndBudgetedOutflows(
  categories: ReadonlyArray<CategoryEntity>,
  recurringExpenses: ReadonlyArray<TransactionEntity>,
  targetCurrency: Currency,
  usdToNioRate: Decimal.Value,
): MonthlyOutflowsBreakdown {
  let fixedExpenses = Money.zero(targetCurrency);
  const recurringByCategory = new Map<string, Money>();

  for (const tx of recurringExpenses) {
    if (tx.type !== 'EXPENSE' || !tx.isRecurring) {
      continue;
    }

    const converted = CurrencyConverterService.toMoney(
      tx.amount,
      tx.currency,
      targetCurrency,
      usdToNioRate,
    );
    fixedExpenses = fixedExpenses.add(converted);

    if (tx.categoryId) {
      const current = recurringByCategory.get(tx.categoryId) ?? Money.zero(targetCurrency);
      recurringByCategory.set(tx.categoryId, current.add(converted));
    }
  }

  let budgetReserve = Money.zero(targetCurrency);
  for (const category of categories) {
    if (category.monthlyBudget === null || new Decimal(category.monthlyBudget).lte(0)) {
      continue;
    }

    const budgetCurrency = category.budgetCurrency ?? targetCurrency;
    const convertedBudget = CurrencyConverterService.toMoney(
      category.monthlyBudget,
      budgetCurrency,
      targetCurrency,
      usdToNioRate,
    );
    const recurringInCategory = recurringByCategory.get(category.id) ?? Money.zero(targetCurrency);
    const remainingReserve = Decimal.max(
      0,
      convertedBudget.amount.minus(recurringInCategory.amount),
    );
    budgetReserve = budgetReserve.add(Money.of(remainingReserve, targetCurrency));
  }

  return {
    fixedExpenses,
    budgetReserve,
    totalOutflows: fixedExpenses.add(budgetReserve),
  };
}
