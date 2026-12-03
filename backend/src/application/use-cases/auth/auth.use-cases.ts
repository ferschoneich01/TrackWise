import { randomBytes } from 'node:crypto';
import type { UserEntity } from '../../../domain/entities/index.js';
import type { Currency } from '../../../domain/enums/domain.enums.js';
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../../domain/errors/domain.error.js';
import type { IUnitOfWork } from '../../../domain/repositories/unit-of-work.js';
import { type IUserRepository, toPublicUser } from '../../../domain/repositories/user.repository.js';
import { CurrencyConverterService } from '../../../domain/services/currency-converter.service.js';
import type {
  GoogleAuthCredentials,
  IGoogleTokenVerifierPort,
} from '../../ports/google-token-verifier.port.js';
import type { IPasswordHasherPort } from '../../ports/password-hasher.port.js';
import type { ITokenServicePort, TokenPair } from '../../ports/token-service.port.js';

export interface AuthSessionResult {
  user: UserEntity;
  tokens: TokenPair;
}

export interface GoogleAuthSessionResult extends AuthSessionResult {
  isNewUser: boolean;
}

export interface GoogleAuthInput extends GoogleAuthCredentials {
  preferredCurrency?: Currency;
  baseExchangeRate?: string;
}

export interface RegisterInput {
  email: string;
  password: string;
  fullName: string;
  preferredCurrency?: Currency;
  baseExchangeRate?: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface UpdateProfileInput {
  fullName?: string;
  preferredCurrency?: Currency;
  baseExchangeRate?: string;
}

const DEFAULT_CATEGORIES: Array<{
  name: string;
  type: 'INCOME' | 'EXPENSE' | 'DEBT' | 'TRANSFER';
  icon: string;
  color: string;
}> = [
  { name: 'Comida', type: 'EXPENSE', icon: 'utensils', color: '#F97316' },
  { name: 'Mascotas', type: 'EXPENSE', icon: 'paw-print', color: '#14B8A6' },
  { name: 'Transporte', type: 'EXPENSE', icon: 'car', color: '#3B82F6' },
  { name: 'Hogar', type: 'EXPENSE', icon: 'home', color: '#8B5CF6' },
  { name: 'Salud', type: 'EXPENSE', icon: 'heart-pulse', color: '#EF4444' },
  { name: 'Deudas', type: 'DEBT', icon: 'credit-card', color: '#EC4899' },
  { name: 'Salario', type: 'INCOME', icon: 'wallet', color: '#10B981' },
];

export class AuthUseCases {
  constructor(
    private readonly unitOfWork: IUnitOfWork,
    private readonly userRepository: IUserRepository,
    private readonly passwordHasher: IPasswordHasherPort,
    private readonly tokenService: ITokenServicePort,
    private readonly defaultPreferredCurrency: Currency,
    private readonly defaultUsdToNioRate: string,
    private readonly googleTokenVerifier?: IGoogleTokenVerifierPort,
  ) {}

  public async register(input: RegisterInput): Promise<AuthSessionResult> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = await this.userRepository.findByEmail(normalizedEmail);
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const passwordHash = await this.passwordHasher.hash(input.password);
    const preferredCurrency = input.preferredCurrency ?? this.defaultPreferredCurrency;
    const baseExchangeRate = CurrencyConverterService.formatRate(
      input.baseExchangeRate ?? this.defaultUsdToNioRate,
    );

    const createdUser = await this.unitOfWork.runInTransaction(async (repos) => {
      const user = await repos.users.create({
        email: normalizedEmail,
        passwordHash,
        fullName: input.fullName.trim(),
        preferredCurrency,
        baseExchangeRate,
      });

      await repos.exchangeRates.create({
        userId: user.id,
        baseCurrency: 'USD',
        targetCurrency: 'NIO',
        rate: baseExchangeRate,
        source: 'MANUAL',
      });

      await repos.categories.createManySystemOrUser(
        DEFAULT_CATEGORIES.map((cat) => ({
          userId: user.id,
          name: cat.name,
          type: cat.type,
          icon: cat.icon,
          color: cat.color,
        })),
      );

      return user;
    });

    const tokens = await this.tokenService.generateTokenPair(createdUser.id, createdUser.email);
    const updatedUser = await this.userRepository.update(createdUser.id, {
      refreshTokenHash: this.tokenService.hashToken(tokens.refreshToken),
    });

    return {
      user: toPublicUser(updatedUser),
      tokens,
    };
  }

  public async login(input: LoginInput): Promise<AuthSessionResult> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    if (!user || !user.isActive) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const isValidPassword = await this.passwordHasher.verify(input.password, user.passwordHash);
    if (!isValidPassword) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const tokens = await this.tokenService.generateTokenPair(user.id, user.email);
    const updatedUser = await this.userRepository.update(user.id, {
      refreshTokenHash: this.tokenService.hashToken(tokens.refreshToken),
    });

    return {
      user: toPublicUser(updatedUser),
      tokens,
    };
  }

  public async authenticateWithGoogle(input: GoogleAuthInput): Promise<GoogleAuthSessionResult> {
    if (!this.googleTokenVerifier) {
      throw new ValidationError('El inicio de sesión con Google no está habilitado en el servidor.');
    }

    const identity = await this.googleTokenVerifier.verify({
      ...(input.idToken ? { idToken: input.idToken } : {}),
      ...(input.accessToken ? { accessToken: input.accessToken } : {}),
    });

    if (!identity.emailVerified) {
      throw new UnauthorizedError('Tu cuenta de Google debe tener el correo verificado.');
    }

    const normalizedEmail = identity.email.trim().toLowerCase();
    const existing = await this.userRepository.findByEmail(normalizedEmail);

    if (existing) {
      if (!existing.isActive) {
        throw new UnauthorizedError('Esta cuenta se encuentra desactivada.');
      }

      const tokens = await this.tokenService.generateTokenPair(existing.id, existing.email);
      const updatedUser = await this.userRepository.update(existing.id, {
        refreshTokenHash: this.tokenService.hashToken(tokens.refreshToken),
      });

      return {
        user: toPublicUser(updatedUser),
        tokens,
        isNewUser: false,
      };
    }

    // Generate high-entropy random secret for OAuth-provisioned account so password login is impossible
    const oauthPasswordHash = await this.passwordHasher.hash(randomBytes(32).toString('hex'));
    const preferredCurrency = input.preferredCurrency ?? this.defaultPreferredCurrency;
    const baseExchangeRate = CurrencyConverterService.formatRate(
      input.baseExchangeRate ?? this.defaultUsdToNioRate,
    );

    const createdUser = await this.unitOfWork.runInTransaction(async (repos) => {
      const user = await repos.users.create({
        email: normalizedEmail,
        passwordHash: oauthPasswordHash,
        fullName: identity.fullName.trim().slice(0, 120),
        preferredCurrency,
        baseExchangeRate,
      });

      await repos.exchangeRates.create({
        userId: user.id,
        baseCurrency: 'USD',
        targetCurrency: 'NIO',
        rate: baseExchangeRate,
        source: 'MANUAL',
      });

      await repos.categories.createManySystemOrUser(
        DEFAULT_CATEGORIES.map((cat) => ({
          userId: user.id,
          name: cat.name,
          type: cat.type,
          icon: cat.icon,
          color: cat.color,
        })),
      );

      return user;
    });

    const tokens = await this.tokenService.generateTokenPair(createdUser.id, createdUser.email);
    const updatedUser = await this.userRepository.update(createdUser.id, {
      refreshTokenHash: this.tokenService.hashToken(tokens.refreshToken),
    });

    return {
      user: toPublicUser(updatedUser),
      tokens,
      isNewUser: true,
    };
  }

  public async refresh(refreshToken: string): Promise<AuthSessionResult> {
    const payload = await this.tokenService.verifyRefreshToken(refreshToken);
    const user = await this.userRepository.findById(payload.sub);

    if (!user || !user.isActive || !user.refreshTokenHash) {
      throw new UnauthorizedError('Refresh session is no longer valid');
    }

    const matchesStoredHash = this.tokenService.verifyTokenHash(refreshToken, user.refreshTokenHash);
    if (!matchesStoredHash) {
      // Revoke session on refresh token reuse detection
      await this.userRepository.update(user.id, { refreshTokenHash: null });
      throw new UnauthorizedError('Refresh token has been revoked or rotated');
    }

    const tokens = await this.tokenService.generateTokenPair(user.id, user.email);
    const updatedUser = await this.userRepository.update(user.id, {
      refreshTokenHash: this.tokenService.hashToken(tokens.refreshToken),
    });

    return {
      user: toPublicUser(updatedUser),
      tokens,
    };
  }

  public async logout(userId: string): Promise<void> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }
    await this.userRepository.update(userId, { refreshTokenHash: null });
  }

  public async getMe(userId: string): Promise<UserEntity> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }
    return toPublicUser(user);
  }

  public async updateProfile(userId: string, input: UpdateProfileInput): Promise<UserEntity> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const formattedRate =
      input.baseExchangeRate !== undefined
        ? CurrencyConverterService.formatRate(input.baseExchangeRate)
        : undefined;

    const updated = await this.unitOfWork.runInTransaction(async (repos) => {
      const nextUser = await repos.users.update(userId, {
        ...(input.fullName !== undefined ? { fullName: input.fullName.trim() } : {}),
        ...(input.preferredCurrency !== undefined
          ? { preferredCurrency: input.preferredCurrency }
          : {}),
        ...(formattedRate !== undefined ? { baseExchangeRate: formattedRate } : {}),
      });

      if (formattedRate !== undefined) {
        await repos.exchangeRates.create({
          userId,
          baseCurrency: 'USD',
          targetCurrency: 'NIO',
          rate: formattedRate,
          source: 'MANUAL',
        });
      }

      return nextUser;
    });

    return toPublicUser(updated);
  }
}
