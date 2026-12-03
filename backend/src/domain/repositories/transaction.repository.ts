import type { TransactionEntity } from '../entities/index.js';
import type { Currency, IngestionSource, TransactionType } from '../enums/domain.enums.js';

export interface CreateTransactionInput {
  userId: string;
  accountId: string;
  destinationAccountId?: string | null;
  categoryId?: string | null;
  installmentPlanId?: string | null;
  installmentNumber?: number | null;
  type: TransactionType;
  amount: string;
  currency: Currency;
  exchangeRateSnapshot: string;
  description?: string | null;
  merchant?: string | null;
  transactionDate: Date;
  isRecurring?: boolean;
  recurrenceRule?: string | null;
  ingestionSource?: IngestionSource;
  rawIngestionText?: string | null;
}

export interface UpdateTransactionInput {
  accountId?: string;
  destinationAccountId?: string | null;
  categoryId?: string | null;
  type?: TransactionType;
  amount?: string;
  currency?: Currency;
  exchangeRateSnapshot?: string;
  description?: string | null;
  merchant?: string | null;
  transactionDate?: Date;
  isRecurring?: boolean;
  recurrenceRule?: string | null;
}

export interface TransactionQueryFilters {
  fromDate?: Date;
  toDate?: Date;
  categoryId?: string;
  accountId?: string;
  type?: TransactionType;
  isRecurring?: boolean;
  page: number;
  limit: number;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ITransactionRepository {
  findById(id: string): Promise<TransactionEntity | null>;
  findManyByUser(
    userId: string,
    filters: TransactionQueryFilters,
  ): Promise<PaginatedResult<TransactionEntity>>;
  findAllForAccountInRange(
    userId: string,
    accountId: string,
    fromDate: Date,
    toDate: Date,
  ): Promise<TransactionEntity[]>;
  findExpensesInDateRange(
    userId: string,
    fromDate: Date,
    toDate: Date,
  ): Promise<TransactionEntity[]>;
  findAllByUserInDateRange(
    userId: string,
    fromDate: Date,
    toDate: Date,
  ): Promise<TransactionEntity[]>;
  findRecurringExpensesByUser(userId: string): Promise<TransactionEntity[]>;
  create(input: CreateTransactionInput): Promise<TransactionEntity>;
  update(id: string, input: UpdateTransactionInput): Promise<TransactionEntity>;
  delete(id: string): Promise<void>;
}
