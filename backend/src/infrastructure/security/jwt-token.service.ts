import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type {
  ITokenServicePort,
  TokenPair,
  TokenPayload,
} from '../../application/ports/token-service.port.js';
import { UnauthorizedError } from '../../domain/errors/domain.error.js';

export interface JwtTokenConfig {
  accessSecret: string;
  refreshSecret: string;
  accessExpiresIn: string;
  refreshExpiresIn: string;
}

export class JwtTokenService implements ITokenServicePort {
  private readonly accessSecretBytes: Uint8Array;
  private readonly refreshSecretBytes: Uint8Array;

  constructor(private readonly config: JwtTokenConfig) {
    this.accessSecretBytes = new TextEncoder().encode(config.accessSecret);
    this.refreshSecretBytes = new TextEncoder().encode(config.refreshSecret);
  }

  public async generateTokenPair(userId: string, email: string): Promise<TokenPair> {
    const [accessToken, refreshToken] = await Promise.all([
      new SignJWT({ email, type: 'access' })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(userId)
        .setJti(randomUUID())
        .setIssuedAt()
        .setExpirationTime(this.config.accessExpiresIn)
        .sign(this.accessSecretBytes),
      new SignJWT({ email, type: 'refresh' })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(userId)
        .setJti(randomUUID())
        .setIssuedAt()
        .setExpirationTime(this.config.refreshExpiresIn)
        .sign(this.refreshSecretBytes),
    ]);

    return { accessToken, refreshToken };
  }

  public async verifyAccessToken(token: string): Promise<TokenPayload> {
    return this.verifyWithSecret(token, this.accessSecretBytes, 'access');
  }

  public async verifyRefreshToken(token: string): Promise<TokenPayload> {
    return this.verifyWithSecret(token, this.refreshSecretBytes, 'refresh');
  }

  /**
   * Uses SHA-256 hex digest rather than Bcrypt for high-entropy JWTs
   * so tokens longer than 72 bytes are never truncated.
   */
  public hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  public verifyTokenHash(token: string, expectedHash: string): boolean {
    const actualHash = this.hashToken(token);
    const actualBuf = Buffer.from(actualHash, 'hex');
    const expectedBuf = Buffer.from(expectedHash, 'hex');
    if (actualBuf.length !== expectedBuf.length) {
      return false;
    }
    return timingSafeEqual(actualBuf, expectedBuf);
  }

  private async verifyWithSecret(
    token: string,
    secret: Uint8Array,
    expectedType: 'access' | 'refresh',
  ): Promise<TokenPayload> {
    try {
      const { payload } = await jwtVerify(token, secret, {
        algorithms: ['HS256'],
      });

      const sub = payload.sub;
      const email = payload.email;
      const type = payload.type;

      if (
        typeof sub !== 'string' ||
        typeof email !== 'string' ||
        type !== expectedType
      ) {
        throw new UnauthorizedError('Invalid authentication token payload');
      }

      return { sub, email, type: expectedType };
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        throw error;
      }
      throw new UnauthorizedError('Invalid or expired authentication token');
    }
  }
}
