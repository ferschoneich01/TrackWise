import { describe, expect, it } from 'vitest';
import type {
  GoogleAuthCredentials,
  IGoogleTokenVerifierPort,
  VerifiedGoogleIdentity,
} from '../src/application/ports/google-token-verifier.port.js';
import { UnauthorizedError } from '../src/domain/errors/domain.error.js';
import { loadEnv } from '../src/infrastructure/config/env.js';
import { BcryptPasswordHasher } from '../src/infrastructure/security/bcrypt-password-hasher.js';
import { JwtTokenService } from '../src/infrastructure/security/jwt-token.service.js';
import { buildApp } from '../src/presentation/http/app.js';
import { createInMemoryCoreDeps } from './helpers/in-memory-repositories.js';

function createStubGoogleVerifier(
  handler: (credentials: GoogleAuthCredentials) => Promise<VerifiedGoogleIdentity>,
): IGoogleTokenVerifierPort {
  return {
    verify: handler,
  };
}

async function createGoogleTestApp(verifier: IGoogleTokenVerifierPort) {
  const config = loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://trackwise:trackwise_secret@localhost:5432/trackwise_db?schema=public',
    JWT_ACCESS_SECRET: 'test-access-secret-at-least-16-chars',
    JWT_REFRESH_SECRET: 'test-refresh-secret-at-least-16-chars',
  });

  const { repositories, unitOfWork } = createInMemoryCoreDeps();
  const passwordHasher = new BcryptPasswordHasher(4);
  const tokenService = new JwtTokenService({
    accessSecret: config.JWT_ACCESS_SECRET,
    refreshSecret: config.JWT_REFRESH_SECRET,
    accessExpiresIn: '15m',
    refreshExpiresIn: '7d',
  });

  const app = await buildApp({
    config,
    healthRepository: {
      async checkDatabase() {
        return { connected: true, latencyMs: 1.0 };
      },
    },
    core: {
      unitOfWork,
      repositories,
      passwordHasher,
      tokenService,
      googleTokenVerifier: verifier,
    },
  });

  return { app };
}

describe('Google OAuth Registration & Login (POST /api/v1/auth/google)', () => {
  it('registers a new user with Google, seeds default categories, and logs in on second attempt', async () => {
    const verifier = createStubGoogleVerifier(async (creds) => {
      if (creds.idToken !== 'valid-google-id-token-12345') {
        throw new UnauthorizedError('Invalid Google token');
      }
      return {
        googleSub: 'google-sub-001',
        email: 'Sofia.Lopez@gmail.com',
        emailVerified: true,
        fullName: 'Sofía López',
        avatarUrl: 'https://lh3.googleusercontent.com/a/avatar',
      };
    });

    const { app } = await createGoogleTestApp(verifier);

    // 1. First Google auth creates the account (201 Created)
    const firstRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: {
        idToken: 'valid-google-id-token-12345',
        preferredCurrency: 'NIO',
      },
    });

    expect(firstRes.statusCode).toBe(201);
    const firstBody = firstRes.json();
    expect(firstBody.isNewUser).toBe(true);
    expect(firstBody.user.email).toBe('sofia.lopez@gmail.com');
    expect(firstBody.user.fullName).toBe('Sofía López');
    expect(firstBody.user.preferredCurrency).toBe('NIO');
    expect(firstBody.tokens.accessToken).toBeTruthy();
    expect(firstBody.tokens.refreshToken).toBeTruthy();

    // Default categories should have been seeded for the Google-registered user
    const categoriesRes = await app.inject({
      method: 'GET',
      url: '/api/v1/categories',
      headers: {
        authorization: `Bearer ${firstBody.tokens.accessToken}`,
      },
    });
    expect(categoriesRes.statusCode).toBe(200);
    expect(categoriesRes.json().categories.length).toBeGreaterThanOrEqual(7);

    // 2. Second Google auth logs into the existing account (200 OK)
    const secondRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: {
        idToken: 'valid-google-id-token-12345',
      },
    });

    expect(secondRes.statusCode).toBe(200);
    const secondBody = secondRes.json();
    expect(secondBody.isNewUser).toBe(false);
    expect(secondBody.user.id).toBe(firstBody.user.id);
    expect(secondBody.tokens.accessToken).toBeTruthy();
  });

  it('rejects unverified Google email accounts with 401', async () => {
    const verifier = createStubGoogleVerifier(async () => ({
      googleSub: 'google-sub-unverified',
      email: 'unverified@gmail.com',
      emailVerified: false,
      fullName: 'Unverified User',
      avatarUrl: null,
    }));

    const { app } = await createGoogleTestApp(verifier);
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'some-valid-length-token-12345' },
    });

    expect(res.statusCode).toBe(401);
  });

  it('rejects invalid Google tokens with 401 and empty payloads with 400', async () => {
    const verifier = createStubGoogleVerifier(async () => {
      throw new UnauthorizedError('Token de Google inválido o expirado.');
    });

    const { app } = await createGoogleTestApp(verifier);

    const emptyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: {},
    });
    expect(emptyRes.statusCode).toBe(400);

    const invalidRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'bad-token-value-12345' },
    });
    expect(invalidRes.statusCode).toBe(401);
  });
});
