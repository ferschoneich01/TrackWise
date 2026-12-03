import type { IAccountRepository } from './account.repository.js';
import type { ICategoryRepository } from './category.repository.js';
import type { IExchangeRateRepository } from './exchange-rate.repository.js';
import type { IIncomeSourceRepository } from './income-source.repository.js';
import type { IInstallmentPlanRepository } from './installment-plan.repository.js';
import type { ITransactionRepository } from './transaction.repository.js';
import type { IUserRepository } from './user.repository.js';

export interface TransactionalRepositories {
  users: IUserRepository;
  exchangeRates: IExchangeRateRepository;
  accounts: IAccountRepository;
  incomeSources: IIncomeSourceRepository;
  categories: ICategoryRepository;
  installmentPlans: IInstallmentPlanRepository;
  transactions: ITransactionRepository;
}

export interface IUnitOfWork {
  runInTransaction<T>(work: (repos: TransactionalRepositories) => Promise<T>): Promise<T>;
}
