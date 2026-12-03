import type { InstallmentPlanEntity } from '../../../domain/entities/index.js';
import type { InstallmentStatus } from '../../../domain/enums/domain.enums.js';
import type {
  CreateInstallmentPlanInput,
  IInstallmentPlanRepository,
  UpdateInstallmentPlanInput,
} from '../../../domain/repositories/installment-plan.repository.js';
import { type PrismaDbClient, mapInstallmentPlanEntity } from './prisma-mappers.js';

export class PrismaInstallmentPlanRepository implements IInstallmentPlanRepository {
  constructor(private readonly db: PrismaDbClient) {}

  public async findById(id: string): Promise<InstallmentPlanEntity | null> {
    const row = await this.db.installmentPlan.findUnique({ where: { id } });
    return row ? mapInstallmentPlanEntity(row) : null;
  }

  public async findAllByAccount(
    userId: string,
    accountId: string,
    status?: InstallmentStatus,
  ): Promise<InstallmentPlanEntity[]> {
    const rows = await this.db.installmentPlan.findMany({
      where: {
        userId,
        accountId,
        ...(status ? { status } : {}),
      },
      orderBy: [{ startDate: 'desc' }],
    });
    return rows.map(mapInstallmentPlanEntity);
  }

  public async findAllByUser(
    userId: string,
    status?: InstallmentStatus,
  ): Promise<InstallmentPlanEntity[]> {
    const rows = await this.db.installmentPlan.findMany({
      where: {
        userId,
        ...(status ? { status } : {}),
      },
      orderBy: [{ startDate: 'desc' }],
    });
    return rows.map(mapInstallmentPlanEntity);
  }

  public async create(input: CreateInstallmentPlanInput): Promise<InstallmentPlanEntity> {
    const row = await this.db.installmentPlan.create({
      data: {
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
      },
    });
    return mapInstallmentPlanEntity(row);
  }

  public async update(
    id: string,
    input: UpdateInstallmentPlanInput,
  ): Promise<InstallmentPlanEntity> {
    const row = await this.db.installmentPlan.update({
      where: { id },
      data: {
        ...(input.paidInstallments !== undefined
          ? { paidInstallments: input.paidInstallments }
          : {}),
        ...(input.nextDueDate !== undefined ? { nextDueDate: input.nextDueDate } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    });
    return mapInstallmentPlanEntity(row);
  }
}
