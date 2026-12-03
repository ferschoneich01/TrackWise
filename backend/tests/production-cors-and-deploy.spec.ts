import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/infrastructure/config/env.js';
import { buildApp } from '../src/presentation/http/app.js';

const healthyRepo = {
  async checkDatabase() {
    return { connected: true, latencyMs: 1.0 };
  },
};

describe('Production CORS Security Policy', () => {
  it('allows only explicitly whitelisted browser origins in production and permits native mobile clients without Origin', async () => {
    const config = loadEnv({
      NODE_ENV: 'production',
      CORS_ORIGIN: 'https://app.trackwise.ni, https://admin.trackwise.ni/',
      DATABASE_URL: 'postgresql://trackwise:trackwise_secret@localhost:5432/trackwise_db?schema=public',
      JWT_ACCESS_SECRET: 'prod-access-secret-at-least-32-chars-long',
      JWT_REFRESH_SECRET: 'prod-refresh-secret-at-least-32-chars-long',
    });

    const app = await buildApp({
      config,
      healthRepository: healthyRepo,
    });

    // Allowed whitelisted origin
    const allowed = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://app.trackwise.ni' },
    });
    expect(allowed.statusCode).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('https://app.trackwise.ni');

    // Trailing slash normalized whitelist match
    const normalizedAllowed = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://admin.trackwise.ni' },
    });
    expect(normalizedAllowed.statusCode).toBe(200);
    expect(normalizedAllowed.headers['access-control-allow-origin']).toBe(
      'https://admin.trackwise.ni',
    );

    // Unlisted browser origin must NOT be reflected
    const blocked = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://evil.example.com' },
    });
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();

    // Native mobile request (no Origin header) must succeed cleanly
    const nativeMobile = await app.inject({
      method: 'GET',
      url: '/health',
    });
    expect(nativeMobile.statusCode).toBe(200);

    await app.close();
  });

  it('refuses wildcard (*) reflection for arbitrary browser origins when NODE_ENV=production', async () => {
    const config = loadEnv({
      NODE_ENV: 'production',
      CORS_ORIGIN: '*',
      DATABASE_URL: 'postgresql://trackwise:trackwise_secret@localhost:5432/trackwise_db?schema=public',
      JWT_ACCESS_SECRET: 'prod-access-secret-at-least-32-chars-long',
      JWT_REFRESH_SECRET: 'prod-refresh-secret-at-least-32-chars-long',
    });

    const app = await buildApp({
      config,
      healthRepository: healthyRepo,
    });

    const res = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://evil.example.com' },
    });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();

    await app.close();
  });

  it('allows wildcard (*) origins in development for local Expo Web testing', async () => {
    const config = loadEnv({
      NODE_ENV: 'development',
      CORS_ORIGIN: '*',
      DATABASE_URL: 'postgresql://trackwise:trackwise_secret@localhost:5432/trackwise_db?schema=public',
      JWT_ACCESS_SECRET: 'dev-access-secret-at-least-32-chars-long',
      JWT_REFRESH_SECRET: 'dev-refresh-secret-at-least-32-chars-long',
    });

    const app = await buildApp({
      config,
      healthRepository: healthyRepo,
    });

    const res = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'http://localhost:8081' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:8081');

    await app.close();
  });
});

describe('Railway Docker & Startup Migration Script Invariants', () => {
  it('runs prisma migrate deploy before starting dist/main.js and uses non-root user in Dockerfile', () => {
    const rootDir = resolve(process.cwd());
    const dockerfile = readFileSync(resolve(rootDir, 'Dockerfile'), 'utf8');
    const entrypoint = readFileSync(resolve(rootDir, 'docker-entrypoint.sh'), 'utf8');
    const pkg = JSON.parse(readFileSync(resolve(rootDir, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };

    expect(dockerfile).toContain('USER trackwise');
    expect(dockerfile).toContain('HEALTHCHECK');
    expect(dockerfile).toContain('/health');
    expect(entrypoint).toContain('prisma migrate deploy');
    expect(entrypoint).toContain('exec node dist/main.js');
    expect(pkg.scripts['start:prod']).toContain('prisma migrate deploy');
  });
});
