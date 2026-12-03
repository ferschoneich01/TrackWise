import { Decimal } from 'decimal.js';
import type { CategoryEntity, TransactionEntity } from '../entities/index.js';
import type { Currency } from '../enums/domain.enums.js';
import { Money } from '../value-objects/money.vo.js';
import { CurrencyConverterService } from './currency-converter.service.js';

export type BudgetAlertLevel = 'SAFE' | 'WARNING' | 'EXCEEDED';

export interface CategoryBudgetProgress {
  categoryId: string;
  name: string;
  icon: string;
  color: string;
  budgetCurrency: Currency;
  monthlyBudget: string;
  spentAmount: string;
  remainingAmount: string;
  consumedPercentage: string;
  isOverBudget: boolean;
  alertLevel: BudgetAlertLevel;
}

export interface MonthlyBudgetReport {
  month: string;
  preferredCurrency: Currency;
  exchangeRateUsed: string;
  summary: {
    totalBudgeted: string;
    totalSpent: string;
    totalRemaining: string;
    overallConsumedPercentage: string;
  };
  categories: CategoryBudgetProgress[];
}

export class BudgetCalculatorService {
  public static calculateMonthlyReport(params: {
    month: string;
    categories: ReadonlyArray<CategoryEntity>;
    transactions: ReadonlyArray<TransactionEntity>;
    preferredCurrency: Currency;
    usdToNioRate: Decimal.Value;
  }): MonthlyBudgetReport {
    const rateFormatted = CurrencyConverterService.formatRate(params.usdToNioRate);
    const budgetedCategories = params.categories.filter(
      (cat) => cat.monthlyBudget !== null && new Decimal(cat.monthlyBudget).gt(0),
    );

    const progressList: CategoryBudgetProgress[] = [];
    const totalBudgetBuckets: Array<{ amount: string; currency: Currency }> = [];
    const totalSpentBuckets: Array<{ amount: string; currency: Currency }> = [];

    for (const category of budgetedCategories) {
      const budgetCurrency = category.budgetCurrency ?? params.preferredCurrency;
      const budgetMoney = Money.of(category.monthlyBudget ?? '0.00', budgetCurrency);

      const categoryExpenses = params.transactions.filter(
        (tx) => tx.type === 'EXPENSE' && tx.categoryId === category.id,
      );

      const spentMoney = CurrencyConverterService.sumConvertedItems(
        categoryExpenses.map((tx) => ({
          amount: tx.amount,
          currency: tx.currency,
          exchangeRateSnapshot: tx.exchangeRateSnapshot || rateFormatted,
        })),
        budgetCurrency,
        rateFormatted,
      );

      const remainingMoney = budgetMoney.subtract(spentMoney);
      const consumedPct = budgetMoney.amount.gt(0)
        ? spentMoney.amount
            .dividedBy(budgetMoney.amount)
            .times(100)
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        : new Decimal(0);

      const isOverBudget = spentMoney.amount.gt(budgetMoney.amount);
      let alertLevel: BudgetAlertLevel = 'SAFE';
      if (isOverBudget) {
        alertLevel = 'EXCEEDED';
      } else if (consumedPct.gte(80)) {
        alertLevel = 'WARNING';
      }

      totalBudgetBuckets.push({ amount: budgetMoney.toFixed(), currency: budgetCurrency });
      totalSpentBuckets.push({ amount: spentMoney.toFixed(), currency: budgetCurrency });

      progressList.push({
        categoryId: category.id,
        name: category.name,
        icon: category.icon,
        color: category.color,
        budgetCurrency,
        monthlyBudget: budgetMoney.toFixed(),
        spentAmount: spentMoney.toFixed(),
        remainingAmount: remainingMoney.toFixed(),
        consumedPercentage: consumedPct.toFixed(2),
        isOverBudget,
        alertLevel,
      });
    }

    const totalBudgeted = CurrencyConverterService.consolidateBuckets(
      totalBudgetBuckets,
      params.preferredCurrency,
      rateFormatted,
    );
    const totalSpent = CurrencyConverterService.consolidateBuckets(
      totalSpentBuckets,
      params.preferredCurrency,
      rateFormatted,
    );
    const totalRemaining = totalBudgeted.subtract(totalSpent);
    const overallPct = totalBudgeted.amount.gt(0)
      ? totalSpent.amount
          .dividedBy(totalBudgeted.amount)
          .times(100)
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
          .toFixed(2)
      : '0.00';

    return {
      month: params.month,
      preferredCurrency: params.preferredCurrency,
      exchangeRateUsed: rateFormatted,
      summary: {
        totalBudgeted: totalBudgeted.toFixed(),
        totalSpent: totalSpent.toFixed(),
        totalRemaining: totalRemaining.toFixed(),
        overallConsumedPercentage: overallPct,
      },
      categories: progressList,
    };
  }
}
