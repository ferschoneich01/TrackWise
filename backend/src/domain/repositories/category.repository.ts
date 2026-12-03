import type { CategoryEntity } from '../entities/index.js';
import type { CategoryType, Currency } from '../enums/domain.enums.js';

export interface CreateCategoryInput {
  userId: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  monthlyBudget?: string | null;
  budgetCurrency?: Currency | null;
}

export interface UpdateCategoryInput {
  name?: string;
  type?: CategoryType;
  icon?: string;
  color?: string;
  monthlyBudget?: string | null;
  budgetCurrency?: Currency | null;
}

export interface ICategoryRepository {
  findById(id: string): Promise<CategoryEntity | null>;
  findByUserAndNameType(
    userId: string,
    name: string,
    type: CategoryType,
  ): Promise<CategoryEntity | null>;
  findAllForUser(userId: string, type?: CategoryType): Promise<CategoryEntity[]>;
  create(input: CreateCategoryInput): Promise<CategoryEntity>;
  createManySystemOrUser(inputs: CreateCategoryInput[]): Promise<void>;
  update(id: string, input: UpdateCategoryInput): Promise<CategoryEntity>;
  delete(id: string): Promise<void>;
}
