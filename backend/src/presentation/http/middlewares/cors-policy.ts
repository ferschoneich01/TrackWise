import type { FastifyCorsOptions } from '@fastify/cors';

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '');
}

/**
 * Builds a production-safe CORS configuration:
 * - Native mobile clients (Expo iOS/Android), Railway healthchecks, and webhooks do not send an Origin header -> allowed.
 * - In production, wildcard "*" is never reflected with credentials; only exact whitelisted browser origins are permitted.
 * - In development/test, wildcard "*" is permitted for Expo Web and local preview convenience.
 */
export function buildCorsOptions(rawOrigin: string, nodeEnv: string): FastifyCorsOptions {
  const isProduction = nodeEnv === 'production';
  const trimmed = rawOrigin.trim();
  const isWildcard = trimmed === '*';

  const allowedOrigins = new Set(
    trimmed
      .split(',')
      .map(normalizeOrigin)
      .filter((entry) => entry.length > 0 && entry !== '*'),
  );

  return {
    origin: (origin, callback) => {
      // Allow requests without an Origin header (native React Native / Expo apps, server probes)
      if (!origin) {
        callback(null, true);
        return;
      }

      if (!isProduction && isWildcard) {
        callback(null, true);
        return;
      }

      const normalizedIncoming = normalizeOrigin(origin);
      if (allowedOrigins.has(normalizedIncoming)) {
        callback(null, true);
        return;
      }

      callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-TrackWise-Webhook-Signature'],
    maxAge: 600,
  };
}
