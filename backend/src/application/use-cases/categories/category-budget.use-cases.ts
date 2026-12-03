import type { CategoryEntity } from '../../../domain/entities/index.js';
import type { CategoryType, Currency } from '../../../domain/enums/domain.enums.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../../domain/errors/domain.error.js';
import type { ICategoryRepository } from '../../../domain/repositories/category.repository.js';
import type { ITransactionRepository } from '../../../domain/repositories/transaction.repository.js';
import type { IUserRepository } from '../../../domain/repositories/user.repository.js';
import {
  BudgetCalculatorService,
  type MonthlyBudgetReport,
} from '../../../domain/services/budget-calculator.service.js';
import { Money } from '../../../domain/value-objects/money.vo.js';

export interface CreateCategoryCommand {
  name: string;
  type?: CategoryType;
  icon: string;
  color: string;
  monthlyBudget?: string | null;
  budgetCurrency?: Currency | null;
}

export interface UpdateCategoryCommand {
  name?: string;
  type?: CategoryType;
  icon?: string;
  color?: string;
  monthlyBudget?: string | null;
  budgetCurrency?: Currency | null;
}

function getCurrentMonthString(): string {
  return new Date().toISOString().slice(0, 7);
}

function getMonthUtcBounds(month: string): { fromDate: Date; toDate: Date } {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) {
    throw new ValidationError('month must use YYYY-MM format');
  }
  const year = Number(match[1]);
  const monthNum = Number(match[2]);
  const fromDate = new Date(Date.UTC(year, monthNum - 1, 1, 0, 0, 0, 0));
  const toDate = new Date(Date.UTC(year, monthNum, 0, 23, 59, 59, 999));
  return { fromDate, toDate };
}

export class CategoryBudgetUseCases {
  constructor(
    private readonly categoryRepository: ICategoryRepository,
    private readonly transactionRepository: ITransactionRepository,
    private readonly userRepository: IUserRepository,
  ) {}

  public async listCategories(
    userId: string,
    type?: CategoryType,
  ): Promise<CategoryEntity[]> {
    return this.categoryRepository.findAllForUser(userId, type);
  }

  public async getCategory(userId: string, categoryId: string): Promise<CategoryEntity> {
    const category = await this.categoryRepository.findById(categoryId);
    if (!category) {
      throw new NotFoundError('Category not found');
    }
    if (category.userId !== null && category.userId !== userId) {
      throw new ForbiddenError('You cannot access another user category');
    }
    return category;
  }

  public async createCategory(
    userId: string,
    input: CreateCategoryCommand,
  ): Promise<CategoryEntity> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const type = input.type ?? 'EXPENSE';
    const trimmedName = input.name.trim();
    const duplicate = await this.categoryRepository.findByUserAndNameType(
      userId,
      trimmedName,
      type,
    );
    if (duplicate) {
      throw new ConflictError(`Category "${trimmedName}" already exists for type ${type}`);
    }

    const budgetCurrency =
      input.monthlyBudget !== undefined && input.monthlyBudget !== null
        ? (input.budgetCurrency ?? user.preferredCurrency)
        : (input.budgetCurrency ?? null);

    const normalizedBudget =
      input.monthlyBudget !== undefined && input.monthlyBudget !== null
        ? this.validatePositiveBudget(input.monthlyBudget, budgetCurrency ?? user.preferredCurrency)
        : null;

    return this.categoryRepository.create({
      userId,
      name: trimmedName,
      type,
      icon: input.icon.trim(),
      color: input.color.trim(),
      monthlyBudget: normalizedBudget,
      budgetCurrency,
    });
  }

  public async updateCategory(
    userId: string,
    categoryId: string,
    input: UpdateCategoryCommand,
  ): Promise<CategoryEntity> {
    const existing = await this.getOwnedEditableCategory(userId, categoryId);
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const nextName = input.name?.trim() ?? existing.name;
    const nextType = input.type ?? existing.type;

    if (nextName !== existing.name || nextType !== existing.type) {
      const duplicate = await this.categoryRepository.findByUserAndNameType(
        userId,
        nextName,
        nextType,
      );
      if (duplicate && duplicate.id !== categoryId) {
        throw new ConflictError(`Category "${nextName}" already exists for type ${nextType}`);
      }
    }

    let nextBudget = existing.monthlyBudget;
    let nextCurrency = existing.budgetCurrency;

    if (input.monthlyBudget === null) {
      nextBudget = null;
      nextCurrency = null;
    } else if (input.monthlyBudget !== undefined) {
      nextCurrency =
        input.budgetCurrency ?? existing.budgetCurrency ?? user.preferredCurrency;
      nextBudget = this.validatePositiveBudget(input.monthlyBudget, nextCurrency);
    } else if (input.budgetCurrency !== undefined) {
      nextCurrency = input.budgetCurrency;
    }

    return this.categoryRepository.update(categoryId, {
      ...(input.name !== undefined ? { name: nextName } : {}),
      ...(input.type !== undefined ? { type: nextType } : {}),
      ...(input.icon !== undefined ? { icon: input.icon.trim() } : {}),
      ...(input.color !== undefined ? { color: input.color.trim() } : {}),
      ...(input.monthlyBudget !== undefined || input.budgetCurrency !== undefined
        ? { monthlyBudget: nextBudget, budgetCurrency: nextCurrency }
        : {}),
    });
  }

  public async deleteCategory(userId: string, categoryId: string): Promise<void> {
    await this.getOwnedEditableCategory(userId, categoryId);
    await this.categoryRepository.delete(categoryId);
  }

  public async getMonthlyBudgets(
    userId: string,
    month = getCurrentMonthString(),
  ): Promise<MonthlyBudgetReport> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const { fromDate, toDate } = getMonthUtcBounds(month);
    const [categories, expenses] = await Promise.all([
      this.categoryRepository.findAllForUser(userId),
      this.transactionRepository.findExpensesInDateRange(userId, fromDate, toDate),
    ]);

    return BudgetCalculatorService.calculateMonthlyReport({
      month,
      categories,
      transactions: expenses,
      preferredCurrency: user.preferredCurrency,
      usdToNioRate: user.baseExchangeRate,
    });
  }

  public async upsertCategoryBudget(
    userId: string,
    categoryId: string,
    input: { monthlyBudget: string; budgetCurrency?: Currency },
  ): Promise<CategoryEntity> {
    const existing = await this.getOwnedEditableCategory(userId, categoryId);
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const currency =
      input.budgetCurrency ?? existing.budgetCurrency ?? user.preferredCurrency;
    const validatedBudget = this.validatePositiveBudget(input.monthlyBudget, currency);

    return this.categoryRepository.update(categoryId, {
      monthlyBudget: validatedBudget,
      budgetCurrency: currency,
    });
  }

  public async clearCategoryBudget(userId: string, categoryId: string): Promise<CategoryEntity> {
    await this.getOwnedEditableCategory(userId, categoryId);
    return this.categoryRepository.update(categoryId, {
      monthlyBudget: null,
      budgetCurrency: null,
    });
  }

  private async getOwnedEditableCategory(
    userId: string,
    categoryId: string,
  ): Promise<CategoryEntity> {
    const category = await this.categoryRepository.findById(categoryId);
    if (!category) {
      throw new NotFoundError('Category not found');
    }
    if (category.isSystem || category.userId === null) {
      throw new ForbiddenError('System categories cannot be modified or deleted');
    }
    if (category.userId !== userId) {
      throw new ForbiddenError('You cannot modify another user category');
    }
    return category;
  }

  private validatePositiveBudget(value: string, currency: Currency): string {
    const money = Money.of(value, currency);
    if (money.amount.lte(0)) {
      throw new ValidationError('monthlyBudget must be greater than zero');
    }
    return money.toFixed();
  }
}
