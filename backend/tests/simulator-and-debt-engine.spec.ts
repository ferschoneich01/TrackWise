import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';
import type {
  AccountEntity,
  CategoryEntity,
  IncomeSourceEntity,
  InstallmentPlanEntity,
  TransactionEntity,
} from '../src/domain/entities/index.js';
import { DebtPayoffCalculatorService } from '../src/domain/services/debt-payoff.service.js';
import { PiiSanitizer } from '../src/domain/services/pii-sanitizer.service.js';
import { PurchaseSimulatorService } from '../src/domain/services/purchase-simulator.service.js';

function makeAccount(overrides: Partial<AccountEntity>): AccountEntity {
  return {
    id: 'acc-default',
    userId: 'user-1',
    name: 'Cuenta Principal',
    institution: 'LAFISE',
    type: 'BANK_ACCOUNT',
    currency: 'NIO',
    balance: '10000.00',
    creditLimit: null,
    cutOffDay: null,
    paymentDueDay: null,
    interestRate: null,
    minimumPaymentPct: null,
    color: null,
    icon: null,
    isArchived: false,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    ...overrides,
  };
}

function makeIncome(overrides: Partial<IncomeSourceEntity>): IncomeSourceEntity {
  return {
    id: 'inc-1',
    userId: 'user-1',
    targetAccountId: 'acc-debit',
    name: 'Salario Quincenal',
    amount: '15000.00',
    currency: 'NIO',
    frequency: 'BIWEEKLY',
    paymentDays: [15, 30],
    isActive: true,
    notes: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    ...overrides,
  };
}

function makeCategory(overrides: Partial<CategoryEntity>): CategoryEntity {
  return {
    id: 'cat-1',
    userId: 'user-1',
    name: 'Comida',
    type: 'EXPENSE',
    icon: 'utensils',
    color: '#F97316',
    monthlyBudget: '5000.00',
    budgetCurrency: 'NIO',
    isSystem: false,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    ...overrides,
  };
}

function makeRecurringExpense(overrides: Partial<TransactionEntity>): TransactionEntity {
  return {
    id: 'tx-rec-1',
    userId: 'user-1',
    accountId: 'acc-debit',
    destinationAccountId: null,
    categoryId: null,
    installmentPlanId: null,
    installmentNumber: null,
    type: 'EXPENSE',
    amount: '4000.00',
    currency: 'NIO',
    exchangeRateSnapshot: '36.6243',
    description: 'Alquiler',
    merchant: null,
    transactionDate: new Date('2026-12-01T00:00:00Z'),
    isRecurring: true,
    recurrenceRule: 'MONTHLY',
    ingestionSource: 'MANUAL',
    rawIngestionText: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    ...overrides,
  };
}

describe('PurchaseSimulatorService', () => {
  it('projects 6 months of cashflow for CASH vs CREDIT_INSTALLMENTS without double-counting budgeted categories', () => {
    const debitAccount = makeAccount({ id: 'acc-debit', balance: '20000.00' });
    const cardAccount = makeAccount({
      id: 'acc-card',
      name: 'Visa BAC',
      type: 'CREDIT_CARD',
      currency: 'NIO',
      balance: '2000.00',
      creditLimit: '30000.00',
      cutOffDay: 15,
      paymentDueDay: 28,
      interestRate: '36.00',
      minimumPaymentPct: '5.00',
    });

    const incomes = [makeIncome({ amount: '15000.00', frequency: 'BIWEEKLY', paymentDays: [15, 30] })]; // 30,000/mo
    const categories = [
      makeCategory({ id: 'cat-food', name: 'Comida', monthlyBudget: '5000.00' }),
    ];
    const recurringExpenses = [
      // Uncategorized fixed expense: 4000
      makeRecurringExpense({ id: 'tx-rent', categoryId: null, amount: '4000.00' }),
      // Recurring inside Comida (1200) must NOT double-count on top of the 5000 Comida budget
      makeRecurringExpense({ id: 'tx-meal-plan', categoryId: 'cat-food', amount: '1200.00', description: 'Almuerzos' }),
    ];
    const activePlans: InstallmentPlanEntity[] = [
      {
        id: 'plan-existing',
        userId: 'user-1',
        accountId: 'acc-card',
        categoryId: null,
        description: 'Silla',
        totalAmount: '3000.00',
        currency: 'NIO',
        exchangeRateSnapshot: '36.6243',
        installmentsCount: 3,
        monthlyInstallment: '1000.00',
        interestRate: '0.00',
        paidInstallments: 0,
        startDate: new Date('2026-12-01T00:00:00Z'),
        nextDueDate: null,
        status: 'ACTIVE',
        createdAt: new Date('2026-12-01T00:00:00Z'),
        updatedAt: new Date('2026-12-01T00:00:00Z'),
      },
    ];

    const cashResult = PurchaseSimulatorService.simulate({
      amount: '6000.00',
      currency: 'NIO',
      paymentMethod: 'CASH',
      installmentsCount: 1,
      monthlyInterestRate: '0.00',
      description: 'Televisor',
      preferredCurrency: 'NIO',
      usdToNioRate: '36.6243',
      accounts: [debitAccount, cardAccount],
      incomeSources: incomes,
      categories,
      recurringExpenses,
      activeInstallmentPlans: activePlans,
      horizonMonths: 6,
      referenceDate: '2026-12-02',
    });

    expect(cashResult.horizonMonths).toBe(6);
    expect(cashResult.monthlyProjections).toHaveLength(6);
    // Month 0 outflows before purchase: fixed (4000 + 1200 = 5200) + remaining budget reserve (5000 - 1200 = 3800) + existing plan (1000) = 10,000
    // Month 0 income: 30,000 -> baseline net = +20,000 -> baseline ending = 40,000
    // With 6,000 CASH purchase in month 0 -> withPurchase ending = 34,000
    const m0 = cashResult.monthlyProjections[0]!;
    expect(m0.month).toBe('2026-12');
    expect(m0.projectedIncome).toBe('30000.00');
    expect(m0.fixedExpenses).toBe('5200.00');
    expect(m0.budgetReserve).toBe('3800.00');
    expect(m0.existingInstallments).toBe('1000.00');
    expect(m0.purchaseImpact).toBe('6000.00');
    expect(m0.baselineEndingBalance).toBe('40000.00');
    expect(m0.withPurchaseEndingBalance).toBe('34000.00');
    expect(m0.paycheckEvents).toHaveLength(2);
    expect(cashResult.riskAssessment.level).toBe('MEDIUM'); // 16000 / 30000 = 53.33%

    // Verify chartData arrays align with 6 months
    expect(cashResult.chartData.labels).toHaveLength(6);
    expect(cashResult.chartData.baselineBalanceSeries[0]).toBe(40000);
    expect(cashResult.chartData.simulatedBalanceSeries[0]).toBe(34000);

    // Installments with 2.00% monthly interest over 3 months
    const creditResult = PurchaseSimulatorService.simulate({
      amount: '6000.00',
      currency: 'NIO',
      paymentMethod: 'CREDIT_INSTALLMENTS',
      installmentsCount: 3,
      monthlyInterestRate: '2.00',
      cardAccount,
      preferredCurrency: 'NIO',
      usdToNioRate: '36.6243',
      accounts: [debitAccount, cardAccount],
      incomeSources: incomes,
      categories,
      recurringExpenses,
      activeInstallmentPlans: activePlans,
      horizonMonths: 6,
      referenceDate: '2026-12-02',
    });

    // Amortization: 6000 * (0.02 * 1.02^3) / (1.02^3 - 1) = 2080.53 / month
    expect(creditResult.purchase.monthlyInstallment).toBe('2080.53');
    expect(creditResult.purchase.totalPayable).toBe('6241.59');
    expect(creditResult.purchase.totalInterest).toBe('241.59');
    expect(creditResult.purchase.cardImpact?.fitsWithinCreditLimit).toBe(true);
    expect(creditResult.monthlyProjections[0]!.purchaseImpact).toBe('2080.53');
    expect(creditResult.monthlyProjections[3]!.purchaseImpact).toBe('0.00');
    expect(creditResult.riskAssessment.level).toBe('LOW'); // 12080.53 / 30000 = 40.27%
  });

  it('flags HIGH risk when purchase triggers liquidity deficit or exceeds card credit limit', () => {
    const lowCash = makeAccount({ id: 'acc-debit', balance: '500.00' });
    const tightCard = makeAccount({
      id: 'acc-card',
      type: 'CREDIT_CARD',
      currency: 'USD',
      balance: '450.00',
      creditLimit: '500.00',
      cutOffDay: 10,
      paymentDueDay: 25,
    });

    const result = PurchaseSimulatorService.simulate({
      amount: '100.00',
      currency: 'USD',
      paymentMethod: 'CREDIT_INSTALLMENTS',
      installmentsCount: 3,
      monthlyInterestRate: '0.00',
      cardAccount: tightCard,
      preferredCurrency: 'NIO',
      usdToNioRate: '36.6243',
      accounts: [lowCash, tightCard],
      incomeSources: [makeIncome({ amount: '5000.00', frequency: 'MONTHLY', paymentDays: [1] })],
      categories: [],
      recurringExpenses: [makeRecurringExpense({ amount: '4500.00' })],
      activeInstallmentPlans: [],
      horizonMonths: 6,
      referenceDate: '2026-12-02',
    });

    expect(result.purchase.cardImpact?.fitsWithinCreditLimit).toBe(false);
    expect(result.riskAssessment.exceedsCreditLimit).toBe(true);
    expect(result.riskAssessment.level).toBe('HIGH');
  });
});

describe('DebtPayoffCalculatorService (Avalanche vs Snowball)', () => {
  it('produces lower total interest with Avalanche and faster first-debt payoff with Snowball, splitting monthly payments exactly across paychecks', () => {
    const smallLowRateCard = makeAccount({
      id: 'card-small',
      name: 'Tarjeta Tienda',
      type: 'CREDIT_CARD',
      currency: 'NIO',
      balance: '3000.00',
      creditLimit: '10000.00',
      cutOffDay: 10,
      paymentDueDay: 25,
      interestRate: '18.00',
      minimumPaymentPct: '5.00',
    });

    const largeHighRateCard = makeAccount({
      id: 'card-high',
      name: 'Tarjeta Oro',
      type: 'CREDIT_CARD',
      currency: 'NIO',
      balance: '18000.00',
      creditLimit: '30000.00',
      cutOffDay: 15,
      paymentDueDay: 28,
      interestRate: '48.00',
      minimumPaymentPct: '5.00',
    });

    const result = DebtPayoffCalculatorService.generateComparison({
      preferredCurrency: 'NIO',
      usdToNioRate: '36.6243',
      creditCards: [smallLowRateCard, largeHighRateCard],
      incomeSources: [makeIncome({ amount: '16000.00', frequency: 'BIWEEKLY', paymentDays: [15, 30] })],
      categories: [],
      recurringExpenses: [],
      activeInstallmentPlans: [],
      monthlySurplusOverride: '2500.00',
      maxMonths: 48,
      referenceDate: '2026-12-02',
    });

    expect(result.avalanche.isFullyPaidOff).toBe(true);
    expect(result.snowball.isFullyPaidOff).toBe(true);

    // Avalanche must pay strictly less or equal total interest than Snowball
    const avalancheInterest = new Decimal(result.avalanche.totalInterestPaid);
    const snowballInterest = new Decimal(result.snowball.totalInterestPaid);
    expect(avalancheInterest.lte(snowballInterest)).toBe(true);
    expect(new Decimal(result.comparison.interestSavedByAvalanche).gt(0)).toBe(true);

    // Snowball clears the small card sooner than Avalanche
    expect(result.snowball.firstDebtClearedMonth).not.toBeNull();
    expect(result.avalanche.firstDebtClearedMonth).not.toBeNull();
    expect(result.snowball.firstDebtClearedMonth!).toBeLessThanOrEqual(
      result.avalanche.firstDebtClearedMonth!,
    );

    // Every paycheck allocation inside month 1 must sum to the exact cent of that debt's payment
    const m1 = result.avalanche.monthlySchedule[0]!;
    for (const debtStep of m1.debtPayments) {
      const splitSum = debtStep.paycheckAllocations.reduce(
        (acc, p) => acc.plus(p.amount),
        new Decimal(0),
      );
      expect(splitSum.toFixed(2)).toBe(debtStep.payment);
      expect(debtStep.paycheckAllocations.length).toBe(2);
    }
  });
});

describe('PiiSanitizer', () => {
  it('strips user names, emails, card numbers, Nicaraguan IDs, and anonymizes debts cleanly', () => {
    const scrubbed = PiiSanitizer.scrubText(
      'Compra de Lucía Chamorro (lucia.chamorro@gmail.com) con tarjeta 4532-8901-2345-6789 y cédula 001-150595-0012A',
      ['Lucía Chamorro', 'Visa BAC 6789'],
    );

    expect(scrubbed).not.toContain('Lucía');
    expect(scrubbed).not.toContain('Chamorro');
    expect(scrubbed).not.toContain('lucia.chamorro@gmail.com');
    expect(scrubbed).not.toContain('4532');
    expect(scrubbed).not.toContain('6789');
    expect(scrubbed).not.toContain('001-150595-0012A');

    const { anonymizedDebts, aliasToOriginal } = PiiSanitizer.anonymizeDebts([
      {
        accountId: '11111111-1111-4111-8111-111111111111',
        accountName: 'BAC Platinum 9988',
        balance: '5000.00',
        annualInterestRate: '42.00',
      },
    ]);

    expect(anonymizedDebts[0]!.alias).toBe('DEBT_1');
    expect(JSON.stringify(anonymizedDebts)).not.toContain('BAC Platinum');
    expect(JSON.stringify(anonymizedDebts)).not.toContain('11111111');
    expect(aliasToOriginal.get('DEBT_1')).toEqual({
      accountId: '11111111-1111-4111-8111-111111111111',
      accountName: 'BAC Platinum 9988',
    });
  });
});
