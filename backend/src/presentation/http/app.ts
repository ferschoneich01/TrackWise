import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import type { AIProvider } from '../../application/ports/ai-advisor.port.js';
import type { IGoogleTokenVerifierPort } from '../../application/ports/google-token-verifier.port.js';
import type { InboundEmailWebhookVerifierPort } from '../../application/ports/inbound-email-webhook.port.js';
import type { IPasswordHasherPort } from '../../application/ports/password-hasher.port.js';
import type { ITokenServicePort } from '../../application/ports/token-service.port.js';
import { AccountUseCases } from '../../application/use-cases/accounts/account.use-cases.js';
import { AiAdvisorUseCases } from '../../application/use-cases/ai/ai-advisor.use-cases.js';
import { AuthUseCases } from '../../application/use-cases/auth/auth.use-cases.js';
import { CategoryBudgetUseCases } from '../../application/use-cases/categories/category-budget.use-cases.js';
import { CreditCardUseCases } from '../../application/use-cases/credit-cards/credit-card.use-cases.js';
import { ExchangeRateUseCases } from '../../application/use-cases/exchange-rates/exchange-rate.use-cases.js';
import { CheckHealthUseCase } from '../../application/use-cases/health/check-health.use-case.js';
import { IncomeUseCases } from '../../application/use-cases/incomes/income.use-cases.js';
import { IngestionUseCases } from '../../application/use-cases/ingestion/ingestion.use-cases.js';
import { PurchaseSimulationUseCases } from '../../application/use-cases/simulations/purchase-simulation.use-cases.js';
import { TransactionUseCases } from '../../application/use-cases/transactions/transaction.use-cases.js';
import type { IHealthRepository } from '../../domain/repositories/health.repository.js';
import type { IUnitOfWork, TransactionalRepositories } from '../../domain/repositories/unit-of-work.js';
import { RuleBasedFallbackAIProvider } from '../../infrastructure/ai/gemini-advisor.adapter.js';
import type { EnvConfig } from '../../infrastructure/config/env.js';
import { HmacInboundEmailWebhookAdapter } from '../../infrastructure/ingestion/hmac-inbound-email.adapter.js';
import { GoogleTokenVerifierAdapter } from '../../infrastructure/security/google-token-verifier.adapter.js';
import { HealthController } from './controllers/health.controller.js';
import { createAuthGuard } from './middlewares/auth.guard.js';
import { buildCorsOptions } from './middlewares/cors-policy.js';
import { createErrorHandler } from './middlewares/error-handler.js';
import { registerAccountRoutes } from './routes/account.routes.js';
import { registerAiRoutes } from './routes/ai.routes.js';
import { registerAuthRoutes } from './routes/auth.routes.js';
import { registerCategoryAndBudgetRoutes } from './routes/category-budget.routes.js';
import { registerCreditCardRoutes } from './routes/credit-card.routes.js';
import { registerExchangeRateRoutes } from './routes/exchange-rate.routes.js';
import { registerHealthRoutes } from './routes/health.routes.js';
import { registerIncomeRoutes } from './routes/income.routes.js';
import { registerIngestionRoutes, registerWebhookRoutes } from './routes/ingestion.routes.js';
import { registerSimulationRoutes } from './routes/simulation.routes.js';
import { registerTransactionRoutes } from './routes/transaction.routes.js';

export interface CoreAppModules {
  unitOfWork: IUnitOfWork;
  repositories: TransactionalRepositories;
  passwordHasher: IPasswordHasherPort;
  tokenService: ITokenServicePort;
  aiProvider?: AIProvider;
  inboundEmailWebhookVerifier?: InboundEmailWebhookVerifierPort;
  googleTokenVerifier?: IGoogleTokenVerifierPort;
}

export interface AppDependencies {
  config: EnvConfig;
  healthRepository: IHealthRepository;
  core?: CoreAppModules;
  serviceVersion?: string;
}

export async function buildApp(deps: AppDependencies): Promise<FastifyInstance> {
  const { config, healthRepository, core, serviceVersion = '0.1.0' } = deps;

  const app = Fastify({
    logger:
      config.NODE_ENV === 'test'
        ? false
        : {
            level: config.LOG_LEVEL,
          },
    trustProxy: true,
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
  });

  await app.register(cors, buildCorsOptions(config.CORS_ORIGIN, config.NODE_ENV));

  await app.register(rateLimit, {
    max: config.RATE_LIMIT_MAX,
    timeWindow: config.RATE_LIMIT_WINDOW_MS,
  });

  await app.register(jwt, {
    secret: config.JWT_ACCESS_SECRET,
  });

  app.setErrorHandler(createErrorHandler(config.NODE_ENV));

  app.setNotFoundHandler((request, reply) => {
    void reply.status(404).send({
      error: {
        code: 'NOT_FOUND',
        message: `Route ${request.method} ${request.url} not found`,
      },
      requestId: request.id,
      timestamp: new Date().toISOString(),
    });
  });

  const checkHealthUseCase = new CheckHealthUseCase({
    healthRepository,
    serviceVersion,
    environment: config.NODE_ENV,
  });
  const healthController = new HealthController(checkHealthUseCase);
  registerHealthRoutes(app, healthController);

  let sharedAuthGuard: ReturnType<typeof createAuthGuard> | null = null;
  let sharedSimulationUseCases: PurchaseSimulationUseCases | null = null;
  let sharedAiUseCases: AiAdvisorUseCases | null = null;
  let sharedIngestionUseCases: IngestionUseCases | null = null;
  let sharedWebhookVerifier: InboundEmailWebhookVerifierPort | null = null;

  if (core) {
    const { repositories } = core;
    const aiProvider = core.aiProvider ?? new RuleBasedFallbackAIProvider();
    sharedWebhookVerifier =
      core.inboundEmailWebhookVerifier ??
      new HmacInboundEmailWebhookAdapter(config.INBOUND_EMAIL_WEBHOOK_SECRET);
    sharedAuthGuard = createAuthGuard(core.tokenService);

    sharedSimulationUseCases = new PurchaseSimulationUseCases(
      repositories.users,
      repositories.accounts,
      repositories.incomeSources,
      repositories.categories,
      repositories.transactions,
      repositories.installmentPlans,
    );

    sharedAiUseCases = new AiAdvisorUseCases(
      aiProvider,
      sharedSimulationUseCases,
      repositories.users,
      repositories.accounts,
      repositories.incomeSources,
      repositories.categories,
      repositories.transactions,
      repositories.installmentPlans,
    );

    sharedIngestionUseCases = new IngestionUseCases(
      aiProvider,
      repositories.users,
      repositories.accounts,
      repositories.categories,
      repositories.transactions,
    );

    // Register root-level simulator, AI, ingestion, and webhook endpoints
    registerSimulationRoutes(app, sharedSimulationUseCases, sharedAuthGuard);
    registerAiRoutes(app, sharedAiUseCases, sharedAuthGuard);
    registerIngestionRoutes(app, sharedIngestionUseCases, sharedAuthGuard);
    registerWebhookRoutes(app, sharedWebhookVerifier, sharedIngestionUseCases);
  }

  app.register(
    async (api) => {
      api.get('/', async () => ({
        name: 'TrackWise API',
        version: serviceVersion,
        status: 'ready',
      }));

      if (
        !core ||
        !sharedAuthGuard ||
        !sharedSimulationUseCases ||
        !sharedAiUseCases ||
        !sharedIngestionUseCases ||
        !sharedWebhookVerifier
      ) {
        return;
      }

      const { unitOfWork, repositories, passwordHasher, tokenService } = core;
      const googleTokenVerifier =
        core.googleTokenVerifier ?? new GoogleTokenVerifierAdapter(config.GOOGLE_CLIENT_IDS);

      const authUseCases = new AuthUseCases(
        unitOfWork,
        repositories.users,
        passwordHasher,
        tokenService,
        config.DEFAULT_PREFERRED_CURRENCY,
        config.DEFAULT_USD_TO_NIO_RATE,
        googleTokenVerifier,
      );

      const exchangeRateUseCases = new ExchangeRateUseCases(
        unitOfWork,
        repositories.users,
        repositories.exchangeRates,
      );

      const accountUseCases = new AccountUseCases(repositories.accounts, repositories.users);

      const creditCardUseCases = new CreditCardUseCases(
        unitOfWork,
        repositories.users,
        repositories.accounts,
        repositories.transactions,
        repositories.installmentPlans,
      );

      const incomeUseCases = new IncomeUseCases(
        repositories.incomeSources,
        repositories.accounts,
        repositories.users,
      );

      const categoryBudgetUseCases = new CategoryBudgetUseCases(
        repositories.categories,
        repositories.transactions,
        repositories.users,
      );

      const transactionUseCases = new TransactionUseCases(
        unitOfWork,
        repositories.transactions,
      );

      registerAuthRoutes(api, authUseCases, sharedAuthGuard);
      registerExchangeRateRoutes(api, exchangeRateUseCases, sharedAuthGuard);
      registerAccountRoutes(api, accountUseCases, sharedAuthGuard);
      registerCreditCardRoutes(api, creditCardUseCases, sharedAuthGuard);
      registerIncomeRoutes(api, incomeUseCases, sharedAuthGuard);
      registerCategoryAndBudgetRoutes(api, categoryBudgetUseCases, sharedAuthGuard);
      registerTransactionRoutes(api, transactionUseCases, sharedAuthGuard);
      registerSimulationRoutes(api, sharedSimulationUseCases, sharedAuthGuard);
      registerAiRoutes(api, sharedAiUseCases, sharedAuthGuard);
      registerIngestionRoutes(api, sharedIngestionUseCases, sharedAuthGuard);
      registerWebhookRoutes(api, sharedWebhookVerifier, sharedIngestionUseCases);
    },
    { prefix: '/api/v1' },
  );

  return app;
}
