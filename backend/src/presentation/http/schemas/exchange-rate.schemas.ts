import { z } from 'zod';
import { EXCHANGE_RATE_SOURCES } from '../../../domain/enums/domain.enums.js';
import {
  currencySchema,
  exchangeRateDecimalSchema,
  nonNegativeMoneySchema,
  optionalIsoDateSchema,
} from './common.schemas.js';

export const updateExchangeRateSchema = z.object({
  rate: exchangeRateDecimalSchema,
  source: z.enum(EXCHANGE_RATE_SOURCES).optional(),
  effectiveDate: optionalIsoDateSchema.optional(),
});

export const exchangeRateHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const convertCurrencySchema = z.object({
  amount: nonNegativeMoneySchema,
  from: currencySchema,
  to: currencySchema,
  rate: exchangeRateDecimalSchema.optional(),
});
