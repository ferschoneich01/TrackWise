import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAppStore } from '../store/app.store';
import type { Currency } from '../utils/formatters';
import { apiRequest } from './api-client';
import {
  type CategoryItem,
  type CreditCardSummaryItem,
  type MonthlyBudgetsResponse,
  type PaginatedTransactionsResponse,
  type ParseTextResponse,
  type StatementPreviewResponse,
  addDemoTransaction,
  getDemoBudgets,
  getDemoCategories,
  getDemoCreditCardSummaries,
  getDemoTransactions,
  parseDemoNotificationText,
  payDemoCreditCard,
  previewDemoStatementImport,
} from './demo-data.store';

export function useCategoriesQuery() {
  const isDemoMode = useAppStore((s) => s.isDemoMode);
  return useQuery({
    queryKey: ['categories', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        return getDemoCategories();
      }
      const res = await apiRequest<{ categories: CategoryItem[] }>('/api/v1/categories');
      return res.categories;
    },
  });
}

export function useMonthlyBudgetsQuery(month?: string) {
  const { isDemoMode, displayCurrency } = useAppStore();
  const targetMonth = month ?? new Date().toISOString().slice(0, 7);

  return useQuery({
    queryKey: ['budgets', isDemoMode, displayCurrency, targetMonth],
    queryFn: async () => {
      if (isDemoMode) {
        return getDemoBudgets(displayCurrency, targetMonth);
      }
      return apiRequest<MonthlyBudgetsResponse>(`/api/v1/budgets?month=${targetMonth}`);
    },
  });
}

export function useRecentTransactionsQuery(limit = 10) {
  const isDemoMode = useAppStore((s) => s.isDemoMode);
  return useQuery({
    queryKey: ['transactions', isDemoMode, limit],
    queryFn: async () => {
      if (isDemoMode) {
        return getDemoTransactions(limit);
      }
      return apiRequest<PaginatedTransactionsResponse>(
        `/api/v1/transactions?page=1&limit=${limit}`,
      );
    },
  });
}

export function useCreditCardSummariesQuery() {
  const isDemoMode = useAppStore((s) => s.isDemoMode);
  return useQuery({
    queryKey: ['credit-cards', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        return getDemoCreditCardSummaries();
      }
      const res = await apiRequest<{ cards: CreditCardSummaryItem[] }>('/api/v1/credit-cards');
      return res.cards;
    },
  });
}

export function useCreateTransactionMutation() {
  const queryClient = useQueryClient();
  const isDemoMode = useAppStore((s) => s.isDemoMode);

  return useMutation({
    mutationFn: async (payload: {
      accountId: string;
      categoryId?: string | null;
      type: 'INCOME' | 'EXPENSE';
      amount: string;
      currency: Currency;
      merchant?: string | null;
      description?: string | null;
      transactionDate?: string;
      isRecurring?: boolean;
      recurrenceRule?: string | null;
      ingestionSource?: 'MANUAL' | 'TEXT_PASTE' | 'STATEMENT_FILE';
    }) => {
      if (isDemoMode) {
        return addDemoTransaction(payload);
      }
      const res = await apiRequest<{ transaction: unknown }>('/api/v1/transactions', {
        method: 'POST',
        body: payload,
      });
      return res.transaction;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['accounts'] });
      void queryClient.invalidateQueries({ queryKey: ['budgets'] });
      void queryClient.invalidateQueries({ queryKey: ['transactions'] });
      void queryClient.invalidateQueries({ queryKey: ['credit-cards'] });
    },
  });
}

export function usePayCreditCardMutation() {
  const queryClient = useQueryClient();
  const isDemoMode = useAppStore((s) => s.isDemoMode);

  return useMutation({
    mutationFn: async (payload: {
      cardAccountId: string;
      sourceAccountId: string;
      amount: string;
      currency: Currency;
      description?: string;
    }) => {
      if (isDemoMode) {
        payDemoCreditCard(payload);
        return { ok: true };
      }
      return apiRequest(`/api/v1/credit-cards/${payload.cardAccountId}/pay`, {
        method: 'POST',
        body: {
          sourceAccountId: payload.sourceAccountId,
          amount: payload.amount,
          currency: payload.currency,
          ...(payload.description ? { description: payload.description } : {}),
        },
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['accounts'] });
      void queryClient.invalidateQueries({ queryKey: ['credit-cards'] });
      void queryClient.invalidateQueries({ queryKey: ['transactions'] });
      void queryClient.invalidateQueries({ queryKey: ['debt-plan'] });
    },
  });
}

export function useParseNotificationTextMutation() {
  const isDemoMode = useAppStore((s) => s.isDemoMode);
  return useMutation({
    mutationFn: async (payload: { text: string }) => {
      if (isDemoMode) {
        return parseDemoNotificationText(payload.text);
      }
      return apiRequest<ParseTextResponse>('/transactions/parse-text', {
        method: 'POST',
        body: payload,
      });
    },
  });
}

export function useImportStatementPreviewMutation() {
  const { isDemoMode, displayCurrency } = useAppStore();
  return useMutation({
    mutationFn: async (payload: {
      content: string;
      format: 'CSV' | 'PDF_TEXT' | 'AUTO';
      accountId?: string | null;
      defaultCurrency?: Currency;
    }) => {
      if (isDemoMode) {
        return previewDemoStatementImport(
          payload.content,
          payload.defaultCurrency ?? displayCurrency,
        );
      }
      return apiRequest<StatementPreviewResponse>('/transactions/import-statement', {
        method: 'POST',
        body: payload,
      });
    },
  });
}
