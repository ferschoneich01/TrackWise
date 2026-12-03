import type { UserEntity } from '../entities/index.js';
import type { Currency } from '../enums/domain.enums.js';

export interface UserRecord extends UserEntity {
  passwordHash: string;
  refreshTokenHash: string | null;
}

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  fullName: string;
  preferredCurrency: Currency;
  baseExchangeRate: string;
}

export interface UpdateUserInput {
  fullName?: string;
  preferredCurrency?: Currency;
  baseExchangeRate?: string;
  refreshTokenHash?: string | null;
}

export function toPublicUser(record: UserRecord): UserEntity {
  const { passwordHash: _pw, refreshTokenHash: _rt, ...publicUser } = record;
  return publicUser;
}

export interface IUserRepository {
  findById(id: string): Promise<UserRecord | null>;
  findByEmail(email: string): Promise<UserRecord | null>;
  create(input: CreateUserInput): Promise<UserRecord>;
  update(id: string, input: UpdateUserInput): Promise<UserRecord>;
}
