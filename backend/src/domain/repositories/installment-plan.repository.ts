import type { InstallmentPlanEntity } from '../entities/index.js';
import type { Currency, InstallmentStatus } from '../enums/domain.enums.js';

export interface CreateInstallmentPlanInput {
  userId: string;
  accountId: string;
  categoryId?: string | null;
  description: string;
  totalAmount: string;
  currency: Currency;
  exchangeRateSnapshot: string;
  installmentsCount: number;
  monthlyInstallment: string;
  interestRate: string;
  paidInstallments?: number;
  startDate: Date;
  nextDueDate?: Date | null;
  status?: InstallmentStatus;
}

export interface UpdateInstallmentPlanInput {
  paidInstallments?: number;
  nextDueDate?: Date | null;
  status?: InstallmentStatus;
}

export interface IInstallmentPlanRepository {
  findById(id: string): Promise<InstallmentPlanEntity | null>;
  findAllByAccount(
    userId: string,
    accountId: string,
    status?: InstallmentStatus,
  ): Promise<InstallmentPlanEntity[]>;
  findAllByUser(userId: string, status?: InstallmentStatus): Promise<InstallmentPlanEntity[]>;
  create(input: CreateInstallmentPlanInput): Promise<InstallmentPlanEntity>;
  update(id: string, input: UpdateInstallmentPlanInput): Promise<InstallmentPlanEntity>;
}
