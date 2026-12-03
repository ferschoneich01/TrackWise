import { z } from 'zod';
import { currencySchema, optionalIsoDateSchema } from './common.schemas.js';

export const parseTextSchema = z.object({
  text: z
    .string()
    .trim()
    .min(5, 'Notification text must be at least 5 characters')
    .max(5000, 'Notification text cannot exceed 5000 characters'),
  referenceDate: optionalIsoDateSchema.optional(),
});

export const importStatementSchema = z.object({
  content: z
    .string()
    .trim()
    .min(5, 'Statement content cannot be empty')
    .max(500_000, 'Statement content exceeds maximum allowed size'),
  format: z.enum(['CSV', 'PDF_TEXT', 'AUTO']).optional().default('AUTO'),
  accountId: z.string().uuid().nullable().optional(),
  defaultCurrency: currencySchema.optional(),
});
