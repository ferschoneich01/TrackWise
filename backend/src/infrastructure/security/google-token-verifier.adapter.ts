import { createRemoteJWKSet, jwtVerify } from 'jose';
import type {
  GoogleAuthCredentials,
  IGoogleTokenVerifierPort,
  VerifiedGoogleIdentity,
} from '../../application/ports/google-token-verifier.port.js';
import { UnauthorizedError, ValidationError } from '../../domain/errors/domain.error.js';

const GOOGLE_JWKS_URL = new URL('https://www.googleapis.com/oauth2/v3/certs');
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const GOOGLE_TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';

interface GoogleUserInfoPayload {
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
  given_name?: string;
  picture?: string;
}

interface GoogleTokenInfoPayload {
  aud?: string;
  azp?: string;
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
}

export class GoogleTokenVerifierAdapter implements IGoogleTokenVerifierPort {
  private readonly allowedClientIds: string[];
  private readonly jwks = createRemoteJWKSet(GOOGLE_JWKS_URL);

  constructor(rawClientIds: string) {
    this.allowedClientIds = rawClientIds
      .split(',')
      .map((id) => id.trim())
      .filter((id) => id.length > 0);
  }

  public async verify(credentials: GoogleAuthCredentials): Promise<VerifiedGoogleIdentity> {
    if (this.allowedClientIds.length === 0) {
      throw new ValidationError(
        'El inicio de sesión con Google aún no está configurado en el servidor (falta GOOGLE_CLIENT_IDS).',
      );
    }

    if (credentials.idToken) {
      return this.verifyIdToken(credentials.idToken);
    }

    if (credentials.accessToken) {
      return this.verifyAccessToken(credentials.accessToken);
    }

    throw new ValidationError('Se requiere idToken o accessToken de Google.');
  }

  private async verifyIdToken(idToken: string): Promise<VerifiedGoogleIdentity> {
    try {
      const { payload } = await jwtVerify(idToken, this.jwks, {
        issuer: GOOGLE_ISSUERS,
        audience: this.allowedClientIds,
      });

      const sub = typeof payload.sub === 'string' ? payload.sub : '';
      const email = typeof payload.email === 'string' ? payload.email : '';
      const emailVerified = payload.email_verified === true || payload.email_verified === 'true';
      const name =
        typeof payload.name === 'string' && payload.name.trim().length > 0
          ? payload.name.trim()
          : typeof payload.given_name === 'string' && payload.given_name.trim().length > 0
            ? payload.given_name.trim()
            : email.split('@')[0] || 'Usuario TrackWise';
      const avatarUrl = typeof payload.picture === 'string' ? payload.picture : null;

      if (!sub || !email) {
        throw new UnauthorizedError('El token de Google no contiene una identidad válida.');
      }

      return {
        googleSub: sub,
        email,
        emailVerified,
        fullName: name,
        avatarUrl,
      };
    } catch (error) {
      if (error instanceof UnauthorizedError || error instanceof ValidationError) {
        throw error;
      }
      throw new UnauthorizedError('Token de Google inválido o expirado.');
    }
  }

  private async verifyAccessToken(accessToken: string): Promise<VerifiedGoogleIdentity> {
    // 1. Validate audience via Google tokeninfo to prevent confused-deputy token reuse
    const tokenInfoRes = await fetch(
      `${GOOGLE_TOKENINFO_URL}?access_token=${encodeURIComponent(accessToken)}`,
    );
    if (!tokenInfoRes.ok) {
      throw new UnauthorizedError('Token de acceso de Google inválido o expirado.');
    }

    const tokenInfo = (await tokenInfoRes.json()) as GoogleTokenInfoPayload;
    const tokenAudience = tokenInfo.aud ?? tokenInfo.azp ?? '';
    if (!tokenAudience || !this.allowedClientIds.includes(tokenAudience)) {
      throw new UnauthorizedError('El token de Google no pertenece a esta aplicación.');
    }

    // 2. Fetch OpenID profile claims
    const userInfoRes = await fetch(GOOGLE_USERINFO_URL, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
    if (!userInfoRes.ok) {
      throw new UnauthorizedError('No se pudo obtener el perfil verificado de Google.');
    }

    const profile = (await userInfoRes.json()) as GoogleUserInfoPayload;
    const sub = profile.sub ?? tokenInfo.sub ?? '';
    const email = profile.email ?? tokenInfo.email ?? '';
    const emailVerified =
      profile.email_verified === true ||
      profile.email_verified === 'true' ||
      tokenInfo.email_verified === true ||
      tokenInfo.email_verified === 'true';

    if (!sub || !email) {
      throw new UnauthorizedError('El perfil de Google no incluye correo electrónico válido.');
    }

    const fullName =
      profile.name?.trim() ||
      profile.given_name?.trim() ||
      email.split('@')[0] ||
      'Usuario TrackWise';

    return {
      googleSub: sub,
      email,
      emailVerified,
      fullName,
      avatarUrl: profile.picture ?? null,
    };
  }
}
