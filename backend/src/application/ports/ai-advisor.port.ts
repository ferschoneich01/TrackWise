import { z } from 'zod';
import type { Currency, TransactionType } from '../../domain/enums/domain.enums.js';
import type {
  PurchasePaymentMethod,
  SimulationRiskLevel,
} from '../../domain/services/purchase-simulator.service.js';

export const aiPurchaseAdviceSchema = z.object({
  verdict: z.enum([
    'BUY_NOW_CASH',
    'USE_INSTALLMENTS',
    'WAIT_NEXT_PAYCHECK',
    'AVOID_FOR_NOW',
  ]),
  headline: z.string().min(1).max(200),
  empatheticAnalysis: z.string().min(1).max(1500),
  recommendedOption: z.string().min(1).max(500),
  pros: z.array(z.string().min(1).max(300)).min(1).max(5),
  risks: z.array(z.string().min(1).max(300)).min(1).max(5),
  actionItems: z.array(z.string().min(1).max(300)).min(1).max(5),
});

export type AIPurchaseAdviceOutput = z.infer<typeof aiPurchaseAdviceSchema>;

export const aiDebtStrategyAdviceSchema = z.object({
  recommendedStrategy: z.enum(['AVALANCHE', 'SNOWBALL']),
  headline: z.string().min(1).max(200),
  empatheticGuidance: z.string().min(1).max(1500),
  paycheckActionPlan: z.array(z.string().min(1).max(400)).min(1).max(6),
  prioritySteps: z
    .array(
      z.object({
        debtAlias: z.string().min(1).max(40),
        rationale: z.string().min(1).max(400),
      }),
    )
    .max(20),
});

export type AIDebtStrategyAdviceOutput = z.infer<typeof aiDebtStrategyAdviceSchema>;

export interface AnonymizedPurchaseAdvicePromptInput {
  currency: Currency;
  purchaseAmount: string;
  paymentMethod: PurchasePaymentMethod;
  installmentsCount: number;
  monthlyInterestRate: string;
  monthlyInstallment: string;
  totalPayable: string;
  totalInterest: string;
  initialLiquidBalance: string;
  committedIncomePercentage: string;
  debtToIncomePercentage: string;
  riskLevel: SimulationRiskLevel;
  hasLiquidityDeficit: boolean;
  exceedsCreditLimit: boolean;
  daysUntilNextPaycheck: number | null;
  month0NetCashflow: string;
  month0EndingBalance: string;
  lowestProjectedBalance6Months: string;
  sanitizedDescription?: string;
}

export interface AnonymizedDebtItemInput {
  alias: string;
  originalCurrency: Currency;
  balance: string;
  annualInterestRate: string;
  minimumPayment: string;
}

export interface AnonymizedDebtPlanPromptInput {
  currency: Currency;
  estimatedMonthlyIncome: string;
  monthlyFixedAndBudgeted: string;
  totalInitialMinimums: string;
  monthlySurplus: string;
  paycheckDaysPerMonth: number[];
  debts: AnonymizedDebtItemInput[];
  avalancheSummary: {
    monthsToDebtFree: number;
    totalInterestPaid: string;
    firstDebtClearedMonth: number | null;
  };
  snowballSummary: {
    monthsToDebtFree: number;
    totalInterestPaid: string;
    firstDebtClearedMonth: number | null;
  };
  interestSavedByAvalanche: string;
  monthsSavedByAvalanche: number;
  sampleNextMonthPaycheckAllocations: Array<{
    debtAlias: string;
    totalMonthPayment: string;
    paycheckAllocations: Array<{
      day: number;
      amount: string;
    }>;
  }>;
}

export interface AnonymizedNotificationParsePromptInput {
  sanitizedText: string;
  availableCategoryNames: string[];
  preferredCurrency: Currency;
  referenceDateIso: string;
}

export const aiParsedNotificationSchema = z.object({
  amount: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/)
    .nullable(),
  currency: z.enum(['NIO', 'USD']).nullable(),
  merchant: z.string().min(1).max(120).nullable(),
  type: z.enum(['INCOME', 'EXPENSE', 'CREDIT_CARD_PAYMENT']),
  dateIso: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  suggestedCategoryName: z.string().min(1).max(80).nullable(),
});

export type AIParsedNotificationOutput = z.infer<typeof aiParsedNotificationSchema>;

/**
 * Generic, vendor-agnostic LLM provider contract with strict Structured Outputs
 * and PII-free anonymized prompt payloads.
 */
export interface AIProvider {
  readonly providerName: string;

  generatePurchaseAdvice(
    input: AnonymizedPurchaseAdvicePromptInput,
  ): Promise<AIPurchaseAdviceOutput>;

  generateDebtStrategyNarrative(
    input: AnonymizedDebtPlanPromptInput,
  ): Promise<AIDebtStrategyAdviceOutput>;

  parseBankNotificationText(
    input: AnonymizedNotificationParsePromptInput,
  ): Promise<AIParsedNotificationOutput>;
}
