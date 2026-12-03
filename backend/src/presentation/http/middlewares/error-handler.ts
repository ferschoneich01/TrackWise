import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { DomainError } from '../../../domain/errors/domain.error.js';

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId: string;
  timestamp: string;
}

export function createErrorHandler(nodeEnv: string) {
  return function errorHandler(
    error: FastifyError | Error,
    request: FastifyRequest,
    reply: FastifyReply,
  ): void {
    const timestamp = new Date().toISOString();
    const requestId = request.id;

    if (error instanceof DomainError) {
      const payload: ApiErrorResponse = {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
        },
        requestId,
        timestamp,
      };
      void reply.status(error.statusCode).send(payload);
      return;
    }

    if (error instanceof ZodError) {
      const payload: ApiErrorResponse = {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          details: error.flatten(),
        },
        requestId,
        timestamp,
      };
      void reply.status(400).send(payload);
      return;
    }

    const fastifyError = error as FastifyError;

    if (fastifyError.statusCode === 429) {
      const payload: ApiErrorResponse = {
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: fastifyError.message || 'Too many requests, please try again later',
        },
        requestId,
        timestamp,
      };
      void reply.status(429).send(payload);
      return;
    }

    if (typeof fastifyError.code === 'string' && fastifyError.code.startsWith('FST_JWT_')) {
      const payload: ApiErrorResponse = {
        error: {
          code: 'UNAUTHORIZED',
          message: 'Invalid or expired authentication token',
        },
        requestId,
        timestamp,
      };
      void reply.status(401).send(payload);
      return;
    }

    const statusCode =
      typeof fastifyError.statusCode === 'number' &&
      fastifyError.statusCode >= 400 &&
      fastifyError.statusCode < 500
        ? fastifyError.statusCode
        : 500;

    if (statusCode >= 500) {
      request.log.error({ err: error, requestId }, 'Unhandled internal server error');
    } else {
      request.log.warn({ err: error, requestId }, 'Client request error');
    }

    const message =
      statusCode >= 500 && nodeEnv === 'production'
        ? 'An unexpected internal error occurred'
        : error.message || 'Unexpected error';

    const payload: ApiErrorResponse = {
      error: {
        code: statusCode >= 500 ? 'INTERNAL_SERVER_ERROR' : 'BAD_REQUEST',
        message,
      },
      requestId,
      timestamp,
    };

    void reply.status(statusCode).send(payload);
  };
}
