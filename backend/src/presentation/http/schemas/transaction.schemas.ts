import { z } from 'zod';
import { INGESTION_SOURCES, TRANSACTION_TYPES } from '../../../domain/enums/domain.enums.js';
import {
  currencySchema,
  exchangeRateDecimalSchema,
  optionalIsoDateSchema,
  positiveMoneySchema,
} from './common.schemas.js';

export const listTransactionsQuerySchema = z.object({
  fromDate: optionalIsoDateSchema.optional(),
  toDate: optionalIsoDateSchema.optional(),
  categoryId: z.string().uuid().optional(),
  accountId: z.string().uuid().optional(),
  type: z.enum(TRANSACTION_TYPES).optional(),
  isRecurring: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const createTransactionSchema = z.object({
  accountId: z.string().uuid('Valid accountId is required'),
  destinationAccountId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  type: z.enum(TRANSACTION_TYPES),
  amount: positiveMoneySchema,
  currency: currencySchema,
  exchangeRateSnapshot: exchangeRateDecimalSchema.optional(),
  description: z.string().trim().max(255).nullable().optional(),
  merchant: z.string().trim().max(120).nullable().optional(),
  transactionDate: optionalIsoDateSchema.optional(),
  isRecurring: z.boolean().optional(),
  recurrenceRule: z.string().trim().max(100).nullable().optional(),
  ingestionSource: z.enum(INGESTION_SOURCES).optional(),
  rawIngestionText: z.string().max(4000).nullable().optional(),
});

export const updateTransactionSchema = z
  .object({
    accountId: z.string().uuid().optional(),
    destinationAccountId: z.string().uuid().nullable().optional(),
    categoryId: z.string().uuid().nullable().optional(),
    type: z.enum(TRANSACTION_TYPES).optional(),
    amount: positiveMoneySchema.optional(),
    currency: currencySchema.optional(),
    exchangeRateSnapshot: exchangeRateDecimalSchema.optional(),
    description: z.string().trim().max(255).nullable().optional(),
    merchant: z.string().trim().max(120).nullable().optional(),
    transactionDate: optionalIsoDateSchema.optional(),
    isRecurring: z.boolean().optional(),
    recurrenceRule: z.string().trim().max(100).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update transaction',
  });
