import { z } from 'zod';
import { INCOME_FREQUENCIES } from '../../../domain/enums/domain.enums.js';
import { currencySchema, positiveMoneySchema } from './common.schemas.js';

export const listIncomesQuerySchema = z.object({
  activeOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

const paymentDaysSchema = z
  .array(z.number().int().min(1).max(31))
  .min(1, 'At least one payment day (1-31) is required')
  .max(31);

export const createIncomeSchema = z.object({
  targetAccountId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1, 'Income name is required').max(120),
  amount: positiveMoneySchema,
  currency: currencySchema,
  frequency: z.enum(INCOME_FREQUENCIES),
  paymentDays: paymentDaysSchema,
  isActive: z.boolean().optional(),
  notes: z.string().trim().max(255).nullable().optional(),
});

export const updateIncomeSchema = z
  .object({
    targetAccountId: z.string().uuid().nullable().optional(),
    name: z.string().trim().min(1).max(120).optional(),
    amount: positiveMoneySchema.optional(),
    currency: currencySchema.optional(),
    frequency: z.enum(INCOME_FREQUENCIES).optional(),
    paymentDays: paymentDaysSchema.optional(),
    isActive: z.boolean().optional(),
    notes: z.string().trim().max(255).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update income source',
  });
