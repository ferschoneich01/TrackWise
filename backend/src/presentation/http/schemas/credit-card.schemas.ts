import { z } from 'zod';
import {
  currencySchema,
  optionalIsoDateSchema,
  percentageSchema,
  positiveMoneySchema,
} from './common.schemas.js';

export const cardSummaryQuerySchema = z.object({
  referenceDate: optionalIsoDateSchema.optional(),
});

export const payCreditCardSchema = z.object({
  sourceAccountId: z.string().uuid('Valid sourceAccountId is required'),
  amount: positiveMoneySchema,
  currency: currencySchema.optional(),
  paymentDate: optionalIsoDateSchema.optional(),
  description: z.string().trim().max(255).optional(),
  installmentPlanIdsToAdvance: z.array(z.string().uuid()).optional(),
});

export const createInstallmentPlanSchema = z.object({
  description: z.string().trim().min(1, 'Description is required').max(200),
  totalAmount: positiveMoneySchema,
  currency: currencySchema.optional(),
  installmentsCount: z.number().int().min(2).max(60),
  interestRate: percentageSchema.optional(),
  categoryId: z.string().uuid().nullable().optional(),
  startDate: optionalIsoDateSchema.optional(),
});
