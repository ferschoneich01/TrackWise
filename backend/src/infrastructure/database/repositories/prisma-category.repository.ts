import type { CategoryEntity } from '../../../domain/entities/index.js';
import type { CategoryType } from '../../../domain/enums/domain.enums.js';
import type {
  CreateCategoryInput,
  ICategoryRepository,
  UpdateCategoryInput,
} from '../../../domain/repositories/category.repository.js';
import { type PrismaDbClient, mapCategoryEntity } from './prisma-mappers.js';

export class PrismaCategoryRepository implements ICategoryRepository {
  constructor(private readonly db: PrismaDbClient) {}

  public async findById(id: string): Promise<CategoryEntity | null> {
    const row = await this.db.category.findUnique({ where: { id } });
    return row ? mapCategoryEntity(row) : null;
  }

  public async findByUserAndNameType(
    userId: string,
    name: string,
    type: CategoryType,
  ): Promise<CategoryEntity | null> {
    const row = await this.db.category.findFirst({
      where: { userId, name, type },
    });
    return row ? mapCategoryEntity(row) : null;
  }

  public async findAllForUser(
    userId: string,
    type?: CategoryType,
  ): Promise<CategoryEntity[]> {
    const rows = await this.db.category.findMany({
      where: {
        OR: [{ userId }, { isSystem: true, userId: null }],
        ...(type ? { type } : {}),
      },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
    return rows.map(mapCategoryEntity);
  }

  public async create(input: CreateCategoryInput): Promise<CategoryEntity> {
    const row = await this.db.category.create({
      data: {
        userId: input.userId,
        name: input.name,
        type: input.type,
        icon: input.icon,
        color: input.color,
        monthlyBudget: input.monthlyBudget ?? null,
        budgetCurrency: input.budgetCurrency ?? null,
        isSystem: false,
      },
    });
    return mapCategoryEntity(row);
  }

  public async createManySystemOrUser(inputs: CreateCategoryInput[]): Promise<void> {
    if (inputs.length === 0) return;
    await this.db.category.createMany({
      data: inputs.map((input) => ({
        userId: input.userId,
        name: input.name,
        type: input.type,
        icon: input.icon,
        color: input.color,
        monthlyBudget: input.monthlyBudget ?? null,
        budgetCurrency: input.budgetCurrency ?? null,
        isSystem: false,
      })),
      skipDuplicates: true,
    });
  }

  public async update(id: string, input: UpdateCategoryInput): Promise<CategoryEntity> {
    const row = await this.db.category.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.monthlyBudget !== undefined ? { monthlyBudget: input.monthlyBudget } : {}),
        ...(input.budgetCurrency !== undefined ? { budgetCurrency: input.budgetCurrency } : {}),
      },
    });
    return mapCategoryEntity(row);
  }

  public async delete(id: string): Promise<void> {
    await this.db.category.delete({ where: { id } });
  }
}
