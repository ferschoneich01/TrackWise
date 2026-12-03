import { Decimal } from 'decimal.js';
import { z } from 'zod';
import { CURRENCIES } from '../../../domain/enums/domain.enums.js';

export const uuidParamSchema = z.object({
  id: z.string().uuid('Invalid UUID identifier'),
});

export const currencySchema = z.enum(CURRENCIES);

export const nonNegativeMoneySchema = z
  .union([z.string().trim(), z.number().finite()])
  .transform((val, ctx) => {
    const str = typeof val === 'number' ? String(val) : val;
    if (!/^\d+(\.\d{1,2})?$/.test(str)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Amount must be a non-negative decimal with at most 2 decimal places',
      });
      return z.NEVER;
    }
    return new Decimal(str).toFixed(2);
  });

export const positiveMoneySchema = nonNegativeMoneySchema.refine(
  (val) => new Decimal(val).gt(0),
  { message: 'Amount must be greater than zero' },
);

export const exchangeRateDecimalSchema = z
  .union([z.string().trim(), z.number().finite()])
  .transform((val, ctx) => {
    const str = typeof val === 'number' ? String(val) : val;
    if (!/^\d+(\.\d{1,4})?$/.test(str)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Exchange rate must be a positive decimal with up to 4 decimal places',
      });
      return z.NEVER;
    }
    const dec = new Decimal(str);
    if (dec.lte(0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Exchange rate must be greater than zero',
      });
      return z.NEVER;
    }
    return dec.toFixed(4);
  });

export const percentageSchema = z
  .union([z.string().trim(), z.number().finite()])
  .transform((val, ctx) => {
    const str = typeof val === 'number' ? String(val) : val;
    if (!/^\d+(\.\d{1,2})?$/.test(str)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Percentage must be a valid decimal with up to 2 decimal places',
      });
      return z.NEVER;
    }
    const dec = new Decimal(str);
    if (dec.lt(0) || dec.gt(999.99)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Percentage must be between 0.00 and 999.99',
      });
      return z.NEVER;
    }
    return dec.toFixed(2);
  });

export const optionalIsoDateSchema = z
  .string()
  .datetime({ offset: true })
  .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
  .transform((value) => new Date(value));
