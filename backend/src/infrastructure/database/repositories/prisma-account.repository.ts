import type { AccountEntity } from '../../../domain/entities/index.js';
import type {
  AccountFilters,
  CreateAccountInput,
  IAccountRepository,
  UpdateAccountInput,
} from '../../../domain/repositories/account.repository.js';
import { type PrismaDbClient, mapAccountEntity } from './prisma-mappers.js';

export class PrismaAccountRepository implements IAccountRepository {
  constructor(private readonly db: PrismaDbClient) {}

  public async findById(id: string): Promise<AccountEntity | null> {
    const row = await this.db.account.findUnique({ where: { id } });
    return row ? mapAccountEntity(row) : null;
  }

  public async findAllByUser(
    userId: string,
    filters?: AccountFilters,
  ): Promise<AccountEntity[]> {
    const rows = await this.db.account.findMany({
      where: {
        userId,
        ...(filters?.type ? { type: filters.type } : {}),
        ...(filters?.includeArchived ? {} : { isArchived: false }),
      },
      orderBy: [{ createdAt: 'asc' }],
    });
    return rows.map(mapAccountEntity);
  }

  public async create(input: CreateAccountInput): Promise<AccountEntity> {
    const row = await this.db.account.create({
      data: {
        userId: input.userId,
        name: input.name,
        institution: input.institution ?? null,
        type: input.type,
        currency: input.currency,
        balance: input.balance,
        creditLimit: input.creditLimit ?? null,
        cutOffDay: input.cutOffDay ?? null,
        paymentDueDay: input.paymentDueDay ?? null,
        interestRate: input.interestRate ?? null,
        minimumPaymentPct: input.minimumPaymentPct ?? null,
        color: input.color ?? null,
        icon: input.icon ?? null,
      },
    });
    return mapAccountEntity(row);
  }

  public async update(id: string, input: UpdateAccountInput): Promise<AccountEntity> {
    const row = await this.db.account.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.institution !== undefined ? { institution: input.institution } : {}),
        ...(input.balance !== undefined ? { balance: input.balance } : {}),
        ...(input.creditLimit !== undefined ? { creditLimit: input.creditLimit } : {}),
        ...(input.cutOffDay !== undefined ? { cutOffDay: input.cutOffDay } : {}),
        ...(input.paymentDueDay !== undefined ? { paymentDueDay: input.paymentDueDay } : {}),
        ...(input.interestRate !== undefined ? { interestRate: input.interestRate } : {}),
        ...(input.minimumPaymentPct !== undefined
          ? { minimumPaymentPct: input.minimumPaymentPct }
          : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(input.isArchived !== undefined ? { isArchived: input.isArchived } : {}),
      },
    });
    return mapAccountEntity(row);
  }

  public async delete(id: string): Promise<void> {
    await this.db.account.delete({ where: { id } });
  }
}
