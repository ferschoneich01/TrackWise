import type {
  CreateUserInput,
  IUserRepository,
  UpdateUserInput,
  UserRecord,
} from '../../../domain/repositories/user.repository.js';
import { type PrismaDbClient, mapUserRecord } from './prisma-mappers.js';

export class PrismaUserRepository implements IUserRepository {
  constructor(private readonly db: PrismaDbClient) {}

  public async findById(id: string): Promise<UserRecord | null> {
    const row = await this.db.user.findUnique({ where: { id } });
    return row ? mapUserRecord(row) : null;
  }

  public async findByEmail(email: string): Promise<UserRecord | null> {
    const row = await this.db.user.findUnique({ where: { email } });
    return row ? mapUserRecord(row) : null;
  }

  public async create(input: CreateUserInput): Promise<UserRecord> {
    const row = await this.db.user.create({
      data: {
        email: input.email,
        passwordHash: input.passwordHash,
        fullName: input.fullName,
        preferredCurrency: input.preferredCurrency,
        baseExchangeRate: input.baseExchangeRate,
      },
    });
    return mapUserRecord(row);
  }

  public async update(id: string, input: UpdateUserInput): Promise<UserRecord> {
    const row = await this.db.user.update({
      where: { id },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.preferredCurrency !== undefined
          ? { preferredCurrency: input.preferredCurrency }
          : {}),
        ...(input.baseExchangeRate !== undefined
          ? { baseExchangeRate: input.baseExchangeRate }
          : {}),
        ...(input.refreshTokenHash !== undefined
          ? { refreshTokenHash: input.refreshTokenHash }
          : {}),
      },
    });
    return mapUserRecord(row);
  }
}
