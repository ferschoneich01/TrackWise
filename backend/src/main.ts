import {
  GeminiAIProvider,
  RuleBasedFallbackAIProvider,
} from './infrastructure/ai/gemini-advisor.adapter.js';
import { env } from './infrastructure/config/env.js';
import { PrismaService } from './infrastructure/database/prisma/prisma.service.js';
import { PrismaHealthRepository } from './infrastructure/database/repositories/prisma-health.repository.js';
import {
  PrismaUnitOfWork,
  createPrismaRepositories,
} from './infrastructure/database/repositories/prisma-unit-of-work.js';
import { HmacInboundEmailWebhookAdapter } from './infrastructure/ingestion/hmac-inbound-email.adapter.js';
import { BcryptPasswordHasher } from './infrastructure/security/bcrypt-password-hasher.js';
import { GoogleTokenVerifierAdapter } from './infrastructure/security/google-token-verifier.adapter.js';
import { JwtTokenService } from './infrastructure/security/jwt-token.service.js';
import { buildApp } from './presentation/http/app.js';

async function bootstrap(): Promise<void> {
  const prisma = new PrismaService(env.DATABASE_URL);
  const healthRepository = new PrismaHealthRepository(prisma);
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repositories = createPrismaRepositories(prisma);
  const passwordHasher = new BcryptPasswordHasher(10);
  const tokenService = new JwtTokenService({
    accessSecret: env.JWT_ACCESS_SECRET,
    refreshSecret: env.JWT_REFRESH_SECRET,
    accessExpiresIn: env.JWT_ACCESS_EXPIRES_IN,
    refreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN,
  });

  const aiProvider =
    env.GEMINI_API_KEY || env.NODE_ENV === 'production'
      ? new GeminiAIProvider({
          apiKey: env.GEMINI_API_KEY,
          model: env.GEMINI_MODEL,
        })
      : new RuleBasedFallbackAIProvider();

  const inboundEmailWebhookVerifier = new HmacInboundEmailWebhookAdapter(
    env.INBOUND_EMAIL_WEBHOOK_SECRET,
  );
  const googleTokenVerifier = new GoogleTokenVerifierAdapter(env.GOOGLE_CLIENT_IDS);

  const app = await buildApp({
    config: env,
    healthRepository,
    core: {
      unitOfWork,
      repositories,
      passwordHasher,
      tokenService,
      aiProvider,
      inboundEmailWebhookVerifier,
      googleTokenVerifier,
    },
    serviceVersion: '0.1.0',
  });

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'Received shutdown signal, closing server gracefully...');
    try {
      await app.close();
      await prisma.disconnect();
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, 'Error during graceful shutdown');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  try {
    await prisma.connect();
    await app.listen({
      host: env.HOST,
      port: env.PORT,
    });
  } catch (error) {
    app.log.error({ err: error }, 'Failed to start TrackWise backend');
    await prisma.disconnect().catch(() => undefined);
    process.exit(1);
  }
}

void bootstrap();
