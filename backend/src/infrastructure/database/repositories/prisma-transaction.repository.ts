import type { Prisma } from '@prisma/client';
import type { TransactionEntity } from '../../../domain/entities/index.js';
import type {
  CreateTransactionInput,
  ITransactionRepository,
  PaginatedResult,
  TransactionQueryFilters,
  UpdateTransactionInput,
} from '../../../domain/repositories/transaction.repository.js';
import { type PrismaDbClient, mapTransactionEntity } from './prisma-mappers.js';

export class PrismaTransactionRepository implements ITransactionRepository {
  constructor(private readonly db: PrismaDbClient) {}

  public async findById(id: string): Promise<TransactionEntity | null> {
    const row = await this.db.transaction.findUnique({ where: { id } });
    return row ? mapTransactionEntity(row) : null;
  }

  public async findManyByUser(
    userId: string,
    filters: TransactionQueryFilters,
  ): Promise<PaginatedResult<TransactionEntity>> {
    const where: Prisma.TransactionWhereInput = {
      userId,
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      ...(filters.type ? { type: filters.type } : {}),
      ...(filters.isRecurring !== undefined ? { isRecurring: filters.isRecurring } : {}),
      ...(filters.accountId
        ? {
            OR: [
              { accountId: filters.accountId },
              { destinationAccountId: filters.accountId },
            ],
          }
        : {}),
      ...(filters.fromDate || filters.toDate
        ? {
            transactionDate: {
              ...(filters.fromDate ? { gte: filters.fromDate } : {}),
              ...(filters.toDate ? { lte: filters.toDate } : {}),
            },
          }
        : {}),
    };

    const skip = (filters.page - 1) * filters.limit;

    const [rows, total] = await Promise.all([
      this.db.transaction.findMany({
        where,
        orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: filters.limit,
      }),
      this.db.transaction.count({ where }),
    ]);

    return {
      items: rows.map(mapTransactionEntity),
      total,
      page: filters.page,
      limit: filters.limit,
      totalPages: Math.max(1, Math.ceil(total / filters.limit)),
    };
  }

  public async findAllForAccountInRange(
    userId: string,
    accountId: string,
    fromDate: Date,
    toDate: Date,
  ): Promise<TransactionEntity[]> {
    const rows = await this.db.transaction.findMany({
      where: {
        userId,
        OR: [{ accountId }, { destinationAccountId: accountId }],
        transactionDate: {
          gte: fromDate,
          lte: toDate,
        },
      },
      orderBy: [{ transactionDate: 'desc' }],
    });
    return rows.map(mapTransactionEntity);
  }

  public async findExpensesInDateRange(
    userId: string,
    fromDate: Date,
    toDate: Date,
  ): Promise<TransactionEntity[]> {
    const rows = await this.db.transaction.findMany({
      where: {
        userId,
        type: 'EXPENSE',
        transactionDate: {
          gte: fromDate,
          lte: toDate,
        },
      },
      orderBy: [{ transactionDate: 'desc' }],
    });
    return rows.map(mapTransactionEntity);
  }

  public async findAllByUserInDateRange(
    userId: string,
    fromDate: Date,
    toDate: Date,
  ): Promise<TransactionEntity[]> {
    const rows = await this.db.transaction.findMany({
      where: {
        userId,
        transactionDate: {
          gte: fromDate,
          lte: toDate,
        },
      },
      orderBy: [{ transactionDate: 'desc' }],
    });
    return rows.map(mapTransactionEntity);
  }

  public async findRecurringExpensesByUser(userId: string): Promise<TransactionEntity[]> {
    const rows = await this.db.transaction.findMany({
      where: {
        userId,
        type: 'EXPENSE',
        isRecurring: true,
      },
      orderBy: [{ transactionDate: 'desc' }],
    });
    return rows.map(mapTransactionEntity);
  }

  public async create(input: CreateTransactionInput): Promise<TransactionEntity> {
    const row = await this.db.transaction.create({
      data: {
        userId: input.userId,
        accountId: input.accountId,
        destinationAccountId: input.destinationAccountId ?? null,
        categoryId: input.categoryId ?? null,
        installmentPlanId: input.installmentPlanId ?? null,
        installmentNumber: input.installmentNumber ?? null,
        type: input.type,
        amount: input.amount,
        currency: input.currency,
        exchangeRateSnapshot: input.exchangeRateSnapshot,
        description: input.description ?? null,
        merchant: input.merchant ?? null,
        transactionDate: input.transactionDate,
        isRecurring: input.isRecurring ?? false,
        recurrenceRule: input.recurrenceRule ?? null,
        ingestionSource: input.ingestionSource ?? 'MANUAL',
        rawIngestionText: input.rawIngestionText ?? null,
      },
    });
    return mapTransactionEntity(row);
  }

  public async update(id: string, input: UpdateTransactionInput): Promise<TransactionEntity> {
    const row = await this.db.transaction.update({
      where: { id },
      data: {
        ...(input.accountId !== undefined ? { accountId: input.accountId } : {}),
        ...(input.destinationAccountId !== undefined
          ? { destinationAccountId: input.destinationAccountId }
          : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.amount !== undefined ? { amount: input.amount } : {}),
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
        ...(input.exchangeRateSnapshot !== undefined
          ? { exchangeRateSnapshot: input.exchangeRateSnapshot }
          : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.merchant !== undefined ? { merchant: input.merchant } : {}),
        ...(input.transactionDate !== undefined
          ? { transactionDate: input.transactionDate }
          : {}),
        ...(input.isRecurring !== undefined ? { isRecurring: input.isRecurring } : {}),
        ...(input.recurrenceRule !== undefined ? { recurrenceRule: input.recurrenceRule } : {}),
      },
    });
    return mapTransactionEntity(row);
  }

  public async delete(id: string): Promise<void> {
    await this.db.transaction.delete({ where: { id } });
  }
}
