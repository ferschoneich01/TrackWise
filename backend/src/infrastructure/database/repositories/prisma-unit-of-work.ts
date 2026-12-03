import type {
  IUnitOfWork,
  TransactionalRepositories,
} from '../../../domain/repositories/unit-of-work.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { PrismaAccountRepository } from './prisma-account.repository.js';
import { PrismaCategoryRepository } from './prisma-category.repository.js';
import { PrismaExchangeRateRepository } from './prisma-exchange-rate.repository.js';
import { PrismaIncomeSourceRepository } from './prisma-income-source.repository.js';
import { PrismaInstallmentPlanRepository } from './prisma-installment-plan.repository.js';
import type { PrismaDbClient } from './prisma-mappers.js';
import { PrismaTransactionRepository } from './prisma-transaction.repository.js';
import { PrismaUserRepository } from './prisma-user.repository.js';

export function createPrismaRepositories(db: PrismaDbClient): TransactionalRepositories {
  return {
    users: new PrismaUserRepository(db),
    exchangeRates: new PrismaExchangeRateRepository(db),
    accounts: new PrismaAccountRepository(db),
    incomeSources: new PrismaIncomeSourceRepository(db),
    categories: new PrismaCategoryRepository(db),
    installmentPlans: new PrismaInstallmentPlanRepository(db),
    transactions: new PrismaTransactionRepository(db),
  };
}

export class PrismaUnitOfWork implements IUnitOfWork {
  constructor(private readonly prisma: PrismaService) {}

  public async runInTransaction<T>(
    work: (repos: TransactionalRepositories) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      const repos = createPrismaRepositories(tx);
      return work(repos);
    });
  }
}
