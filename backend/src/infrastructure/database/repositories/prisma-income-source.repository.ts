import type { IncomeSourceEntity } from '../../../domain/entities/index.js';
import type {
  CreateIncomeSourceInput,
  IIncomeSourceRepository,
  UpdateIncomeSourceInput,
} from '../../../domain/repositories/income-source.repository.js';
import { type PrismaDbClient, mapIncomeSourceEntity } from './prisma-mappers.js';

export class PrismaIncomeSourceRepository implements IIncomeSourceRepository {
  constructor(private readonly db: PrismaDbClient) {}

  public async findById(id: string): Promise<IncomeSourceEntity | null> {
    const row = await this.db.incomeSource.findUnique({ where: { id } });
    return row ? mapIncomeSourceEntity(row) : null;
  }

  public async findAllByUser(userId: string, activeOnly = false): Promise<IncomeSourceEntity[]> {
    const rows = await this.db.incomeSource.findMany({
      where: {
        userId,
        ...(activeOnly ? { isActive: true } : {}),
      },
      orderBy: [{ createdAt: 'asc' }],
    });
    return rows.map(mapIncomeSourceEntity);
  }

  public async create(input: CreateIncomeSourceInput): Promise<IncomeSourceEntity> {
    const row = await this.db.incomeSource.create({
      data: {
        userId: input.userId,
        targetAccountId: input.targetAccountId ?? null,
        name: input.name,
        amount: input.amount,
        currency: input.currency,
        frequency: input.frequency,
        paymentDays: input.paymentDays,
        isActive: input.isActive ?? true,
        notes: input.notes ?? null,
      },
    });
    return mapIncomeSourceEntity(row);
  }

  public async update(id: string, input: UpdateIncomeSourceInput): Promise<IncomeSourceEntity> {
    const row = await this.db.incomeSource.update({
      where: { id },
      data: {
        ...(input.targetAccountId !== undefined
          ? { targetAccountId: input.targetAccountId }
          : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.amount !== undefined ? { amount: input.amount } : {}),
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
        ...(input.frequency !== undefined ? { frequency: input.frequency } : {}),
        ...(input.paymentDays !== undefined ? { paymentDays: input.paymentDays } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
    });
    return mapIncomeSourceEntity(row);
  }

  public async delete(id: string): Promise<void> {
    await this.db.incomeSource.delete({ where: { id } });
  }
}
