import { describe, expect, it } from 'vitest';
import type { IHealthRepository } from '../src/domain/repositories/health.repository.js';
import { Money } from '../src/domain/value-objects/money.vo.js';
import { loadEnv } from '../src/infrastructure/config/env.js';
import { buildApp } from '../src/presentation/http/app.js';

describe('Money Value Object (NIO / USD)', () => {
  it('avoids floating point precision issues in arithmetic', () => {
    const a = Money.of('0.10', 'USD');
    const b = Money.of('0.20', 'USD');
    const total = a.add(b);

    expect(total.toFixed()).toBe('0.30');
    expect(total.currency).toBe('USD');
  });

  it('converts accurately between USD and NIO using 4-decimal Nicaragua reference rate', () => {
    const usdAmount = Money.of('100.00', 'USD');
    const nioAmount = usdAmount.convertTo('NIO', '36.6243');

    expect(nioAmount.toFixed()).toBe('3662.43');
    expect(nioAmount.currency).toBe('NIO');

    const backToUsd = nioAmount.convertTo('USD', '36.6243');
    expect(backToUsd.toFixed()).toBe('100.00');
    expect(backToUsd.currency).toBe('USD');
  });

  it('allocates installment plans without losing cents', () => {
    const purchase = Money.of('1000.00', 'NIO');
    const installments = purchase.allocateInstallments(3);

    expect(installments.map((item) => item.toFixed())).toEqual(['333.34', '333.33', '333.33']);

    const sum = installments.reduce((acc, item) => acc.add(item), Money.zero('NIO'));
    expect(sum.toFixed()).toBe('1000.00');
  });

  it('rejects operations between mismatched currencies', () => {
    const nio = Money.of('500.00', 'NIO');
    const usd = Money.of('10.00', 'USD');

    expect(() => nio.add(usd)).toThrow(/mismatched currencies/i);
  });
});

describe('GET /health endpoint', () => {
  const testConfig = loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://trackwise:trackwise_secret@localhost:5432/trackwise_db?schema=public',
    JWT_ACCESS_SECRET: 'test-access-secret-at-least-16-chars',
    JWT_REFRESH_SECRET: 'test-refresh-secret-at-least-16-chars',
  });

  it('returns 200 OK when PostgreSQL health check succeeds and applies Helmet headers', async () => {
    const healthyRepo: IHealthRepository = {
      async checkDatabase() {
        return { connected: true, latencyMs: 1.42 };
      },
    };

    const app = await buildApp({
      config: testConfig,
      healthRepository: healthyRepo,
      serviceVersion: '0.1.0',
    });

    const response = await app.inject({
      method: 'GET',
      url: '/health',
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['x-content-type-options']).toBe('nosniff');

    const body = response.json();
    expect(body.status).toBe('ok');
    expect(body.service).toBe('trackwise-backend');
    expect(body.checks.database).toEqual({
      status: 'up',
      latencyMs: 1.42,
    });

    await app.close();
  });

  it('returns 503 Service Unavailable when PostgreSQL is unreachable', async () => {
    const unhealthyRepo: IHealthRepository = {
      async checkDatabase() {
        return {
          connected: false,
          latencyMs: 3.15,
          error: 'Connection refused',
        };
      },
    };

    const app = await buildApp({
      config: testConfig,
      healthRepository: unhealthyRepo,
      serviceVersion: '0.1.0',
    });

    const response = await app.inject({
      method: 'GET',
      url: '/health',
    });

    expect(response.statusCode).toBe(503);
    const body = response.json();
    expect(body.status).toBe('error');
    expect(body.checks.database).toEqual({
      status: 'down',
      latencyMs: 3.15,
      error: 'Connection refused',
    });

    await app.close();
  });
});
