import type {
  Account as PrismaAccount,
  Category as PrismaCategory,
  ExchangeRate as PrismaExchangeRate,
  IncomeSource as PrismaIncomeSource,
  InstallmentPlan as PrismaInstallmentPlan,
  Prisma,
  PrismaClient,
  Transaction as PrismaTransaction,
  User as PrismaUser,
} from '@prisma/client';
import type {
  AccountEntity,
  CategoryEntity,
  ExchangeRateEntity,
  IncomeSourceEntity,
  InstallmentPlanEntity,
  TransactionEntity,
} from '../../../domain/entities/index.js';
import type { UserRecord } from '../../../domain/repositories/user.repository.js';

export type PrismaDbClient = PrismaClient | Prisma.TransactionClient;

export function mapUserRecord(row: PrismaUser): UserRecord {
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.passwordHash,
    fullName: row.fullName,
    preferredCurrency: row.preferredCurrency,
    baseExchangeRate: row.baseExchangeRate.toFixed(4),
    refreshTokenHash: row.refreshTokenHash,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapExchangeRateEntity(row: PrismaExchangeRate): ExchangeRateEntity {
  return {
    id: row.id,
    userId: row.userId,
    baseCurrency: row.baseCurrency,
    targetCurrency: row.targetCurrency,
    rate: row.rate.toFixed(4),
    source: row.source,
    effectiveDate: row.effectiveDate,
    createdAt: row.createdAt,
  };
}

export function mapAccountEntity(row: PrismaAccount): AccountEntity {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    institution: row.institution,
    type: row.type,
    currency: row.currency,
    balance: row.balance.toFixed(2),
    creditLimit: row.creditLimit ? row.creditLimit.toFixed(2) : null,
    cutOffDay: row.cutOffDay,
    paymentDueDay: row.paymentDueDay,
    interestRate: row.interestRate ? row.interestRate.toFixed(2) : null,
    minimumPaymentPct: row.minimumPaymentPct ? row.minimumPaymentPct.toFixed(2) : null,
    color: row.color,
    icon: row.icon,
    isArchived: row.isArchived,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapIncomeSourceEntity(row: PrismaIncomeSource): IncomeSourceEntity {
  return {
    id: row.id,
    userId: row.userId,
    targetAccountId: row.targetAccountId,
    name: row.name,
    amount: row.amount.toFixed(2),
    currency: row.currency,
    frequency: row.frequency,
    paymentDays: [...row.paymentDays],
    isActive: row.isActive,
    notes: row.notes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapCategoryEntity(row: PrismaCategory): CategoryEntity {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
    monthlyBudget: row.monthlyBudget ? row.monthlyBudget.toFixed(2) : null,
    budgetCurrency: row.budgetCurrency,
    isSystem: row.isSystem,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapInstallmentPlanEntity(row: PrismaInstallmentPlan): InstallmentPlanEntity {
  return {
    id: row.id,
    userId: row.userId,
    accountId: row.accountId,
    categoryId: row.categoryId,
    description: row.description,
    totalAmount: row.totalAmount.toFixed(2),
    currency: row.currency,
    exchangeRateSnapshot: row.exchangeRateSnapshot.toFixed(4),
    installmentsCount: row.installmentsCount,
    monthlyInstallment: row.monthlyInstallment.toFixed(2),
    interestRate: row.interestRate.toFixed(2),
    paidInstallments: row.paidInstallments,
    startDate: row.startDate,
    nextDueDate: row.nextDueDate,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapTransactionEntity(row: PrismaTransaction): TransactionEntity {
  return {
    id: row.id,
    userId: row.userId,
    accountId: row.accountId,
    destinationAccountId: row.destinationAccountId,
    categoryId: row.categoryId,
    installmentPlanId: row.installmentPlanId,
    installmentNumber: row.installmentNumber,
    type: row.type,
    amount: row.amount.toFixed(2),
    currency: row.currency,
    exchangeRateSnapshot: row.exchangeRateSnapshot.toFixed(4),
    description: row.description,
    merchant: row.merchant,
    transactionDate: row.transactionDate,
    isRecurring: row.isRecurring,
    recurrenceRule: row.recurrenceRule,
    ingestionSource: row.ingestionSource,
    rawIngestionText: row.rawIngestionText,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
