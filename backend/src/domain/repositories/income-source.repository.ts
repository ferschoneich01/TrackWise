import type { IncomeSourceEntity } from '../entities/index.js';
import type { Currency, IncomeFrequency } from '../enums/domain.enums.js';

export interface CreateIncomeSourceInput {
  userId: string;
  targetAccountId?: string | null;
  name: string;
  amount: string;
  currency: Currency;
  frequency: IncomeFrequency;
  paymentDays: number[];
  isActive?: boolean;
  notes?: string | null;
}

export interface UpdateIncomeSourceInput {
  targetAccountId?: string | null;
  name?: string;
  amount?: string;
  currency?: Currency;
  frequency?: IncomeFrequency;
  paymentDays?: number[];
  isActive?: boolean;
  notes?: string | null;
}

export interface IIncomeSourceRepository {
  findById(id: string): Promise<IncomeSourceEntity | null>;
  findAllByUser(userId: string, activeOnly?: boolean): Promise<IncomeSourceEntity[]>;
  create(input: CreateIncomeSourceInput): Promise<IncomeSourceEntity>;
  update(id: string, input: UpdateIncomeSourceInput): Promise<IncomeSourceEntity>;
  delete(id: string): Promise<void>;
}
