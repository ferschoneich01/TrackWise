import { randomUUID } from 'node:crypto';
import type {
  AccountEntity,
  CategoryEntity,
  ExchangeRateEntity,
  IncomeSourceEntity,
  InstallmentPlanEntity,
  TransactionEntity,
} from '../../src/domain/entities/index.js';
import type {
  CategoryType,
  InstallmentStatus,
} from '../../src/domain/enums/domain.enums.js';
import type {
  AccountFilters,
  CreateAccountInput,
  IAccountRepository,
  UpdateAccountInput,
} from '../../src/domain/repositories/account.repository.js';
import type {
  CreateCategoryInput,
  ICategoryRepository,
  UpdateCategoryInput,
} from '../../src/domain/repositories/category.repository.js';
import type {
  CreateExchangeRateInput,
  IExchangeRateRepository,
} from '../../src/domain/repositories/exchange-rate.repository.js';
import type {
  CreateIncomeSourceInput,
  IIncomeSourceRepository,
  UpdateIncomeSourceInput,
} from '../../src/domain/repositories/income-source.repository.js';
import type {
  CreateInstallmentPlanInput,
  IInstallmentPlanRepository,
  UpdateInstallmentPlanInput,
} from '../../src/domain/repositories/installment-plan.repository.js';
import type {
  CreateTransactionInput,
  ITransactionRepository,
  PaginatedResult,
  TransactionQueryFilters,
  UpdateTransactionInput,
} from '../../src/domain/repositories/transaction.repository.js';
import type {
  IUnitOfWork,
  TransactionalRepositories,
} from '../../src/domain/repositories/unit-of-work.js';
import type {
  CreateUserInput,
  IUserRepository,
  UpdateUserInput,
  UserRecord,
} from '../../src/domain/repositories/user.repository.js';

export class InMemoryUserRepository implements IUserRepository {
  public readonly items = new Map<string, UserRecord>();

  async findById(id: string): Promise<UserRecord | null> {
    return this.items.get(id) ?? null;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    for (const user of this.items.values()) {
      if (user.email === email) return user;
    }
    return null;
  }

  async create(input: CreateUserInput): Promise<UserRecord> {
    const now = new Date();
    const record: UserRecord = {
      id: randomUUID(),
      email: input.email,
      passwordHash: input.passwordHash,
      fullName: input.fullName,
      preferredCurrency: input.preferredCurrency,
      baseExchangeRate: input.baseExchangeRate,
      refreshTokenHash: null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    this.items.set(record.id, record);
    return { ...record };
  }

  async update(id: string, input: UpdateUserInput): Promise<UserRecord> {
    const existing = this.items.get(id)!;
    const updated: UserRecord = {
      ...existing,
      ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
      ...(input.preferredCurrency !== undefined
        ? { preferredCurrency: input.preferredCurrency }
        : {}),
      ...(input.baseExchangeRate !== undefined
        ? { baseExchangeRate: input.baseExchangeRate }
        : {}),
      ...(input.refreshTokenHash !== undefined
        ? { refreshTokenHash: input.refreshTokenHash }
        : {}),
      updatedAt: new Date(),
    };
    this.items.set(id, updated);
    return { ...updated };
  }
}

export class InMemoryExchangeRateRepository implements IExchangeRateRepository {
  public readonly items: ExchangeRateEntity[] = [];

  async findLatestForUser(userId: string): Promise<ExchangeRateEntity | null> {
    const list = await this.listByUser(userId, 1);
    return list[0] ?? null;
  }

  async listByUser(userId: string, limit = 30): Promise<ExchangeRateEntity[]> {
    return this.items
      .filter((item) => item.userId === userId)
      .sort((a, b) => b.effectiveDate.getTime() - a.effectiveDate.getTime())
      .slice(0, limit);
  }

  async create(input: CreateExchangeRateInput): Promise<ExchangeRateEntity> {
    const now = new Date();
    const entity: ExchangeRateEntity = {
      id: randomUUID(),
      userId: input.userId,
      baseCurrency: input.baseCurrency ?? 'USD',
      targetCurrency: input.targetCurrency ?? 'NIO',
      rate: input.rate,
      source: input.source,
      effectiveDate: input.effectiveDate ?? now,
      createdAt: now,
    };
    this.items.push(entity);
    return { ...entity };
  }
}

export class InMemoryAccountRepository implements IAccountRepository {
  public readonly items = new Map<string, AccountEntity>();

  async findById(id: string): Promise<AccountEntity | null> {
    const found = this.items.get(id);
    return found ? { ...found } : null;
  }

  async findAllByUser(userId: string, filters?: AccountFilters): Promise<AccountEntity[]> {
    return Array.from(this.items.values())
      .filter((acc) => acc.userId === userId)
      .filter((acc) => (filters?.type ? acc.type === filters.type : true))
      .filter((acc) => (filters?.includeArchived ? true : !acc.isArchived))
      .map((acc) => ({ ...acc }));
  }

  async create(input: CreateAccountInput): Promise<AccountEntity> {
    const now = new Date();
    const entity: AccountEntity = {
      id: randomUUID(),
      userId: input.userId,
      name: input.name,
      institution: input.institution ?? null,
      type: input.type,
      currency: input.currency,
      balance: input.balance,
      creditLimit: input.creditLimit ?? null,
      cutOffDay: input.cutOffDay ?? null,
      paymentDueDay: input.paymentDueDay ?? null,
      interestRate: input.interestRate ?? null,
      minimumPaymentPct: input.minimumPaymentPct ?? null,
      color: input.color ?? null,
      icon: input.icon ?? null,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    };
    this.items.set(entity.id, entity);
    return { ...entity };
  }

  async update(id: string, input: UpdateAccountInput): Promise<AccountEntity> {
    const existing = this.items.get(id)!;
    const updated: AccountEntity = {
      ...existing,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.institution !== undefined ? { institution: input.institution } : {}),
      ...(input.balance !== undefined ? { balance: input.balance } : {}),
      ...(input.creditLimit !== undefined ? { creditLimit: input.creditLimit } : {}),
      ...(input.cutOffDay !== undefined ? { cutOffDay: input.cutOffDay } : {}),
      ...(input.paymentDueDay !== undefined ? { paymentDueDay: input.paymentDueDay } : {}),
      ...(input.interestRate !== undefined ? { interestRate: input.interestRate } : {}),
      ...(input.minimumPaymentPct !== undefined
        ? { minimumPaymentPct: input.minimumPaymentPct }
        : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
      ...(input.icon !== undefined ? { icon: input.icon } : {}),
      ...(input.isArchived !== undefined ? { isArchived: input.isArchived } : {}),
      updatedAt: new Date(),
    };
    this.items.set(id, updated);
    return { ...updated };
  }

  async delete(id: string): Promise<void> {
    this.items.delete(id);
  }
}

export class InMemoryIncomeSourceRepository implements IIncomeSourceRepository {
  public readonly items = new Map<string, IncomeSourceEntity>();

  async findById(id: string): Promise<IncomeSourceEntity | null> {
    const found = this.items.get(id);
    return found ? { ...found, paymentDays: [...found.paymentDays] } : null;
  }

  async findAllByUser(userId: string, activeOnly = false): Promise<IncomeSourceEntity[]> {
    return Array.from(this.items.values())
      .filter((item) => item.userId === userId && (!activeOnly || item.isActive))
      .map((item) => ({ ...item, paymentDays: [...item.paymentDays] }));
  }

  async create(input: CreateIncomeSourceInput): Promise<IncomeSourceEntity> {
    const now = new Date();
    const entity: IncomeSourceEntity = {
      id: randomUUID(),
      userId: input.userId,
      targetAccountId: input.targetAccountId ?? null,
      name: input.name,
      amount: input.amount,
      currency: input.currency,
      frequency: input.frequency,
      paymentDays: [...input.paymentDays],
      isActive: input.isActive ?? true,
      notes: input.notes ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.items.set(entity.id, entity);
    return { ...entity, paymentDays: [...entity.paymentDays] };
  }

  async update(id: string, input: UpdateIncomeSourceInput): Promise<IncomeSourceEntity> {
    const existing = this.items.get(id)!;
    const updated: IncomeSourceEntity = {
      ...existing,
      ...(input.targetAccountId !== undefined
        ? { targetAccountId: input.targetAccountId }
        : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.amount !== undefined ? { amount: input.amount } : {}),
      ...(input.currency !== undefined ? { currency: input.currency } : {}),
      ...(input.frequency !== undefined ? { frequency: input.frequency } : {}),
      ...(input.paymentDays !== undefined ? { paymentDays: [...input.paymentDays] } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      updatedAt: new Date(),
    };
    this.items.set(id, updated);
    return { ...updated, paymentDays: [...updated.paymentDays] };
  }

  async delete(id: string): Promise<void> {
    this.items.delete(id);
  }
}

export class InMemoryCategoryRepository implements ICategoryRepository {
  public readonly items = new Map<string, CategoryEntity>();

  async findById(id: string): Promise<CategoryEntity | null> {
    const found = this.items.get(id);
    return found ? { ...found } : null;
  }

  async findByUserAndNameType(
    userId: string,
    name: string,
    type: CategoryType,
  ): Promise<CategoryEntity | null> {
    for (const cat of this.items.values()) {
      if (cat.userId === userId && cat.name === name && cat.type === type) {
        return { ...cat };
      }
    }
    return null;
  }

  async findAllForUser(userId: string, type?: CategoryType): Promise<CategoryEntity[]> {
    return Array.from(this.items.values())
      .filter((cat) => cat.userId === userId || (cat.isSystem && cat.userId === null))
      .filter((cat) => (type ? cat.type === type : true))
      .map((cat) => ({ ...cat }));
  }

  async create(input: CreateCategoryInput): Promise<CategoryEntity> {
    const now = new Date();
    const entity: CategoryEntity = {
      id: randomUUID(),
      userId: input.userId,
      name: input.name,
      type: input.type,
      icon: input.icon,
      color: input.color,
      monthlyBudget: input.monthlyBudget ?? null,
      budgetCurrency: input.budgetCurrency ?? null,
      isSystem: false,
      createdAt: now,
      updatedAt: now,
    };
    this.items.set(entity.id, entity);
    return { ...entity };
  }

  async createManySystemOrUser(inputs: CreateCategoryInput[]): Promise<void> {
    for (const input of inputs) {
      const existing = await this.findByUserAndNameType(input.userId, input.name, input.type);
      if (!existing) {
        await this.create(input);
      }
    }
  }

  async update(id: string, input: UpdateCategoryInput): Promise<CategoryEntity> {
    const existing = this.items.get(id)!;
    const updated: CategoryEntity = {
      ...existing,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.type !== undefined ? { type: input.type } : {}),
      ...(input.icon !== undefined ? { icon: input.icon } : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
      ...(input.monthlyBudget !== undefined ? { monthlyBudget: input.monthlyBudget } : {}),
      ...(input.budgetCurrency !== undefined ? { budgetCurrency: input.budgetCurrency } : {}),
      updatedAt: new Date(),
    };
    this.items.set(id, updated);
    return { ...updated };
  }

  async delete(id: string): Promise<void> {
    this.items.delete(id);
  }
}

export class InMemoryInstallmentPlanRepository implements IInstallmentPlanRepository {
  public readonly items = new Map<string, InstallmentPlanEntity>();

  async findById(id: string): Promise<InstallmentPlanEntity | null> {
    const found = this.items.get(id);
    return found ? { ...found } : null;
  }

  async findAllByAccount(
    userId: string,
    accountId: string,
    status?: InstallmentStatus,
  ): Promise<InstallmentPlanEntity[]> {
    return Array.from(this.items.values())
      .filter((p) => p.userId === userId && p.accountId === accountId)
      .filter((p) => (status ? p.status === status : true))
      .map((p) => ({ ...p }));
  }

  async findAllByUser(
    userId: string,
    status?: InstallmentStatus,
  ): Promise<InstallmentPlanEntity[]> {
    return Array.from(this.items.values())
      .filter((p) => p.userId === userId)
      .filter((p) => (status ? p.status === status : true))
      .map((p) => ({ ...p }));
  }

  async create(input: CreateInstallmentPlanInput): Promise<InstallmentPlanEntity> {
    const now = new Date();
    const entity: InstallmentPlanEntity = {
      id: randomUUID(),
      userId: input.userId,
      accountId: input.accountId,
      categoryId: input.categoryId ?? null,
      description: input.description,
      totalAmount: input.totalAmount,
      currency: input.currency,
      exchangeRateSnapshot: input.exchangeRateSnapshot,
      installmentsCount: input.installmentsCount,
      monthlyInstallment: input.monthlyInstallment,
      interestRate: input.interestRate,
      paidInstallments: input.paidInstallments ?? 0,
      startDate: input.startDate,
      nextDueDate: input.nextDueDate ?? null,
      status: input.status ?? 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };
    this.items.set(entity.id, entity);
    return { ...entity };
  }

  async update(
    id: string,
    input: UpdateInstallmentPlanInput,
  ): Promise<InstallmentPlanEntity> {
    const existing = this.items.get(id)!;
    const updated: InstallmentPlanEntity = {
      ...existing,
      ...(input.paidInstallments !== undefined
        ? { paidInstallments: input.paidInstallments }
        : {}),
      ...(input.nextDueDate !== undefined ? { nextDueDate: input.nextDueDate } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      updatedAt: new Date(),
    };
    this.items.set(id, updated);
    return { ...updated };
  }
}

export class InMemoryTransactionRepository implements ITransactionRepository {
  public readonly items = new Map<string, TransactionEntity>();

  async findById(id: string): Promise<TransactionEntity | null> {
    const found = this.items.get(id);
    return found ? { ...found } : null;
  }

  async findManyByUser(
    userId: string,
    filters: TransactionQueryFilters,
  ): Promise<PaginatedResult<TransactionEntity>> {
    const filtered = Array.from(this.items.values())
      .filter((tx) => tx.userId === userId)
      .filter((tx) => (filters.categoryId ? tx.categoryId === filters.categoryId : true))
      .filter((tx) => (filters.type ? tx.type === filters.type : true))
      .filter((tx) =>
        filters.isRecurring !== undefined ? tx.isRecurring === filters.isRecurring : true,
      )
      .filter((tx) =>
        filters.accountId
          ? tx.accountId === filters.accountId || tx.destinationAccountId === filters.accountId
          : true,
      )
      .filter((tx) =>
        filters.fromDate ? tx.transactionDate.getTime() >= filters.fromDate.getTime() : true,
      )
      .filter((tx) =>
        filters.toDate ? tx.transactionDate.getTime() <= filters.toDate.getTime() : true,
      )
      .sort((a, b) => b.transactionDate.getTime() - a.transactionDate.getTime());

    const total = filtered.length;
    const start = (filters.page - 1) * filters.limit;
    const items = filtered.slice(start, start + filters.limit).map((tx) => ({ ...tx }));

    return {
      items,
      total,
      page: filters.page,
      limit: filters.limit,
      totalPages: Math.max(1, Math.ceil(total / filters.limit)),
    };
  }

  async findAllForAccountInRange(
    userId: string,
    accountId: string,
    fromDate: Date,
    toDate: Date,
  ): Promise<TransactionEntity[]> {
    return Array.from(this.items.values())
      .filter(
        (tx) =>
          tx.userId === userId &&
          (tx.accountId === accountId || tx.destinationAccountId === accountId) &&
          tx.transactionDate.getTime() >= fromDate.getTime() &&
          tx.transactionDate.getTime() <= toDate.getTime(),
      )
      .map((tx) => ({ ...tx }));
  }

  async findExpensesInDateRange(
    userId: string,
    fromDate: Date,
    toDate: Date,
  ): Promise<TransactionEntity[]> {
    return Array.from(this.items.values())
      .filter(
        (tx) =>
          tx.userId === userId &&
          tx.type === 'EXPENSE' &&
          tx.transactionDate.getTime() >= fromDate.getTime() &&
          tx.transactionDate.getTime() <= toDate.getTime(),
      )
      .map((tx) => ({ ...tx }));
  }

  async findAllByUserInDateRange(
    userId: string,
    fromDate: Date,
    toDate: Date,
  ): Promise<TransactionEntity[]> {
    return Array.from(this.items.values())
      .filter(
        (tx) =>
          tx.userId === userId &&
          tx.transactionDate.getTime() >= fromDate.getTime() &&
          tx.transactionDate.getTime() <= toDate.getTime(),
      )
      .map((tx) => ({ ...tx }));
  }

  async findRecurringExpensesByUser(userId: string): Promise<TransactionEntity[]> {
    return Array.from(this.items.values())
      .filter((tx) => tx.userId === userId && tx.type === 'EXPENSE' && tx.isRecurring)
      .map((tx) => ({ ...tx }));
  }

  async create(input: CreateTransactionInput): Promise<TransactionEntity> {
    const now = new Date();
    const entity: TransactionEntity = {
      id: randomUUID(),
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
      createdAt: now,
      updatedAt: now,
    };
    this.items.set(entity.id, entity);
    return { ...entity };
  }

  async update(id: string, input: UpdateTransactionInput): Promise<TransactionEntity> {
    const existing = this.items.get(id)!;
    const updated: TransactionEntity = {
      ...existing,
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
      updatedAt: new Date(),
    };
    this.items.set(id, updated);
    return { ...updated };
  }

  async delete(id: string): Promise<void> {
    this.items.delete(id);
  }
}

export class InMemoryUnitOfWork implements IUnitOfWork {
  constructor(public readonly repositories: TransactionalRepositories) {}

  async runInTransaction<T>(work: (repos: TransactionalRepositories) => Promise<T>): Promise<T> {
    return work(this.repositories);
  }
}

export function createInMemoryCoreDeps() {
  const repositories: TransactionalRepositories = {
    users: new InMemoryUserRepository(),
    exchangeRates: new InMemoryExchangeRateRepository(),
    accounts: new InMemoryAccountRepository(),
    incomeSources: new InMemoryIncomeSourceRepository(),
    categories: new InMemoryCategoryRepository(),
    installmentPlans: new InMemoryInstallmentPlanRepository(),
    transactions: new InMemoryTransactionRepository(),
  };

  return {
    repositories,
    unitOfWork: new InMemoryUnitOfWork(repositories),
  };
}
