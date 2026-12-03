import { z } from 'zod';
import { currencySchema, exchangeRateDecimalSchema } from './common.schemas.js';

export const registerSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(255),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password cannot exceed 128 characters'),
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  preferredCurrency: currencySchema.optional(),
  baseExchangeRate: exchangeRateDecimalSchema.optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'refreshToken is required'),
});

export const googleAuthSchema = z
  .object({
    idToken: z.string().min(10).optional(),
    accessToken: z.string().min(10).optional(),
    preferredCurrency: currencySchema.optional(),
    baseExchangeRate: exchangeRateDecimalSchema.optional(),
  })
  .refine((data) => Boolean(data.idToken || data.accessToken), {
    message: 'Se requiere idToken o accessToken de Google',
  });

export const updateProfileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    preferredCurrency: currencySchema.optional(),
    baseExchangeRate: exchangeRateDecimalSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update profile',
  });
