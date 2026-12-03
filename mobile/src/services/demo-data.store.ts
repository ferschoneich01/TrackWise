import type { Currency } from '../utils/formatters';
import type { AccountItem, AccountsOverviewResponse } from './finance-api';

export const DEMO_EXCHANGE_RATE = 36.6243;

export interface CategoryItem {
  id: string;
  name: string;
  type: 'INCOME' | 'EXPENSE' | 'DEBT' | 'TRANSFER';
  icon: string;
  color: string;
  monthlyBudget: string | null;
  budgetCurrency: Currency | null;
}

export interface BudgetCategoryProgress {
  categoryId: string;
  name: string;
  icon: string;
  color: string;
  budgetCurrency: Currency;
  monthlyBudget: string;
  spentAmount: string;
  remainingAmount: string;
  consumedPercentage: string;
  isOverBudget: boolean;
  alertLevel: 'SAFE' | 'WARNING' | 'EXCEEDED';
}

export interface MonthlyBudgetsResponse {
  month: string;
  preferredCurrency: Currency;
  exchangeRateUsed: string;
  summary: {
    totalBudgeted: string;
    totalSpent: string;
    totalRemaining: string;
    overallConsumedPercentage: string;
  };
  categories: BudgetCategoryProgress[];
}

export interface TransactionItem {
  id: string;
  accountId: string;
  destinationAccountId: string | null;
  categoryId: string | null;
  type: 'INCOME' | 'EXPENSE' | 'CREDIT_CARD_PAYMENT' | 'TRANSFER';
  amount: string;
  currency: Currency;
  exchangeRateSnapshot: string;
  description: string | null;
  merchant: string | null;
  transactionDate: string;
  isRecurring: boolean;
  recurrenceRule: string | null;
  ingestionSource: 'MANUAL' | 'TEXT_PASTE' | 'STATEMENT_FILE';
}

export interface PaginatedTransactionsResponse {
  items: TransactionItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CreditCardSummaryItem {
  accountId: string;
  accountName: string;
  institution: string | null;
  currency: Currency;
  cutOffDay: number;
  paymentDueDay: number;
  cycleStartDate: string;
  cycleCutOffDate: string;
  paymentDueDate: string;
  daysUntilDue: number;
  creditLimit: string;
  currentBalance: string;
  availableCredit: string;
  utilizationPercentage: string;
  currentCyclePurchases: string;
  currentCyclePayments: string;
  monthlyInstallmentsDue: string;
  futureInstallmentsPrincipal: string;
  noInterestPayment: string;
  minimumPayment: string;
  activeInstallmentPlans: Array<{
    id: string;
    description: string;
    currency: Currency;
    installmentsCount: number;
    paidInstallments: number;
    remainingInstallments: number;
    monthlyInstallmentInCardCurrency: string;
    remainingPrincipalInCardCurrency: string;
    interestRate: string;
  }>;
}

export interface ParseTextResponse {
  draft: {
    amount: string | null;
    currency: Currency;
    merchant: string | null;
    suggestedCategory: string | null;
    suggestedCategoryId: string | null;
    date: string;
    cardLast4: string | null;
    type: 'INCOME' | 'EXPENSE' | 'CREDIT_CARD_PAYMENT' | 'TRANSFER';
    description: string | null;
    matchedAccountId: string | null;
    matchedAccountName: string | null;
    ingestionSource: 'TEXT_PASTE';
  };
  meta: {
    parserUsed: 'REGEX' | 'AI_FALLBACK';
    confidence: 'HIGH' | 'MEDIUM' | 'LOW';
    detectedInstitution: 'BAC' | 'BANPRO' | 'LAFISE' | 'FICOHSA' | null;
  };
}

export interface StatementPreviewResponse {
  detectedFormat: 'CSV' | 'PDF_TEXT';
  accountId: string | null;
  summary: {
    totalParsed: number;
    readyToImportCount: number;
    duplicateCount: number;
    unparsedCount: number;
    totalAmountByCurrency: {
      NIO: string;
      USD: string;
    };
  };
  items: Array<{
    rowNumber: number;
    date: string;
    merchant: string;
    description: string;
    amount: string;
    currency: Currency;
    type: 'INCOME' | 'EXPENSE' | 'CREDIT_CARD_PAYMENT' | 'TRANSFER';
    suggestedCategory: string | null;
    suggestedCategoryId: string | null;
    isDuplicate: boolean;
    duplicateReason: 'EXISTING_TRANSACTION' | 'DUPLICATE_IN_FILE' | null;
    duplicateOfTransactionId: string | null;
    fingerprint: string;
  }>;
  unparsedLines: Array<{
    lineNumber: number;
    rawLine: string;
    reason: string;
  }>;
}

function convert(amount: number, from: Currency, to: Currency): number {
  if (from === to) return amount;
  return from === 'USD' ? amount * DEMO_EXCHANGE_RATE : amount / DEMO_EXCHANGE_RATE;
}

function normalizeMerchant(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const currentMonth = new Date().toISOString().slice(0, 7);

// Stateful in-memory ledger used exclusively in Demo Mode so Quick Add, Card Payments,
// Budgets, and Statement Duplicate Detection feel 100% live and consistent.
const demoAccounts: AccountItem[] = [
  {
    id: 'demo-bank-1',
    name: 'Planilla LAFISE C$',
    institution: 'LAFISE',
    type: 'BANK_ACCOUNT',
    currency: 'NIO',
    balance: '24500.00',
    creditLimit: null,
    cutOffDay: null,
    paymentDueDay: null,
    interestRate: null,
  },
  {
    id: 'demo-cash-1',
    name: 'Efectivo Córdobas',
    institution: null,
    type: 'CASH',
    currency: 'NIO',
    balance: '3200.00',
    creditLimit: null,
    cutOffDay: null,
    paymentDueDay: null,
    interestRate: null,
  },
  {
    id: 'demo-card-1',
    name: 'Visa Clásica BAC *4532',
    institution: 'BAC',
    type: 'CREDIT_CARD',
    currency: 'NIO',
    balance: '14500.00',
    creditLimit: '35000.00',
    cutOffDay: 15,
    paymentDueDay: 28,
    interestRate: '45.00',
  },
  {
    id: 'demo-card-2',
    name: 'Mastercard Banpro *3344',
    institution: 'Banpro',
    type: 'CREDIT_CARD',
    currency: 'USD',
    balance: '185.00',
    creditLimit: '1000.00',
    cutOffDay: 10,
    paymentDueDay: 25,
    interestRate: '28.00',
  },
];

const demoCategories: CategoryItem[] = [
  {
    id: 'demo-cat-food',
    name: 'Comida',
    type: 'EXPENSE',
    icon: 'restaurant-outline',
    color: '#F97316',
    monthlyBudget: '6500.00',
    budgetCurrency: 'NIO',
  },
  {
    id: 'demo-cat-pets',
    name: 'Mascotas',
    type: 'EXPENSE',
    icon: 'paw-outline',
    color: '#14B8A6',
    monthlyBudget: '2000.00',
    budgetCurrency: 'NIO',
  },
  {
    id: 'demo-cat-transport',
    name: 'Transporte',
    type: 'EXPENSE',
    icon: 'car-outline',
    color: '#3B82F6',
    monthlyBudget: '3000.00',
    budgetCurrency: 'NIO',
  },
  {
    id: 'demo-cat-home',
    name: 'Hogar',
    type: 'EXPENSE',
    icon: 'home-outline',
    color: '#8B5CF6',
    monthlyBudget: '4500.00',
    budgetCurrency: 'NIO',
  },
  {
    id: 'demo-cat-health',
    name: 'Salud',
    type: 'EXPENSE',
    icon: 'medkit-outline',
    color: '#EF4444',
    monthlyBudget: '1800.00',
    budgetCurrency: 'NIO',
  },
  {
    id: 'demo-cat-salary',
    name: 'Salario',
    type: 'INCOME',
    icon: 'wallet-outline',
    color: '#10B981',
    monthlyBudget: null,
    budgetCurrency: null,
  },
];

const demoTransactions: TransactionItem[] = [
  {
    id: 'demo-tx-1',
    accountId: 'demo-card-1',
    destinationAccountId: null,
    categoryId: 'demo-cat-food',
    type: 'EXPENSE',
    amount: '2450.75',
    currency: 'NIO',
    exchangeRateSnapshot: DEMO_EXCHANGE_RATE.toFixed(4),
    description: 'Supermercado quincenal',
    merchant: 'La Colonia',
    transactionDate: `${currentMonth}-02`,
    isRecurring: false,
    recurrenceRule: null,
    ingestionSource: 'TEXT_PASTE',
  },
  {
    id: 'demo-tx-2',
    accountId: 'demo-bank-1',
    destinationAccountId: null,
    categoryId: 'demo-cat-pets',
    type: 'EXPENSE',
    amount: '1680.00',
    currency: 'NIO',
    exchangeRateSnapshot: DEMO_EXCHANGE_RATE.toFixed(4),
    description: 'Alimento y desparasitante',
    merchant: 'Veterinaria Mascotas Felices',
    transactionDate: `${currentMonth}-03`,
    isRecurring: true,
    recurrenceRule: 'MONTHLY',
    ingestionSource: 'MANUAL',
  },
  {
    id: 'demo-tx-3',
    accountId: 'demo-cash-1',
    destinationAccountId: null,
    categoryId: 'demo-cat-transport',
    type: 'EXPENSE',
    amount: '1200.00',
    currency: 'NIO',
    exchangeRateSnapshot: DEMO_EXCHANGE_RATE.toFixed(4),
    description: 'Combustible semana',
    merchant: 'Gasolinera UNO',
    transactionDate: `${currentMonth}-04`,
    isRecurring: false,
    recurrenceRule: null,
    ingestionSource: 'MANUAL',
  },
  {
    id: 'demo-tx-4',
    accountId: 'demo-bank-1',
    destinationAccountId: null,
    categoryId: 'demo-cat-home',
    type: 'EXPENSE',
    amount: '2850.00',
    currency: 'NIO',
    exchangeRateSnapshot: DEMO_EXCHANGE_RATE.toFixed(4),
    description: 'Internet y energía',
    merchant: 'Disnorte / Claro',
    transactionDate: `${currentMonth}-01`,
    isRecurring: true,
    recurrenceRule: 'MONTHLY',
    ingestionSource: 'MANUAL',
  },
  {
    id: 'demo-tx-5',
    accountId: 'demo-card-2',
    destinationAccountId: null,
    categoryId: 'demo-cat-food',
    type: 'EXPENSE',
    amount: '68.50',
    currency: 'USD',
    exchangeRateSnapshot: DEMO_EXCHANGE_RATE.toFixed(4),
    description: 'Compras del mes',
    merchant: 'PriceSmart Managua',
    transactionDate: `${currentMonth}-02`,
    isRecurring: false,
    recurrenceRule: null,
    ingestionSource: 'TEXT_PASTE',
  },
];

export function getDemoAccountsOverview(preferredCurrency: Currency): AccountsOverviewResponse {
  let liquid = 0;
  let debt = 0;
  for (const acc of demoAccounts) {
    const val = convert(Number(acc.balance), acc.currency, preferredCurrency);
    if (acc.type === 'CREDIT_CARD') debt += val;
    else liquid += val;
  }

  return {
    preferredCurrency,
    exchangeRateUsed: DEMO_EXCHANGE_RATE.toFixed(4),
    totalLiquidBalance: liquid.toFixed(2),
    totalCreditCardDebt: debt.toFixed(2),
    netWorth: (liquid - debt).toFixed(2),
    accounts: demoAccounts.map((a) => ({ ...a })),
  };
}

export function getDemoCategories(): CategoryItem[] {
  return demoCategories.map((c) => ({ ...c }));
}

export function getDemoTransactions(limit = 20): PaginatedTransactionsResponse {
  const sorted = [...demoTransactions].sort((a, b) =>
    b.transactionDate.localeCompare(a.transactionDate),
  );
  const sliced = sorted.slice(0, limit);
  return {
    items: sliced,
    total: sorted.length,
    page: 1,
    limit,
    totalPages: Math.max(1, Math.ceil(sorted.length / limit)),
  };
}

export function getDemoBudgets(
  preferredCurrency: Currency,
  month = currentMonth,
): MonthlyBudgetsResponse {
  const budgeted = demoCategories.filter((c) => c.monthlyBudget && Number(c.monthlyBudget) > 0);
  let totalBudgetedPref = 0;
  let totalSpentPref = 0;

  const categories: BudgetCategoryProgress[] = budgeted.map((cat) => {
    const bCurr = cat.budgetCurrency ?? preferredCurrency;
    const budgetNum = Number(cat.monthlyBudget ?? '0');

    const spentNum = demoTransactions
      .filter((tx) => tx.type === 'EXPENSE' && tx.categoryId === cat.id)
      .reduce((acc, tx) => acc + convert(Number(tx.amount), tx.currency, bCurr), 0);

    const remaining = budgetNum - spentNum;
    const pct = budgetNum > 0 ? (spentNum / budgetNum) * 100 : 0;
    const isOverBudget = spentNum > budgetNum;
    const alertLevel: BudgetCategoryProgress['alertLevel'] = isOverBudget
      ? 'EXCEEDED'
      : pct >= 80
        ? 'WARNING'
        : 'SAFE';

    totalBudgetedPref += convert(budgetNum, bCurr, preferredCurrency);
    totalSpentPref += convert(spentNum, bCurr, preferredCurrency);

    return {
      categoryId: cat.id,
      name: cat.name,
      icon: cat.icon,
      color: cat.color,
      budgetCurrency: bCurr,
      monthlyBudget: budgetNum.toFixed(2),
      spentAmount: spentNum.toFixed(2),
      remainingAmount: remaining.toFixed(2),
      consumedPercentage: pct.toFixed(2),
      isOverBudget,
      alertLevel,
    };
  });

  const overallPct = totalBudgetedPref > 0 ? (totalSpentPref / totalBudgetedPref) * 100 : 0;

  return {
    month,
    preferredCurrency,
    exchangeRateUsed: DEMO_EXCHANGE_RATE.toFixed(4),
    summary: {
      totalBudgeted: totalBudgetedPref.toFixed(2),
      totalSpent: totalSpentPref.toFixed(2),
      totalRemaining: (totalBudgetedPref - totalSpentPref).toFixed(2),
      overallConsumedPercentage: overallPct.toFixed(2),
    },
    categories,
  };
}

export function getDemoCreditCardSummaries(): CreditCardSummaryItem[] {
  const now = new Date();
  const year = now.getUTCFullYear();
  const monthStr = now.toISOString().slice(0, 7);
  const prevMonthDate = new Date(Date.UTC(year, now.getUTCMonth() - 1, 16));

  return demoAccounts
    .filter((acc) => acc.type === 'CREDIT_CARD')
    .map((card) => {
      const limit = Number(card.creditLimit ?? '0');
      const balance = Number(card.balance);
      const available = Math.max(0, limit - balance);
      const util = limit > 0 ? (balance / limit) * 100 : 0;
      const isBac = card.id === 'demo-card-1';
      const monthlyInst = isBac ? 1500 : 0;
      const futurePrincipal = isBac ? 7500 : 0;
      const noInterest = Math.max(0, balance - futurePrincipal);
      const spotPurchases = Math.max(0, noInterest - monthlyInst);
      const minPay = Math.min(noInterest, monthlyInst + spotPurchases * 0.05);

      return {
        accountId: card.id,
        accountName: card.name,
        institution: card.institution,
        currency: card.currency,
        cutOffDay: card.cutOffDay ?? 15,
        paymentDueDay: card.paymentDueDay ?? 28,
        cycleStartDate: prevMonthDate.toISOString().slice(0, 10),
        cycleCutOffDate: `${monthStr}-${String(card.cutOffDay ?? 15).padStart(2, '0')}`,
        paymentDueDate: `${monthStr}-${String(card.paymentDueDay ?? 28).padStart(2, '0')}`,
        daysUntilDue: isBac ? 12 : 9,
        creditLimit: limit.toFixed(2),
        currentBalance: balance.toFixed(2),
        availableCredit: available.toFixed(2),
        utilizationPercentage: util.toFixed(2),
        currentCyclePurchases: spotPurchases.toFixed(2),
        currentCyclePayments: '0.00',
        monthlyInstallmentsDue: monthlyInst.toFixed(2),
        futureInstallmentsPrincipal: futurePrincipal.toFixed(2),
        noInterestPayment: noInterest.toFixed(2),
        minimumPayment: minPay.toFixed(2),
        activeInstallmentPlans: isBac
          ? [
              {
                id: 'demo-plan-1',
                description: 'Laptop Trabajo (Tasa 0 - 6 cuotas)',
                currency: 'NIO',
                installmentsCount: 6,
                paidInstallments: 1,
                remainingInstallments: 5,
                monthlyInstallmentInCardCurrency: '1500.00',
                remainingPrincipalInCardCurrency: '7500.00',
                interestRate: '0.00',
              },
            ]
          : [],
      };
    });
}

export function addDemoTransaction(input: {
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
}): TransactionItem {
  const acc = demoAccounts.find((a) => a.id === input.accountId) ?? demoAccounts[0]!;
  const amtInAcc = convert(Number(input.amount), input.currency, acc.currency);
  const currentBal = Number(acc.balance);

  if (acc.type === 'CREDIT_CARD') {
    acc.balance =
      input.type === 'EXPENSE'
        ? (currentBal + amtInAcc).toFixed(2)
        : Math.max(0, currentBal - amtInAcc).toFixed(2);
  } else {
    acc.balance =
      input.type === 'INCOME'
        ? (currentBal + amtInAcc).toFixed(2)
        : Math.max(0, currentBal - amtInAcc).toFixed(2);
  }

  const created: TransactionItem = {
    id: `demo-tx-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    accountId: acc.id,
    destinationAccountId: null,
    categoryId: input.categoryId ?? null,
    type: input.type,
    amount: Number(input.amount).toFixed(2),
    currency: input.currency,
    exchangeRateSnapshot: DEMO_EXCHANGE_RATE.toFixed(4),
    description: input.description ?? input.merchant ?? 'Movimiento rápido',
    merchant: input.merchant ?? input.description ?? null,
    transactionDate: (input.transactionDate ?? new Date().toISOString()).slice(0, 10),
    isRecurring: input.isRecurring ?? false,
    recurrenceRule: input.recurrenceRule ?? null,
    ingestionSource: input.ingestionSource ?? 'MANUAL',
  };

  demoTransactions.unshift(created);
  return created;
}

export function payDemoCreditCard(input: {
  cardAccountId: string;
  sourceAccountId: string;
  amount: string;
  currency: Currency;
}): void {
  const card = demoAccounts.find((a) => a.id === input.cardAccountId);
  const source = demoAccounts.find((a) => a.id === input.sourceAccountId);
  if (!card || !source) {
    throw new Error('Cuenta origen o tarjeta no encontrada.');
  }

  const debitInSource = convert(Number(input.amount), input.currency, source.currency);
  const creditInCard = convert(Number(input.amount), input.currency, card.currency);

  if (Number(source.balance) < debitInSource) {
    throw new Error('Fondos insuficientes en la cuenta de débito/efectivo seleccionada.');
  }

  source.balance = (Number(source.balance) - debitInSource).toFixed(2);
  card.balance = Math.max(0, Number(card.balance) - creditInCard).toFixed(2);

  demoTransactions.unshift({
    id: `demo-pay-${Date.now()}`,
    accountId: source.id,
    destinationAccountId: card.id,
    categoryId: null,
    type: 'CREDIT_CARD_PAYMENT',
    amount: Number(input.amount).toFixed(2),
    currency: input.currency,
    exchangeRateSnapshot: DEMO_EXCHANGE_RATE.toFixed(4),
    description: `Pago tarjeta ${card.name}`,
    merchant: card.name,
    transactionDate: new Date().toISOString().slice(0, 10),
    isRecurring: false,
    recurrenceRule: null,
    ingestionSource: 'MANUAL',
  });
}

export function parseDemoNotificationText(rawText: string): ParseTextResponse {
  const nioMatch = /(?:C\$|NIO|COR)\s*([\d.,]+)/i.exec(rawText);
  const usdMatch = /(?:US\$|USD|\$)\s*([\d.,]+)/i.exec(rawText);
  const currency: Currency = nioMatch ? 'NIO' : usdMatch ? 'USD' : 'NIO';
  const rawNum = (nioMatch?.[1] ?? usdMatch?.[1] ?? '0').replace(/,/g, '');
  const amountNum = Number(rawNum);
  const amount = Number.isFinite(amountNum) && amountNum > 0 ? amountNum.toFixed(2) : null;

  const last4Match = /(?:tarjeta|terminaci[oó]n|terminada\s+en|\*{1,4}|XX)\s*(\d{4})\b/i.exec(
    rawText,
  );
  const cardLast4 = last4Match?.[1] ?? null;

  const merchantMatch =
    /(?:en|comercio:)\s+([A-ZÀ-ÿ0-9][A-ZÀ-ÿ0-9\s.&'-]{2,45}?)(?=\s+(?:por|el|fecha|con\s+tarjeta|tarjeta|$)|[.,\n]|$)/i.exec(
      rawText,
    );
  const merchant = merchantMatch?.[1]?.trim() ?? 'Comercio detectado';

  const dateMatch = /\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/.exec(rawText);
  const dateIso = dateMatch
    ? `${Number(dateMatch[3]) < 100 ? 2000 + Number(dateMatch[3]) : Number(dateMatch[3])}-${String(
        Number(dateMatch[2]),
      ).padStart(2, '0')}-${String(Number(dateMatch[1])).padStart(2, '0')}`
    : new Date().toISOString().slice(0, 10);

  const lower = rawText.toLowerCase();
  const detectedInstitution = lower.includes('bac')
    ? 'BAC'
    : lower.includes('banpro')
      ? 'BANPRO'
      : lower.includes('lafise')
        ? 'LAFISE'
        : lower.includes('ficohsa')
          ? 'FICOHSA'
          : null;

  const mNorm = normalizeMerchant(merchant);
  const matchedCat = mNorm.includes('vet') || mNorm.includes('mascota')
    ? demoCategories.find((c) => c.id === 'demo-cat-pets')
    : mNorm.includes('farmacia') || mNorm.includes('kielsa')
      ? demoCategories.find((c) => c.id === 'demo-cat-health')
      : mNorm.includes('uber') || mNorm.includes('gasolinera') || mNorm.includes('uno')
        ? demoCategories.find((c) => c.id === 'demo-cat-transport')
        : demoCategories.find((c) => c.id === 'demo-cat-food');

  const matchedAccount = cardLast4
    ? demoAccounts.find((a) => a.name.includes(cardLast4)) ?? demoAccounts[2]
    : demoAccounts[0];

  return {
    draft: {
      amount,
      currency,
      merchant,
      suggestedCategory: matchedCat?.name ?? 'Comida',
      suggestedCategoryId: matchedCat?.id ?? null,
      date: dateIso,
      cardLast4,
      type: 'EXPENSE',
      description: merchant,
      matchedAccountId: matchedAccount?.id ?? null,
      matchedAccountName: matchedAccount?.name ?? null,
      ingestionSource: 'TEXT_PASTE',
    },
    meta: {
      parserUsed: amount ? 'REGEX' : 'AI_FALLBACK',
      confidence: amount ? 'HIGH' : 'LOW',
      detectedInstitution,
    },
  };
}

export function previewDemoStatementImport(
  content: string,
  defaultCurrency: Currency,
): StatementPreviewResponse {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const existingFps = new Map<string, string>();
  for (const tx of demoTransactions) {
    const fp = `${tx.transactionDate}|${tx.currency}|${Number(tx.amount).toFixed(2)}|${normalizeMerchant(
      tx.merchant ?? tx.description ?? '',
    )}`;
    existingFps.set(fp, tx.id);
  }

  const seenInFile = new Set<string>();
  const items: StatementPreviewResponse['items'] = [];
  const unparsedLines: StatementPreviewResponse['unparsedLines'] = [];
  let dupCount = 0;
  let totalNio = 0;
  let totalUsd = 0;

  lines.forEach((raw, idx) => {
    if (idx === 0 && /fecha|date|comercio|monto/i.test(raw)) return;
    const cols = raw.split(/[,;]/).map((c) => c.replace(/^"|"$/g, '').trim());
    if (cols.length < 3) {
      unparsedLines.push({ lineNumber: idx + 1, rawLine: raw, reason: 'Formato no reconocido' });
      return;
    }

    const dm = /\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/.exec(cols[0] ?? '');
    const iso = dm
      ? `${Number(dm[3]) < 100 ? 2000 + Number(dm[3]) : Number(dm[3])}-${String(
          Number(dm[2]),
        ).padStart(2, '0')}-${String(Number(dm[1])).padStart(2, '0')}`
      : (cols[0] ?? '').slice(0, 10);
    const merchant = cols[1] ?? 'Comercio';
    const amt = Number((cols[2] ?? '0').replace(/[^0-9.]/g, ''));
    const currRaw = (cols[3] ?? '').toUpperCase();
    const currency: Currency = currRaw.includes('USD') || currRaw.includes('$')
      ? 'USD'
      : currRaw.includes('NIO') || currRaw.includes('C$')
        ? 'NIO'
        : defaultCurrency;

    if (!Number.isFinite(amt) || amt <= 0) {
      unparsedLines.push({ lineNumber: idx + 1, rawLine: raw, reason: 'Monto inválido' });
      return;
    }

    const fixedAmt = amt.toFixed(2);
    const fp = `${iso}|${currency}|${fixedAmt}|${normalizeMerchant(merchant)}`;
    const existingId = existingFps.get(fp) ?? null;

    let isDuplicate = false;
    let duplicateReason: 'EXISTING_TRANSACTION' | 'DUPLICATE_IN_FILE' | null = null;
    if (existingId) {
      isDuplicate = true;
      duplicateReason = 'EXISTING_TRANSACTION';
    } else if (seenInFile.has(fp)) {
      isDuplicate = true;
      duplicateReason = 'DUPLICATE_IN_FILE';
    } else {
      seenInFile.add(fp);
    }

    if (isDuplicate) {
      dupCount++;
    } else if (currency === 'NIO') {
      totalNio += amt;
    } else {
      totalUsd += amt;
    }

    const mNorm = normalizeMerchant(merchant);
    const cat = mNorm.includes('vet') || mNorm.includes('mascota')
      ? demoCategories[1]
      : mNorm.includes('farmacia') || mNorm.includes('kielsa')
        ? demoCategories[4]
        : mNorm.includes('gasolinera') || mNorm.includes('uber')
          ? demoCategories[2]
          : demoCategories[0];

    items.push({
      rowNumber: idx + 1,
      date: iso,
      merchant,
      description: merchant,
      amount: fixedAmt,
      currency,
      type: 'EXPENSE',
      suggestedCategory: cat?.name ?? null,
      suggestedCategoryId: cat?.id ?? null,
      isDuplicate,
      duplicateReason,
      duplicateOfTransactionId: existingId,
      fingerprint: fp,
    });
  });

  return {
    detectedFormat: 'CSV',
    accountId: demoAccounts[0]?.id ?? null,
    summary: {
      totalParsed: items.length,
      readyToImportCount: items.length - dupCount,
      duplicateCount: dupCount,
      unparsedCount: unparsedLines.length,
      totalAmountByCurrency: {
        NIO: totalNio.toFixed(2),
        USD: totalUsd.toFixed(2),
      },
    },
    items,
    unparsedLines,
  };
}
