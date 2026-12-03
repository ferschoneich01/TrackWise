import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AuthUseCases } from '../../../application/use-cases/auth/auth.use-cases.js';
import { getAuthenticatedUser } from '../middlewares/auth.guard.js';
import {
  googleAuthSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  updateProfileSchema,
} from '../schemas/auth.schemas.js';

export function registerAuthRoutes(
  app: FastifyInstance,
  useCases: AuthUseCases,
  authGuard: preHandlerHookHandler,
): void {
  app.post('/auth/register', async (request, reply) => {
    const body = registerSchema.parse(request.body);
    const session = await useCases.register(body);
    return reply.status(201).send(session);
  });

  app.post('/auth/login', async (request, reply) => {
    const body = loginSchema.parse(request.body);
    const session = await useCases.login(body);
    return reply.status(200).send(session);
  });

  app.post('/auth/google', async (request, reply) => {
    const body = googleAuthSchema.parse(request.body);
    const session = await useCases.authenticateWithGoogle(body);
    return reply.status(session.isNewUser ? 201 : 200).send(session);
  });

  app.post('/auth/refresh', async (request, reply) => {
    const body = refreshTokenSchema.parse(request.body);
    const session = await useCases.refresh(body.refreshToken);
    return reply.status(200).send(session);
  });

  app.post('/auth/logout', { preHandler: [authGuard] }, async (request, reply) => {
    const authUser = getAuthenticatedUser(request);
    await useCases.logout(authUser.id);
    return reply.status(200).send({ success: true });
  });

  app.get('/auth/me', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const user = await useCases.getMe(authUser.id);
    return { user };
  });

  app.get('/users/me', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const user = await useCases.getMe(authUser.id);
    return { user };
  });

  app.patch('/users/me', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const body = updateProfileSchema.parse(request.body);
    const user = await useCases.updateProfile(authUser.id, body);
    return { user };
  });
}
