import type {
  AccountType,
  CategoryType,
  Currency,
  ExchangeRateSource,
  IncomeFrequency,
  IngestionSource,
  InstallmentStatus,
  TransactionType,
} from '../enums/domain.enums.js';

export interface UserEntity {
  id: string;
  email: string;
  fullName: string;
  preferredCurrency: Currency;
  baseExchangeRate: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IncomeSourceEntity {
  id: string;
  userId: string;
  targetAccountId: string | null;
  name: string;
  amount: string;
  currency: Currency;
  frequency: IncomeFrequency;
  paymentDays: number[];
  isActive: boolean;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AccountEntity {
  id: string;
  userId: string;
  name: string;
  institution: string | null;
  type: AccountType;
  currency: Currency;
  balance: string;
  creditLimit: string | null;
  cutOffDay: number | null;
  paymentDueDay: number | null;
  interestRate: string | null;
  minimumPaymentPct: string | null;
  color: string | null;
  icon: string | null;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CategoryEntity {
  id: string;
  userId: string | null;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  monthlyBudget: string | null;
  budgetCurrency: Currency | null;
  isSystem: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface InstallmentPlanEntity {
  id: string;
  userId: string;
  accountId: string;
  categoryId: string | null;
  description: string;
  totalAmount: string;
  currency: Currency;
  exchangeRateSnapshot: string;
  installmentsCount: number;
  monthlyInstallment: string;
  interestRate: string;
  paidInstallments: number;
  startDate: Date;
  nextDueDate: Date | null;
  status: InstallmentStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface TransactionEntity {
  id: string;
  userId: string;
  accountId: string;
  destinationAccountId: string | null;
  categoryId: string | null;
  installmentPlanId: string | null;
  installmentNumber: number | null;
  type: TransactionType;
  amount: string;
  currency: Currency;
  exchangeRateSnapshot: string;
  description: string | null;
  merchant: string | null;
  transactionDate: Date;
  isRecurring: boolean;
  recurrenceRule: string | null;
  ingestionSource: IngestionSource;
  rawIngestionText: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ExchangeRateEntity {
  id: string;
  userId: string | null;
  baseCurrency: Currency;
  targetCurrency: Currency;
  rate: string;
  source: ExchangeRateSource;
  effectiveDate: Date;
  createdAt: Date;
}
