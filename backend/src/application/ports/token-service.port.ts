export interface TokenPayload {
  sub: string;
  email: string;
  type: 'access' | 'refresh';
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface ITokenServicePort {
  generateTokenPair(userId: string, email: string): Promise<TokenPair>;
  verifyAccessToken(token: string): Promise<TokenPayload>;
  verifyRefreshToken(token: string): Promise<TokenPayload>;
  hashToken(token: string): string;
  verifyTokenHash(token: string, expectedHash: string): boolean;
}
