import { Decimal } from 'decimal.js';
import type { AccountEntity as DomainAccountEntity } from '../../../domain/entities/index.js';
import { NotFoundError } from '../../../domain/errors/domain.error.js';
import type { IAccountRepository } from '../../../domain/repositories/account.repository.js';
import type { ICategoryRepository } from '../../../domain/repositories/category.repository.js';
import type { IIncomeSourceRepository } from '../../../domain/repositories/income-source.repository.js';
import type { IInstallmentPlanRepository } from '../../../domain/repositories/installment-plan.repository.js';
import type { ITransactionRepository } from '../../../domain/repositories/transaction.repository.js';
import type { IUserRepository, UserRecord } from '../../../domain/repositories/user.repository.js';
import { resolveUniquePaycheckDatesForMonth } from '../../../domain/services/cashflow-projection.helper.js';
import {
  DebtPayoffCalculatorService,
  type DebtPlanComparisonResult,
} from '../../../domain/services/debt-payoff.service.js';
import { PiiSanitizer } from '../../../domain/services/pii-sanitizer.service.js';
import type { PurchaseSimulationResult } from '../../../domain/services/purchase-simulator.service.js';
import type {
  AIDebtStrategyAdviceOutput,
  AIPurchaseAdviceOutput,
  AIProvider,
} from '../../ports/ai-advisor.port.js';
import type {
  PurchaseSimulationUseCases,
  SimulatePurchaseCommand,
} from '../simulations/purchase-simulation.use-cases.js';

export interface PurchaseAdviceResponse {
  provider: string;
  simulation: PurchaseSimulationResult;
  advice: AIPurchaseAdviceOutput;
}

export interface DebtPlanCommand {
  monthlySurplusOverride?: string;
  maxMonths?: number;
  referenceDate?: Date;
}

export interface RehydratedDebtPriorityStep {
  debtAlias: string;
  accountId: string | null;
  accountName: string | null;
  rationale: string;
}

export interface DebtPlanAdviceResult {
  recommendedStrategy: AIDebtStrategyAdviceOutput['recommendedStrategy'];
  headline: string;
  empatheticGuidance: string;
  paycheckActionPlan: string[];
  prioritySteps: RehydratedDebtPriorityStep[];
}

export interface DebtPlanResponse extends DebtPlanComparisonResult {
  provider: string;
  aiAdvice: DebtPlanAdviceResult;
}

function collectSensitiveTerms(
  user: Pick<UserRecord, 'fullName' | 'email'>,
  accounts: ReadonlyArray<DomainAccountEntity>,
): string[] {
  const emailLocalPart = user.email.split('@')[0] ?? '';
  const terms = [user.fullName, user.email, emailLocalPart];
  for (const acc of accounts) {
    terms.push(acc.name);
    if (acc.institution) {
      terms.push(acc.institution);
    }
  }
  return terms;
}

function computeDaysUntilNextPaycheck(
  monthlyProjections: PurchaseSimulationResult['monthlyProjections'],
  referenceDate: Date,
): number | null {
  const refUtcMidnight = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
  );

  for (const month of monthlyProjections) {
    for (const event of month.paycheckEvents) {
      const eventMs = new Date(`${event.date}T00:00:00.000Z`).getTime();
      if (eventMs >= refUtcMidnight) {
        return Math.round((eventMs - refUtcMidnight) / 86_400_000);
      }
    }
  }

  return null;
}

function replaceAliasesInText(
  text: string,
  aliasToOriginal: Map<string, { accountId: string; accountName: string }>,
): string {
  let output = text;
  for (const [alias, original] of aliasToOriginal.entries()) {
    output = output.replace(new RegExp(`\\b${alias}\\b`, 'g'), original.accountName);
  }
  return output;
}

export class AiAdvisorUseCases {
  constructor(
    private readonly aiProvider: AIProvider,
    private readonly purchaseSimulationUseCases: PurchaseSimulationUseCases,
    private readonly userRepository: IUserRepository,
    private readonly accountRepository: IAccountRepository,
    private readonly incomeSourceRepository: IIncomeSourceRepository,
    private readonly categoryRepository: ICategoryRepository,
    private readonly transactionRepository: ITransactionRepository,
    private readonly installmentPlanRepository: IInstallmentPlanRepository,
  ) {}

  public async getPurchaseFinancialAdvice(
    userId: string,
    command: SimulatePurchaseCommand,
  ): Promise<PurchaseAdviceResponse> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const [accounts, simulation] = await Promise.all([
      this.accountRepository.findAllByUser(userId, { includeArchived: false }),
      this.purchaseSimulationUseCases.simulatePurchase(userId, command),
    ]);

    const sensitiveTerms = collectSensitiveTerms(user, accounts);
    const sanitizedDescription = command.description
      ? PiiSanitizer.scrubText(command.description, sensitiveTerms)
      : undefined;

    const refDate = command.referenceDate ?? new Date();
    const daysUntilNextPaycheck = computeDaysUntilNextPaycheck(
      simulation.monthlyProjections,
      refDate,
    );

    const month0 = simulation.monthlyProjections[0]!;
    const lowestProjected = simulation.monthlyProjections.reduce(
      (min, m) => Decimal.min(min, m.withPurchaseEndingBalance),
      new Decimal(month0.withPurchaseEndingBalance),
    );

    const advice = await this.aiProvider.generatePurchaseAdvice({
      currency: simulation.preferredCurrency,
      purchaseAmount: simulation.purchase.normalizedAmount,
      paymentMethod: simulation.purchase.paymentMethod,
      installmentsCount: simulation.purchase.installmentsCount,
      monthlyInterestRate: simulation.purchase.monthlyInterestRate,
      monthlyInstallment: simulation.purchase.monthlyInstallment,
      totalPayable: simulation.purchase.totalPayable,
      totalInterest: simulation.purchase.totalInterest,
      initialLiquidBalance: simulation.initialLiquidBalance,
      committedIncomePercentage: simulation.riskAssessment.committedIncomePercentage,
      debtToIncomePercentage: simulation.riskAssessment.debtToIncomePercentage,
      riskLevel: simulation.riskAssessment.level,
      hasLiquidityDeficit: simulation.riskAssessment.hasLiquidityDeficit,
      exceedsCreditLimit: simulation.riskAssessment.exceedsCreditLimit,
      daysUntilNextPaycheck,
      month0NetCashflow: month0.withPurchaseNetCashflow,
      month0EndingBalance: month0.withPurchaseEndingBalance,
      lowestProjectedBalance6Months: lowestProjected.toFixed(2),
      ...(sanitizedDescription ? { sanitizedDescription } : {}),
    });

    return {
      provider: this.aiProvider.providerName,
      simulation,
      advice,
    };
  }

  public async generateDebtPlan(
    userId: string,
    command: DebtPlanCommand,
  ): Promise<DebtPlanResponse> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const [creditCards, incomeSources, categories, recurringExpenses, activeInstallmentPlans] =
      await Promise.all([
        this.accountRepository.findAllByUser(userId, {
          type: 'CREDIT_CARD',
          includeArchived: false,
        }),
        this.incomeSourceRepository.findAllByUser(userId, true),
        this.categoryRepository.findAllForUser(userId),
        this.transactionRepository.findRecurringExpensesByUser(userId),
        this.installmentPlanRepository.findAllByUser(userId, 'ACTIVE'),
      ]);

    const refDate = command.referenceDate ?? new Date();

    const comparisonResult = DebtPayoffCalculatorService.generateComparison({
      preferredCurrency: user.preferredCurrency,
      usdToNioRate: user.baseExchangeRate,
      creditCards,
      incomeSources,
      categories,
      recurringExpenses,
      activeInstallmentPlans,
      ...(command.monthlySurplusOverride !== undefined
        ? { monthlySurplusOverride: command.monthlySurplusOverride }
        : {}),
      ...(command.maxMonths !== undefined ? { maxMonths: command.maxMonths } : {}),
      referenceDate: refDate,
    });

    const { anonymizedDebts, aliasToOriginal } = PiiSanitizer.anonymizeDebts(
      comparisonResult.initialDebts,
    );

    const accountIdToAlias = new Map<string, string>();
    for (const [alias, original] of aliasToOriginal.entries()) {
      accountIdToAlias.set(original.accountId, alias);
    }

    const paycheckDates = resolveUniquePaycheckDatesForMonth(
      incomeSources,
      refDate.getUTCFullYear(),
      refDate.getUTCMonth(),
    );

    const recommendedSchedule =
      comparisonResult.comparison.recommendedMathematicalStrategy === 'SNOWBALL'
        ? comparisonResult.snowball
        : comparisonResult.avalanche;

    const firstMonth = recommendedSchedule.monthlySchedule[0];
    const sampleNextMonthPaycheckAllocations = firstMonth
      ? firstMonth.debtPayments.map((dp) => ({
          debtAlias: accountIdToAlias.get(dp.accountId) ?? 'DEBT_UNKNOWN',
          totalMonthPayment: dp.payment,
          paycheckAllocations: dp.paycheckAllocations.map((pa) => ({
            day: pa.day,
            amount: pa.amount,
          })),
        }))
      : [];

    const rawAiAdvice = await this.aiProvider.generateDebtStrategyNarrative({
      currency: comparisonResult.currency,
      estimatedMonthlyIncome: comparisonResult.estimatedMonthlyIncome,
      monthlyFixedAndBudgeted: comparisonResult.monthlyFixedAndBudgeted,
      totalInitialMinimums: comparisonResult.totalInitialMinimums,
      monthlySurplus: comparisonResult.monthlySurplus,
      paycheckDaysPerMonth: paycheckDates.map((p) => p.day),
      debts: anonymizedDebts,
      avalancheSummary: {
        monthsToDebtFree: comparisonResult.avalanche.monthsToDebtFree,
        totalInterestPaid: comparisonResult.avalanche.totalInterestPaid,
        firstDebtClearedMonth: comparisonResult.avalanche.firstDebtClearedMonth,
      },
      snowballSummary: {
        monthsToDebtFree: comparisonResult.snowball.monthsToDebtFree,
        totalInterestPaid: comparisonResult.snowball.totalInterestPaid,
        firstDebtClearedMonth: comparisonResult.snowball.firstDebtClearedMonth,
      },
      interestSavedByAvalanche: comparisonResult.comparison.interestSavedByAvalanche,
      monthsSavedByAvalanche: comparisonResult.comparison.monthsSavedByAvalanche,
      sampleNextMonthPaycheckAllocations,
    });

    const aiAdvice: DebtPlanAdviceResult = {
      recommendedStrategy: rawAiAdvice.recommendedStrategy,
      headline: replaceAliasesInText(rawAiAdvice.headline, aliasToOriginal),
      empatheticGuidance: replaceAliasesInText(rawAiAdvice.empatheticGuidance, aliasToOriginal),
      paycheckActionPlan: rawAiAdvice.paycheckActionPlan.map((step) =>
        replaceAliasesInText(step, aliasToOriginal),
      ),
      prioritySteps: rawAiAdvice.prioritySteps.map((step) => {
        const original = aliasToOriginal.get(step.debtAlias);
        return {
          debtAlias: step.debtAlias,
          accountId: original?.accountId ?? null,
          accountName: original?.accountName ?? null,
          rationale: replaceAliasesInText(step.rationale, aliasToOriginal),
        };
      }),
    };

    return {
      ...comparisonResult,
      provider: this.aiProvider.providerName,
      aiAdvice,
    };
  }
}
