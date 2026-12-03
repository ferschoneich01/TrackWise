import { z } from 'zod';
import {
  currencySchema,
  nonNegativeMoneySchema,
  optionalIsoDateSchema,
  percentageSchema,
  positiveMoneySchema,
} from './common.schemas.js';

export const purchaseSimulationSchema = z
  .object({
    description: z.string().trim().max(200).optional(),
    amount: positiveMoneySchema,
    currency: currencySchema,
    paymentMethod: z.enum(['CASH', 'CREDIT_INSTALLMENTS']),
    cardAccountId: z.string().uuid().nullable().optional(),
    accountId: z.string().uuid().nullable().optional(),
    installmentsCount: z.number().int().min(1).max(60).optional(),
    monthlyInterestRate: percentageSchema.optional(),
    horizonMonths: z.number().int().min(1).max(24).optional(),
    referenceDate: optionalIsoDateSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.paymentMethod === 'CREDIT_INSTALLMENTS' && (data.installmentsCount ?? 0) < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['installmentsCount'],
        message: 'installmentsCount (>= 1) is required for CREDIT_INSTALLMENTS',
      });
    }
  });

export const debtPlanRequestSchema = z
  .object({
    monthlySurplusOverride: nonNegativeMoneySchema.optional(),
    maxMonths: z.number().int().min(1).max(120).optional(),
    referenceDate: optionalIsoDateSchema.optional(),
  })
  .optional()
  .default({});
