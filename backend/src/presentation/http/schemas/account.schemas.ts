import { Decimal } from 'decimal.js';
import { z } from 'zod';
import { ACCOUNT_TYPES } from '../../../domain/enums/domain.enums.js';
import {
  currencySchema,
  nonNegativeMoneySchema,
  percentageSchema,
  positiveMoneySchema,
} from './common.schemas.js';

export const listAccountsQuerySchema = z.object({
  type: z.enum(ACCOUNT_TYPES).optional(),
  includeArchived: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export const createAccountSchema = z
  .object({
    name: z.string().trim().min(1, 'Account name is required').max(120),
    institution: z.string().trim().max(100).nullable().optional(),
    type: z.enum(ACCOUNT_TYPES),
    currency: currencySchema,
    balance: nonNegativeMoneySchema.optional(),
    creditLimit: positiveMoneySchema.nullable().optional(),
    cutOffDay: z.number().int().min(1).max(31).nullable().optional(),
    paymentDueDay: z.number().int().min(1).max(31).nullable().optional(),
    interestRate: percentageSchema.nullable().optional(),
    minimumPaymentPct: percentageSchema.nullable().optional(),
    color: z.string().trim().max(20).nullable().optional(),
    icon: z.string().trim().max(50).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'CREDIT_CARD') {
      if (!data.creditLimit || new Decimal(data.creditLimit).lte(0)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['creditLimit'],
          message: 'Credit card accounts require a positive creditLimit',
        });
      }
      if (data.cutOffDay == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['cutOffDay'],
          message: 'Credit card accounts require cutOffDay (1-31)',
        });
      }
      if (data.paymentDueDay == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['paymentDueDay'],
          message: 'Credit card accounts require paymentDueDay (1-31)',
        });
      }
    }
  });

export const updateAccountSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    institution: z.string().trim().max(100).nullable().optional(),
    balance: nonNegativeMoneySchema.optional(),
    creditLimit: positiveMoneySchema.nullable().optional(),
    cutOffDay: z.number().int().min(1).max(31).nullable().optional(),
    paymentDueDay: z.number().int().min(1).max(31).nullable().optional(),
    interestRate: percentageSchema.nullable().optional(),
    minimumPaymentPct: percentageSchema.nullable().optional(),
    color: z.string().trim().max(20).nullable().optional(),
    icon: z.string().trim().max(50).nullable().optional(),
    isArchived: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update account',
  });
