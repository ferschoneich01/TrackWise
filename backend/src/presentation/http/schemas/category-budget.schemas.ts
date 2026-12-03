import { z } from 'zod';
import { CATEGORY_TYPES } from '../../../domain/enums/domain.enums.js';
import { currencySchema, positiveMoneySchema } from './common.schemas.js';

export const listCategoriesQuerySchema = z.object({
  type: z.enum(CATEGORY_TYPES).optional(),
});

export const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(80),
  type: z.enum(CATEGORY_TYPES).optional(),
  icon: z.string().trim().min(1, 'Icon is required').max(50),
  color: z.string().trim().min(1, 'Color is required').max(20),
  monthlyBudget: positiveMoneySchema.nullable().optional(),
  budgetCurrency: currencySchema.nullable().optional(),
});

export const updateCategorySchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    type: z.enum(CATEGORY_TYPES).optional(),
    icon: z.string().trim().min(1).max(50).optional(),
    color: z.string().trim().min(1).max(20).optional(),
    monthlyBudget: positiveMoneySchema.nullable().optional(),
    budgetCurrency: currencySchema.nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update category',
  });

export const monthlyBudgetsQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'month must use YYYY-MM format')
    .optional(),
});

export const upsertBudgetSchema = z.object({
  monthlyBudget: positiveMoneySchema,
  budgetCurrency: currencySchema.optional(),
});

export const categoryIdParamSchema = z.object({
  categoryId: z.string().uuid('Invalid categoryId UUID'),
});
