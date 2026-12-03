import type { FastifyRequest, preHandlerHookHandler } from 'fastify';
import type { ITokenServicePort } from '../../../application/ports/token-service.port.js';
import { UnauthorizedError } from '../../../domain/errors/domain.error.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthenticatedUser;
  }
}

export function createAuthGuard(tokenService: ITokenServicePort): preHandlerHookHandler {
  return async (request: FastifyRequest): Promise<void> => {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Missing or malformed Authorization Bearer token');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedError('Missing Bearer token');
    }

    const payload = await tokenService.verifyAccessToken(token);
    request.authUser = {
      id: payload.sub,
      email: payload.email,
    };
  };
}

export function getAuthenticatedUser(request: FastifyRequest): AuthenticatedUser {
  if (!request.authUser) {
    throw new UnauthorizedError('Authentication required');
  }
  return request.authUser;
}
