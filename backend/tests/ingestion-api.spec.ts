import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { AIProvider } from '../src/application/ports/ai-advisor.port.js';
import { GeminiAIProvider } from '../src/infrastructure/ai/gemini-advisor.adapter.js';
import { loadEnv } from '../src/infrastructure/config/env.js';
import { BcryptPasswordHasher } from '../src/infrastructure/security/bcrypt-password-hasher.js';
import { JwtTokenService } from '../src/infrastructure/security/jwt-token.service.js';
import { buildApp } from '../src/presentation/http/app.js';
import { createInMemoryCoreDeps } from './helpers/in-memory-repositories.js';

async function createIngestionTestApp(options?: {
  aiProvider?: AIProvider;
  webhookSecret?: string;
}) {
  const config = loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://trackwise:trackwise_secret@localhost:5432/trackwise_db?schema=public',
    JWT_ACCESS_SECRET: 'test-access-secret-at-least-16-chars',
    JWT_REFRESH_SECRET: 'test-refresh-secret-at-least-16-chars',
    INBOUND_EMAIL_WEBHOOK_SECRET: options?.webhookSecret ?? 'test-inbound-email-hmac-secret',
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
      ...(options?.aiProvider ? { aiProvider: options.aiProvider } : {}),
    },
  });

  return { app, repositories, config };
}

describe('Expense Ingestion API (/transactions/parse-text, /transactions/import-statement, /webhooks/inbound-email)', () => {
  it('parses Nicaraguan bank alerts with Regex first without calling AI or mutating DB', async () => {
    let aiFetchCalls = 0;
    const spyFetch: typeof fetch = async () => {
      aiFetchCalls++;
      throw new Error('AI should not be invoked when regex succeeds');
    };

    const { app, repositories } = await createIngestionTestApp({
      aiProvider: new GeminiAIProvider({
        apiKey: 'fake-key',
        model: 'gemini-2.5-flash',
        fetchFn: spyFetch,
      }),
    });

    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'mateo@trackwise.ni',
        password: 'Password123!',
        fullName: 'Mateo Rivera',
      },
    });
    const authHeaders = {
      authorization: `Bearer ${reg.json().tokens.accessToken as string}`,
    };

    const cardRes = await app.inject({
      method: 'POST',
      url: '/api/v1/accounts',
      headers: authHeaders,
      payload: {
        name: 'Visa BAC *4532',
        institution: 'BAC',
        type: 'CREDIT_CARD',
        currency: 'NIO',
        balance: '0.00',
        creditLimit: '25000.00',
        cutOffDay: 15,
        paymentDueDay: 28,
      },
    });
    const cardId = cardRes.json().account.id as string;

    const parseRes = await app.inject({
      method: 'POST',
      url: '/transactions/parse-text',
      headers: authHeaders,
      payload: {
        text: 'BAC Credomatic: Notificación de compra en LA COLONIA por C$ 1,450.75 el 02/12/2026 con tarjeta *4532.',
      },
    });

    expect(parseRes.statusCode).toBe(200);
    const body = parseRes.json();
    expect(body.meta.parserUsed).toBe('REGEX');
    expect(body.meta.detectedInstitution).toBe('BAC');
    expect(body.draft.amount).toBe('1450.75');
    expect(body.draft.currency).toBe('NIO');
    expect(body.draft.merchant).toBe('LA COLONIA');
    expect(body.draft.suggestedCategory).toBe('Comida');
    expect(body.draft.suggestedCategoryId).toBeTruthy();
    expect(body.draft.cardLast4).toBe('4532');
    expect(body.draft.matchedAccountId).toBe(cardId);
    expect(body.draft.ingestionSource).toBe('TEXT_PASTE');
    expect(aiFetchCalls).toBe(0);
    expect(repositories.transactions.items.size).toBe(0);

    await app.close();
  });

  it('falls back to AIProvider on unstructured text while stripping PII before sending to LLM', async () => {
    const outboundBodies: string[] = [];
    const spyFetch: typeof fetch = async (_url, init) => {
      outboundBodies.push(String(init?.body ?? ''));
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      amount: '12.99',
                      currency: 'USD',
                      merchant: 'Spotify Family',
                      type: 'EXPENSE',
                      dateIso: '2026-12-01',
                      suggestedCategoryName: 'Hogar',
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

    const { app } = await createIngestionTestApp({
      aiProvider: new GeminiAIProvider({
        apiKey: 'fake-key',
        model: 'gemini-2.5-flash',
        fetchFn: spyFetch,
      }),
    });

    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'lucia.chamorro@correo.ni',
        password: 'Password123!',
        fullName: 'Lucía Chamorro',
      },
    });
    const authHeaders = {
      authorization: `Bearer ${reg.json().tokens.accessToken as string}`,
    };

    const parseRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions/parse-text',
      headers: authHeaders,
      payload: {
        text: 'Hola Lucía Chamorro (lucia.chamorro@correo.ni), se aplicó un cargo en Spotify Family con tu cuenta 4532-8899-7766-1234 ayer por doce dólares con noventa y nueve centavos',
        referenceDate: '2026-12-02',
      },
    });

    expect(parseRes.statusCode).toBe(200);
    const body = parseRes.json();
    expect(body.meta.parserUsed).toBe('AI_FALLBACK');
    expect(body.draft.amount).toBe('12.99');
    expect(body.draft.currency).toBe('USD');
    expect(body.draft.merchant).toBe('Spotify Family');
    expect(body.draft.cardLast4).toBe('1234');
    expect(body.draft.suggestedCategory).toBe('Hogar');

    expect(outboundBodies).toHaveLength(1);
    const sentPrompt = outboundBodies[0]!;
    expect(sentPrompt).not.toContain('Lucía');
    expect(sentPrompt).not.toContain('Chamorro');
    expect(sentPrompt).not.toContain('lucia.chamorro@correo.ni');
    expect(sentPrompt).not.toContain('4532-8899-7766-1234');

    await app.close();
  });

  it('previews CSV and PDF statement imports and detects duplicates without saving to DB', async () => {
    const { app, repositories } = await createIngestionTestApp();

    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'sofia@trackwise.ni',
        password: 'Password123!',
        fullName: 'Sofía Morales',
      },
    });
    const authHeaders = {
      authorization: `Bearer ${reg.json().tokens.accessToken as string}`,
    };

    const accRes = await app.inject({
      method: 'POST',
      url: '/api/v1/accounts',
      headers: authHeaders,
      payload: {
        name: 'Cuenta LAFISE',
        type: 'BANK_ACCOUNT',
        currency: 'NIO',
        balance: '10000.00',
      },
    });
    const accountId = accRes.json().account.id as string;

    // Seed 1 existing transaction
    const existingRes = await app.inject({
      method: 'POST',
      url: '/api/v1/transactions',
      headers: authHeaders,
      payload: {
        accountId,
        type: 'EXPENSE',
        amount: '1450.75',
        currency: 'NIO',
        merchant: 'La Colonia',
        description: 'Compras',
        transactionDate: '2026-12-02',
      },
    });
    const existingId = existingRes.json().transaction.id as string;

    const csvContent = [
      'Fecha,Comercio,Monto,Moneda',
      '02/12/2026,"LA COLONIA","1,450.75",NIO',
      '03/12/2026,"FARMACIA KIELSA",320.00,NIO',
      '03/12/2026,"Farmacia Kielsa",320.00,NIO',
      '04/12/2026,"VETERINARIA MASCOTAS",850.00,NIO',
    ].join('\n');

    const previewRes = await app.inject({
      method: 'POST',
      url: '/transactions/import-statement',
      headers: authHeaders,
      payload: {
        accountId,
        format: 'CSV',
        content: csvContent,
      },
    });

    expect(previewRes.statusCode).toBe(200);
    const preview = previewRes.json();
    expect(preview.summary.totalParsed).toBe(4);
    expect(preview.summary.readyToImportCount).toBe(2);
    expect(preview.summary.duplicateCount).toBe(2);
    expect(preview.items[0].isDuplicate).toBe(true);
    expect(preview.items[0].duplicateReason).toBe('EXISTING_TRANSACTION');
    expect(preview.items[0].duplicateOfTransactionId).toBe(existingId);
    expect(preview.items[2].isDuplicate).toBe(true);
    expect(preview.items[2].duplicateReason).toBe('DUPLICATE_IN_FILE');
    expect(preview.items[3].suggestedCategory).toBe('Mascotas');

    // DB must still contain only the 1 original transaction
    expect(repositories.transactions.items.size).toBe(1);

    await app.close();
  });

  it('verifies HMAC signature and parses forwarded bank alert emails on /webhooks/inbound-email', async () => {
    const secret = 'super-secret-webhook-key';
    const { app } = await createIngestionTestApp({ webhookSecret: secret });

    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'alertas.user@trackwise.ni',
        password: 'Password123!',
        fullName: 'Usuario Alertas',
      },
    });

    const payload = {
      messageId: 'msg-001',
      from: 'alertas.user@trackwise.ni',
      to: 'ingesta@trackwise.app',
      subject: 'Notificación de compra BAC Credomatic',
      text: 'BAC Credomatic: Notificación de compra en FARMACIA KIELSA por C$ 480.00 el 02/12/2026 con tarjeta *8811.',
    };
    const rawBody = JSON.stringify(payload);
    const validSig = createHmac('sha256', secret).update(rawBody).digest('hex');

    // Invalid signature -> 401
    const badRes = await app.inject({
      method: 'POST',
      url: '/webhooks/inbound-email',
      headers: {
        'content-type': 'application/json',
        'x-trackwise-webhook-signature': 'invalid-signature',
      },
      payload: rawBody,
    });
    expect(badRes.statusCode).toBe(401);

    // Valid signature -> 200 parsed draft
    const okRes = await app.inject({
      method: 'POST',
      url: '/webhooks/inbound-email',
      headers: {
        'content-type': 'application/json',
        'x-trackwise-webhook-signature': validSig,
      },
      payload: rawBody,
    });
    expect(okRes.statusCode).toBe(200);
    const okBody = okRes.json();
    expect(okBody.status).toBe('PARSED_DRAFT');
    expect(okBody.parsedDraft.draft.amount).toBe('480.00');
    expect(okBody.parsedDraft.draft.merchant).toBe('FARMACIA KIELSA');
    expect(okBody.parsedDraft.draft.suggestedCategory).toBe('Salud');

    await app.close();
  });
});
