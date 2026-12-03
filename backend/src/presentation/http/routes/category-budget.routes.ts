import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { CategoryBudgetUseCases } from '../../../application/use-cases/categories/category-budget.use-cases.js';
import { getAuthenticatedUser } from '../middlewares/auth.guard.js';
import {
  categoryIdParamSchema,
  createCategorySchema,
  listCategoriesQuerySchema,
  monthlyBudgetsQuerySchema,
  updateCategorySchema,
  upsertBudgetSchema,
} from '../schemas/category-budget.schemas.js';
import { uuidParamSchema } from '../schemas/common.schemas.js';

export function registerCategoryAndBudgetRoutes(
  app: FastifyInstance,
  useCases: CategoryBudgetUseCases,
  authGuard: preHandlerHookHandler,
): void {
  app.get('/categories', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const query = listCategoriesQuerySchema.parse(request.query);
    const categories = await useCases.listCategories(authUser.id, query.type);
    return { categories };
  });

  app.get('/categories/:id', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const { id } = uuidParamSchema.parse(request.params);
    const category = await useCases.getCategory(authUser.id, id);
    return { category };
  });

  app.post('/categories', { preHandler: [authGuard] }, async (request, reply) => {
    const authUser = getAuthenticatedUser(request);
    const body = createCategorySchema.parse(request.body);
    const category = await useCases.createCategory(authUser.id, body);
    return reply.status(201).send({ category });
  });

  app.patch('/categories/:id', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const { id } = uuidParamSchema.parse(request.params);
    const body = updateCategorySchema.parse(request.body);
    const category = await useCases.updateCategory(authUser.id, id, body);
    return { category };
  });

  app.delete('/categories/:id', { preHandler: [authGuard] }, async (request, reply) => {
    const authUser = getAuthenticatedUser(request);
    const { id } = uuidParamSchema.parse(request.params);
    await useCases.deleteCategory(authUser.id, id);
    return reply.status(204).send();
  });

  app.get('/budgets', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const query = monthlyBudgetsQuerySchema.parse(request.query);
    return useCases.getMonthlyBudgets(authUser.id, query.month);
  });

  app.put('/budgets/:categoryId', { preHandler: [authGuard] }, async (request) => {
    const authUser = getAuthenticatedUser(request);
    const { categoryId } = categoryIdParamSchema.parse(request.params);
    const body = upsertBudgetSchema.parse(request.body);
    const category = await useCases.upsertCategoryBudget(authUser.id, categoryId, body);
    return { category };
  });

  app.delete('/budgets/:categoryId', { preHandler: [authGuard] }, async (request, reply) => {
    const authUser = getAuthenticatedUser(request);
    const { categoryId } = categoryIdParamSchema.parse(request.params);
    await useCases.clearCategoryBudget(authUser.id, categoryId);
    return reply.status(204).send();
  });
}
