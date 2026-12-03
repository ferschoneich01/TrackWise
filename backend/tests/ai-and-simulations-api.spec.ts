import { describe, expect, it } from 'vitest';
import type { AIProvider } from '../src/application/ports/ai-advisor.port.js';
import { ExternalServiceError } from '../src/domain/errors/domain.error.js';
import { GeminiAIProvider } from '../src/infrastructure/ai/gemini-advisor.adapter.js';
import { loadEnv } from '../src/infrastructure/config/env.js';
import { BcryptPasswordHasher } from '../src/infrastructure/security/bcrypt-password-hasher.js';
import { JwtTokenService } from '../src/infrastructure/security/jwt-token.service.js';
import { buildApp } from '../src/presentation/http/app.js';
import { createInMemoryCoreDeps } from './helpers/in-memory-repositories.js';

async function createAiTestApp(aiProvider?: AIProvider) {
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
      ...(aiProvider ? { aiProvider } : {}),
    },
  });

  return { app, repositories };
}

describe('GeminiAIProvider (Structured Outputs & Validation)', () => {
  it('calls Gemini API with x-goog-api-key header, responseSchema, and validates strict JSON', async () => {
    const capturedCalls: Array<{ url: string; init: RequestInit }> = [];

    const mockFetch: typeof fetch = async (input, init) => {
      capturedCalls.push({ url: String(input), init: init ?? {} });
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      verdict: 'WAIT_NEXT_PAYCHECK',
                      headline: 'Conviene esperar a tu quincena del 15',
                      empatheticAnalysis:
                        'Tienes margen para hacer la compra, pero diferirla a la quincena evita presionar tu liquidez.',
                      recommendedOption: 'Esperar 5 días y pagar de contado sin intereses.',
                      pros: ['Cero intereses', 'Conservas tu fondo de emergencia'],
                      risks: ['Impacto temporal del 45% en tu flujo mensual'],
                      actionItems: ['Apartar C$ 3,000 en la quincena del 15'],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const provider = new GeminiAIProvider({
      apiKey: 'fake-gemini-key-123',
      model: 'gemini-2.5-flash',
      fetchFn: mockFetch,
    });

    const advice = await provider.generatePurchaseAdvice({
      currency: 'NIO',
      purchaseAmount: '6000.00',
      paymentMethod: 'CASH',
      installmentsCount: 1,
      monthlyInterestRate: '0.00',
      monthlyInstallment: '6000.00',
      totalPayable: '6000.00',
      totalInterest: '0.00',
      initialLiquidBalance: '15000.00',
      committedIncomePercentage: '45.00',
      debtToIncomePercentage: '10.00',
      riskLevel: 'LOW',
      hasLiquidityDeficit: false,
      exceedsCreditLimit: false,
      daysUntilNextPaycheck: 5,
      month0NetCashflow: '12000.00',
      month0EndingBalance: '21000.00',
      lowestProjectedBalance6Months: '21000.00',
      sanitizedDescription: 'Televisor',
    });

    expect(advice.verdict).toBe('WAIT_NEXT_PAYCHECK');
    expect(capturedCalls).toHaveLength(1);
    const call = capturedCalls[0]!;
    expect(call.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    );
    expect(call.url).not.toContain('fake-gemini-key-123');
    expect((call.init.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'fake-gemini-key-123',
    );

    const parsedRequest = JSON.parse(String(call.init.body));
    expect(parsedRequest.generationConfig.responseMimeType).toBe('application/json');
    expect(parsedRequest.generationConfig.responseSchema).toBeDefined();
  });

  it('rejects malformed or schema-invalid JSON from Gemini with ExternalServiceError', async () => {
    const badFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ verdict: 'INVALID_ENUM' }) }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    const provider = new GeminiAIProvider({
      apiKey: 'fake-gemini-key-123',
      model: 'gemini-2.5-flash',
      fetchFn: badFetch,
    });

    await expect(
      provider.generatePurchaseAdvice({
        currency: 'NIO',
        purchaseAmount: '1000.00',
        paymentMethod: 'CASH',
        installmentsCount: 1,
        monthlyInterestRate: '0.00',
        monthlyInstallment: '1000.00',
        totalPayable: '1000.00',
        totalInterest: '0.00',
        initialLiquidBalance: '5000.00',
        committedIncomePercentage: '30.00',
        debtToIncomePercentage: '0.00',
        riskLevel: 'LOW',
        hasLiquidityDeficit: false,
        exceedsCreditLimit: false,
        daysUntilNextPaycheck: 3,
        month0NetCashflow: '4000.00',
        month0EndingBalance: '9000.00',
        lowestProjectedBalance6Months: '9000.00',
      }),
    ).rejects.toBeInstanceOf(ExternalServiceError);
  });
});

describe('Simulation & AI Advisor HTTP Endpoints (Zero DB Mutation & Zero PII Leakage)', () => {
  it('requires authentication for /simulations/purchase, /ai/financial-advice, and /ai/debt-plan', async () => {
    const { app } = await createAiTestApp();

    const sim = await app.inject({ method: 'POST', url: '/simulations/purchase', payload: {} });
    const advice = await app.inject({ method: 'POST', url: '/ai/financial-advice', payload: {} });
    const debt = await app.inject({ method: 'POST', url: '/ai/debt-plan', payload: {} });

    expect(sim.statusCode).toBe(401);
    expect(advice.statusCode).toBe(401);
    expect(debt.statusCode).toBe(401);

    await app.close();
  });

  it('simulates a purchase read-only, strips all PII before calling LLM, and maps debt aliases back in responses', async () => {
    const outboundPromptBodies: string[] = [];

    const spyFetch: typeof fetch = async (_input, init) => {
      const bodyStr = String(init?.body ?? '');
      outboundPromptBodies.push(bodyStr);

      if (bodyStr.includes('avalancheSummary')) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        recommendedStrategy: 'AVALANCHE',
                        headline: 'Prioriza DEBT_2 para ahorrar intereses',
                        empatheticGuidance:
                          'Mantén pagos mínimos puntuales y dirige tu excedente quincenal a DEBT_2.',
                        paycheckActionPlan: [
                          'En la primera quincena abona el mínimo a DEBT_1 y el refuerzo a DEBT_2.',
                        ],
                        prioritySteps: [
                          {
                            debtAlias: 'DEBT_2',
                            rationale: 'Tiene la tasa de interés anual más alta (45%).',
                          },
                          {
                            debtAlias: 'DEBT_1',
                            rationale: 'Mantén su pago mínimo hasta liquidar DEBT_2.',
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      verdict: 'USE_INSTALLMENTS',
                      headline: 'Puedes diferirlo a 6 cuotas Tasa 0',
                      empatheticAnalysis:
                        'Tu flujo proyectado de los próximos 6 meses se mantiene positivo.',
                      recommendedOption: 'Usa 6 cuotas sin intereses para proteger tu efectivo.',
                      pros: ['Mantiene colchón de liquidez'],
                      risks: ['Compromete parte de tu cupo de tarjeta'],
                      actionItems: ['Paga la cuota mensual puntual antes del corte'],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const geminiProvider = new GeminiAIProvider({
      apiKey: 'test-key-xyz',
      model: 'gemini-2.5-flash',
      fetchFn: spyFetch,
    });

    const { app, repositories } = await createAiTestApp(geminiProvider);

    // Register user with recognizable PII
    const regRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'lucia.chamorro@correo.ni',
        password: 'SuperPassword123!',
        fullName: 'Lucía Chamorro',
        preferredCurrency: 'NIO',
        baseExchangeRate: '36.6243',
      },
    });
    const authHeaders = {
      authorization: `Bearer ${regRes.json().tokens.accessToken as string}`,
    };

    // Create debit account + 2 credit cards with sensitive names/numbers
    const debitRes = await app.inject({
      method: 'POST',
      url: '/api/v1/accounts',
      headers: authHeaders,
      payload: {
        name: 'Cuenta LAFISE 100200300',
        type: 'BANK_ACCOUNT',
        currency: 'NIO',
        balance: '18000.00',
      },
    });
    const debitId = debitRes.json().account.id as string;

    const card1Res = await app.inject({
      method: 'POST',
      url: '/api/v1/accounts',
      headers: authHeaders,
      payload: {
        name: 'Tarjeta Tienda 1122-3344',
        type: 'CREDIT_CARD',
        currency: 'NIO',
        balance: '3500.00',
        creditLimit: '15000.00',
        cutOffDay: 10,
        paymentDueDay: 25,
        interestRate: '24.00',
        minimumPaymentPct: '5.00',
      },
    });
    const card1Id = card1Res.json().account.id as string;

    const card2Res = await app.inject({
      method: 'POST',
      url: '/api/v1/accounts',
      headers: authHeaders,
      payload: {
        name: 'Visa BAC 4532-7788-9900-1122',
        type: 'CREDIT_CARD',
        currency: 'NIO',
        balance: '12000.00',
        creditLimit: '30000.00',
        cutOffDay: 15,
        paymentDueDay: 28,
        interestRate: '45.00',
        minimumPaymentPct: '5.00',
      },
    });
    const card2Id = card2Res.json().account.id as string;

    // Income source
    await app.inject({
      method: 'POST',
      url: '/api/v1/incomes',
      headers: authHeaders,
      payload: {
        targetAccountId: debitId,
        name: 'Salario Mensual',
        amount: '16000.00',
        currency: 'NIO',
        frequency: 'BIWEEKLY',
        paymentDays: [15, 30],
      },
    });

    // 1. Call POST /simulations/purchase (root path)
    const simRes = await app.inject({
      method: 'POST',
      url: '/simulations/purchase',
      headers: authHeaders,
      payload: {
        description: 'Laptop Lenovo para Lucía Chamorro',
        amount: '12000.00',
        currency: 'NIO',
        paymentMethod: 'CREDIT_INSTALLMENTS',
        cardAccountId: card2Id,
        installmentsCount: 6,
        monthlyInterestRate: '0.00',
        referenceDate: '2026-12-02',
      },
    });
    expect(simRes.statusCode).toBe(200);
    const simBody = simRes.json();
    expect(simBody.horizonMonths).toBe(6);
    expect(simBody.monthlyProjections).toHaveLength(6);
    expect(simBody.purchase.monthlyInstallment).toBe('2000.00');
    expect(simBody.chartData.labels).toHaveLength(6);

    // Ensure ZERO DB mutation happened during simulation
    const debitAfterSim = await repositories.accounts.findById(debitId);
    const card2AfterSim = await repositories.accounts.findById(card2Id);
    expect(debitAfterSim?.balance).toBe('18000.00');
    expect(card2AfterSim?.balance).toBe('12000.00');
    expect(repositories.transactions.items.size).toBe(0);

    // 2. Call POST /ai/financial-advice
    const adviceRes = await app.inject({
      method: 'POST',
      url: '/ai/financial-advice',
      headers: authHeaders,
      payload: {
        description: 'Compra de Lucía Chamorro tarjeta 4532-7788-9900-1122',
        amount: '12000.00',
        currency: 'NIO',
        paymentMethod: 'CREDIT_INSTALLMENTS',
        cardAccountId: card2Id,
        installmentsCount: 6,
        monthlyInterestRate: '0.00',
        referenceDate: '2026-12-02',
      },
    });
    expect(adviceRes.statusCode).toBe(200);
    expect(adviceRes.json().advice.verdict).toBe('USE_INSTALLMENTS');
    expect(adviceRes.json().simulation.monthlyProjections).toHaveLength(6);

    // 3. Call POST /api/v1/ai/debt-plan
    const debtPlanRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/debt-plan',
      headers: authHeaders,
      payload: {
        monthlySurplusOverride: '3000.00',
        referenceDate: '2026-12-02',
      },
    });
    expect(debtPlanRes.statusCode).toBe(200);
    const debtBody = debtPlanRes.json();
    expect(debtBody.avalanche.strategy).toBe('AVALANCHE');
    expect(debtBody.snowball.strategy).toBe('SNOWBALL');
    expect(debtBody.aiAdvice.recommendedStrategy).toBe('AVALANCHE');
    // Priority steps must be re-hydrated back to real accountIds & accountNames for the client
    expect(debtBody.aiAdvice.prioritySteps[0]).toMatchObject({
      accountId: card2Id,
      accountName: 'Visa BAC 4532-7788-9900-1122',
    });
    expect(debtBody.aiAdvice.prioritySteps[1]).toMatchObject({
      accountId: card1Id,
      accountName: 'Tarjeta Tienda 1122-3344',
    });

    // Verify ZERO PII was sent to Gemini across all outgoing requests
    const allPromptText = outboundPromptBodies.join('\n');
    expect(allPromptText).not.toContain('Lucía');
    expect(allPromptText).not.toContain('Chamorro');
    expect(allPromptText).not.toContain('lucia.chamorro@correo.ni');
    expect(allPromptText).not.toContain('4532');
    expect(allPromptText).not.toContain('7788');
    expect(allPromptText).not.toContain('1122-3344');
    expect(allPromptText).not.toContain(card1Id);
    expect(allPromptText).not.toContain(card2Id);

    await app.close();
  });
});
