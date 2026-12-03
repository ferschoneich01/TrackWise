export const CURRENCIES = ['NIO', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];

export const INCOME_FREQUENCIES = ['WEEKLY', 'BIWEEKLY', 'MONTHLY', 'CUSTOM'] as const;
export type IncomeFrequency = (typeof INCOME_FREQUENCIES)[number];

export const ACCOUNT_TYPES = ['CASH', 'BANK_ACCOUNT', 'SAVINGS', 'CREDIT_CARD'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const CATEGORY_TYPES = ['INCOME', 'EXPENSE', 'DEBT', 'TRANSFER'] as const;
export type CategoryType = (typeof CATEGORY_TYPES)[number];

export const TRANSACTION_TYPES = ['INCOME', 'EXPENSE', 'CREDIT_CARD_PAYMENT', 'TRANSFER'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const INSTALLMENT_STATUSES = ['ACTIVE', 'COMPLETED', 'CANCELLED'] as const;
export type InstallmentStatus = (typeof INSTALLMENT_STATUSES)[number];

export const EXCHANGE_RATE_SOURCES = ['MANUAL', 'BCN_OFFICIAL', 'COMMERCIAL_BANK'] as const;
export type ExchangeRateSource = (typeof EXCHANGE_RATE_SOURCES)[number];

export const INGESTION_SOURCES = ['MANUAL', 'TEXT_PASTE', 'STATEMENT_FILE'] as const;
export type IngestionSource = (typeof INGESTION_SOURCES)[number];

export const DEBT_STRATEGIES = ['SNOWBALL', 'AVALANCHE'] as const;
export type DebtStrategy = (typeof DEBT_STRATEGIES)[number];
