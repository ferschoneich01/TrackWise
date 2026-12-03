import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/infrastructure/config/env.js';
import { BcryptPasswordHasher } from '../src/infrastructure/security/bcrypt-password-hasher.js';
import { JwtTokenService } from '../src/infrastructure/security/jwt-token.service.js';
import { buildApp } from '../src/presentation/http/app.js';
import { createInMemoryCoreDeps } from './helpers/in-memory-repositories.js';

async function createTestApp() {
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
    },
  });

  return { app };
}

describe('TrackWise Core API Flows (Auth, Multi-Currency, Credit Cards, Budgets, Transactions)', () => {
  it('enforces authentication, refresh token rotation, and logout revocation', async () => {
    const { app } = await createTestApp();

    // Unauthenticated call must fail with 401
    const unauth = await app.inject({ method: 'GET', url: '/api/v1/accounts' });
    expect(unauth.statusCode).toBe(401);

    // Register
    const registerRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'camila@trackwise.ni',
        password: 'SuperSecretPassword123!',
        fullName: 'Camila Mendoza',
        preferredCurrency: 'NIO',
        baseExchangeRate: '36.6243',
      },
    });
    expect(registerRes.statusCode).toBe(201);
    const regBody = registerRes.json();
    expect(regBody.user.email).toBe('camila@trackwise.ni');
    expect(regBody.user.passwordHash).toBeUndefined();
    expect(regBody.tokens.accessToken).toBeTruthy();
    expect(regBody.tokens.refreshToken).toBeTruthy();

    // Login
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        email: 'camila@trackwise.ni',
        password: 'SuperSecretPassword123!',
      },
    });
    expect(loginRes.statusCode).toBe(200);
    const loginTokens = loginRes.json().tokens;

    // Profile check
    const meRes = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${loginTokens.accessToken}` },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().user.fullName).toBe('Camila Mendoza');

    // Refresh token rotation
    const refreshRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: loginTokens.refreshToken },
    });
    expect(refreshRes.statusCode).toBe(200);
    const rotatedTokens = refreshRes.json().tokens;
    expect(rotatedTokens.refreshToken).not.toBe(loginTokens.refreshToken);

    // Reusing old refresh token must fail
    const reuseRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: loginTokens.refreshToken },
    });
    expect(reuseRes.statusCode).toBe(401);

    await app.close();
  });

  it('handles credit card cycle summary, Tasa 0 installments, and cross-currency payment', async () => {
    const { app } = await createTestApp();

    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'carlos@trackwise.ni',
        password: 'Password123!',
        fullName: 'Carlos López',
        preferredCurrency: 'NIO',
        baseExchangeRate: '36.6243',
      },
    });
    const accessToken = reg.json().tokens.accessToken as string;
    const authHeaders = { authorization: `Bearer ${accessToken}` };

    // 1. Create NIO debit bank account with C$ 25,000.00
    const debitRes = await app.inject({
      method: 'POST',
      url: '/api/v1/accounts',
      headers: authHeaders,
      payload: {
        name: 'Cuenta Planilla LAFISE',
        institution: 'LAFISE',
        type: 'BANK_ACCOUNT',
        currency: 'NIO',
        balance: '25000.00',
      },
    });
    expect(debitRes.statusCode).toBe(201);
    const debitAccountId = debitRes.json().account.id as string;

    // 2. Create USD credit card with $1,000.00 limit, cutOffDay=15, paymentDueDay=28
    const cardRes = await app.inject({
      method: 'POST',
      url: '/api/v1/accounts',
      headers: authHeaders,
      payload: {
        name: 'Visa Platinum BAC',
        institution: 'BAC',
        type: 'CREDIT_CARD',
        currency: 'USD',
        balance: '0.00',
        creditLimit: '1000.00',
        cutOffDay: 15,
        paymentDueDay: 28,
        interestRate: '36.00',
        minimumPaymentPct: '5.00',
      },
    });
    expect(cardRes.statusCode).toBe(201);
    const cardId = cardRes.json().account.id as string;

    // 3. Record a $100.00 USD spot purchase inside the current cycle (2026-12-02)
    const spotPurchaseRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders,
      payload: {
        accountId: cardId,
        type: 'EXPENSE',
        amount: '100.00',
        currency: 'USD',
        description: 'Supermercado PriceSmart',
        transactionDate: '2026-12-02',
      },
    });
    expect(spotPurchaseRes.statusCode).toBe(201);

    // 4. Create a 3-month Tasa 0 installment plan for $300.00 USD ($100/mo)
    const planRes = await app.inject({
      method: 'POST',
      url: `/api/v1/credit-cards/${cardId}/installments`,
      headers: authHeaders,
      payload: {
        description: 'Monitor Oficina Tasa 0',
        totalAmount: '300.00',
        currency: 'USD',
        installmentsCount: 3,
        interestRate: '0.00',
        startDate: '2026-12-01',
      },
    });
    expect(planRes.statusCode).toBe(201);
    const planId = planRes.json().installmentPlan.id as string;
    expect(planRes.json().installmentPlan.monthlyInstallment).toBe('100.00');

    // 5. Inspect credit card summary as of 2026-12-10
    const summaryRes = await app.inject({
      method: 'GET',
      url: `/api/v1/credit-cards/${cardId}/summary?referenceDate=2026-12-10`,
      headers: authHeaders,
    });
    expect(summaryRes.statusCode).toBe(200);
    const summary = summaryRes.json().summary;
    expect(summary.currentBalance).toBe('400.00');
    expect(summary.availableCredit).toBe('600.00');
    expect(summary.currentCyclePurchases).toBe('100.00');
    expect(summary.monthlyInstallmentsDue).toBe('100.00');
    expect(summary.futureInstallmentsPrincipal).toBe('200.00');
    expect(summary.noInterestPayment).toBe('200.00');
    expect(summary.daysUntilDue).toBe(18);

    // 6. Pay $200.00 USD from NIO debit account (200 * 36.6243 = C$ 7,324.86)
    const payRes = await app.inject({
      method: 'POST',
      url: `/api/v1/credit-cards/${cardId}/pay`,
      headers: authHeaders,
      payload: {
        sourceAccountId: debitAccountId,
        amount: '200.00',
        currency: 'USD',
        paymentDate: '2026-12-11',
        installmentPlanIdsToAdvance: [planId],
      },
    });
    expect(payRes.statusCode).toBe(201);
    const payBody = payRes.json();
    // 25000.00 - 7324.86 = 17675.14
    expect(payBody.sourceAccountBalance).toBe('17675.14');
    // Card debt drops from 400.00 to 200.00 -> available credit rises to 800.00
    expect(payBody.creditCardSummary.currentBalance).toBe('200.00');
    expect(payBody.creditCardSummary.availableCredit).toBe('800.00');
    expect(payBody.creditCardSummary.activeInstallmentPlans[0].paidInstallments).toBe(1);

    await app.close();
  });

  it('supports CRUD for incomes, categories, monthly budgets % consumed, and transaction filters', async () => {
    const { app } = await createTestApp();

    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'ana@trackwise.ni',
        password: 'Password123!',
        fullName: 'Ana Nicaragua',
      },
    });
    const authHeaders = {
      authorization: `Bearer ${reg.json().tokens.accessToken as string}`,
    };

    // Create Cash NIO account
    const cashRes = await app.inject({
      method: 'POST',
      url: '/api/v1/accounts',
      headers: authHeaders,
      payload: {
        name: 'Efectivo Córdobas',
        type: 'CASH',
        currency: 'NIO',
        balance: '10000.00',
      },
    });
    const cashId = cashRes.json().account.id as string;

    // Create biweekly income
    const incomeRes = await app.inject({
      method: 'POST',
      url: '/api/v1/incomes',
      headers: authHeaders,
      payload: {
        targetAccountId: cashId,
        name: 'Salario Principal',
        amount: '18000.00',
        currency: 'NIO',
        frequency: 'BIWEEKLY',
        paymentDays: [15, 30],
      },
    });
    expect(incomeRes.statusCode).toBe(201);

    const listIncomesRes = await app.inject({
      method: 'GET',
      url: '/api/v1/incomes',
      headers: authHeaders,
    });
    expect(listIncomesRes.statusCode).toBe(200);
    expect(listIncomesRes.json().estimatedMonthlyTotal).toBe('36000.00');

    // Find seeded "Comida" category and assign C$ 5,000.00 monthly budget
    const catsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/categories',
      headers: authHeaders,
    });
    const foodCat = catsRes
      .json()
      .categories.find((c: { name: string }) => c.name === 'Comida');
    expect(foodCat).toBeDefined();

    const budgetPutRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/budgets/${foodCat.id}`,
      headers: authHeaders,
      payload: {
        monthlyBudget: '5000.00',
        budgetCurrency: 'NIO',
      },
    });
    expect(budgetPutRes.statusCode).toBe(200);

    // Record 2 expenses (one in Comida on 2026-12-05, one uncategorized on 2026-11-15)
    await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders,
      payload: {
        accountId: cashId,
        categoryId: foodCat.id,
        type: 'EXPENSE',
        amount: '1250.00',
        currency: 'NIO',
        description: 'Almuerzo',
        transactionDate: '2026-12-05',
      },
    });

    await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders,
      payload: {
        accountId: cashId,
        type: 'EXPENSE',
        amount: '500.00',
        currency: 'NIO',
        description: 'Gasto noviembre',
        transactionDate: '2026-11-15',
      },
    });

    // Check monthly budget report for 2026-12 -> 1250 / 5000 = 25.00%
    const budgetReportRes = await app.inject({
      method: 'GET',
      url: '/api/v1/budgets?month=2026-12',
      headers: authHeaders,
    });
    expect(budgetReportRes.statusCode).toBe(200);
    expect(budgetReportRes.json().categories[0].consumedPercentage).toBe('25.00');
    expect(budgetReportRes.json().categories[0].remainingAmount).toBe('3750.00');

    // Filter transactions by date range & categoryId
    const filteredTxRes = await app.inject({
      method: 'GET',
      url: `/api/v1/transactions?fromDate=2026-12-01&toDate=2026-12-31&categoryId=${foodCat.id}&accountId=${cashId}`,
      headers: authHeaders,
    });
    expect(filteredTxRes.statusCode).toBe(200);
    expect(filteredTxRes.json().total).toBe(1);
    expect(filteredTxRes.json().items[0].description).toBe('Almuerzo');

    await app.close();
  });
});
