import type { AccountEntity } from '../entities/index.js';
import type { AccountType, Currency } from '../enums/domain.enums.js';

export interface CreateAccountInput {
  userId: string;
  name: string;
  institution?: string | null;
  type: AccountType;
  currency: Currency;
  balance: string;
  creditLimit?: string | null;
  cutOffDay?: number | null;
  paymentDueDay?: number | null;
  interestRate?: string | null;
  minimumPaymentPct?: string | null;
  color?: string | null;
  icon?: string | null;
}

export interface UpdateAccountInput {
  name?: string;
  institution?: string | null;
  balance?: string;
  creditLimit?: string | null;
  cutOffDay?: number | null;
  paymentDueDay?: number | null;
  interestRate?: string | null;
  minimumPaymentPct?: string | null;
  color?: string | null;
  icon?: string | null;
  isArchived?: boolean;
}

export interface AccountFilters {
  type?: AccountType;
  includeArchived?: boolean;
}

export interface IAccountRepository {
  findById(id: string): Promise<AccountEntity | null>;
  findAllByUser(userId: string, filters?: AccountFilters): Promise<AccountEntity[]>;
  create(input: CreateAccountInput): Promise<AccountEntity>;
  update(id: string, input: UpdateAccountInput): Promise<AccountEntity>;
  delete(id: string): Promise<void>;
}
