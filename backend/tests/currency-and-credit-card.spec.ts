import { describe, expect, it } from 'vitest';
import type {
  AccountEntity,
  CategoryEntity,
  InstallmentPlanEntity,
  TransactionEntity,
} from '../src/domain/entities/index.js';
import { BudgetCalculatorService } from '../src/domain/services/budget-calculator.service.js';
import { CreditCardCycleCalculator } from '../src/domain/services/credit-card-cycle.service.js';
import { CurrencyConverterService } from '../src/domain/services/currency-converter.service.js';

describe('CurrencyConverterService (NIO <-> USD)', () => {
  it('converts USD to NIO and NIO to USD deterministically at Nicaragua reference rate 36.6243', () => {
    const usdToNio = CurrencyConverterService.convert({
      amount: '250.00',
      from: 'USD',
      to: 'NIO',
      usdToNioRate: '36.6243',
    });

    expect(usdToNio).toEqual({
      originalAmount: '250.00',
      originalCurrency: 'USD',
      convertedAmount: '9156.08',
      targetCurrency: 'NIO',
      exchangeRateUsed: '36.6243',
    });

    const nioToUsd = CurrencyConverterService.convert({
      amount: '3662.43',
      from: 'NIO',
      to: 'USD',
      usdToNioRate: '36.6243',
    });

    expect(nioToUsd.convertedAmount).toBe('100.00');
  });

  it('keeps same-currency conversions untouched and consolidates mixed NIO/USD buckets cleanly', () => {
    const same = CurrencyConverterService.convert({
      amount: '1234.56',
      from: 'NIO',
      to: 'NIO',
      usdToNioRate: '36.6243',
    });
    expect(same.convertedAmount).toBe('1234.56');

    const consolidatedNio = CurrencyConverterService.consolidateBuckets(
      [
        { amount: '1000.00', currency: 'NIO' },
        { amount: '500.00', currency: 'NIO' },
        { amount: '100.00', currency: 'USD' },
      ],
      'NIO',
      '36.6243',
    );
    expect(consolidatedNio.toFixed()).toBe('5162.43');
    expect(consolidatedNio.currency).toBe('NIO');
  });

  it('rejects non-positive exchange rates', () => {
    expect(() =>
      CurrencyConverterService.convert({
        amount: '10.00',
        from: 'USD',
        to: 'NIO',
        usdToNioRate: '0',
      }),
    ).toThrow(/greater than zero/i);
  });
});

describe('CreditCardCycleCalculator', () => {
  it('computes cycle dates before and after cutOffDay with next-month due date wrap', () => {
    // Cut-off day 15, payment due day 5 of the following month
    const beforeCutOff = CreditCardCycleCalculator.computeCycleDates(15, 5, '2026-12-10');
    expect(beforeCutOff.cycleStartDate.toISOString().slice(0, 10)).toBe('2026-11-16');
    expect(beforeCutOff.cycleCutOffDate.toISOString().slice(0, 10)).toBe('2026-12-15');
    expect(beforeCutOff.paymentDueDate.toISOString().slice(0, 10)).toBe('2027-01-05');
    expect(beforeCutOff.daysUntilDue).toBe(26);

    // On Dec 20 (past cut-off 15), the active due date to pay is Jan 5 for the closed cycle,
    // while the open purchase window is Dec 16 -> Jan 15.
    const afterCutOff = CreditCardCycleCalculator.computeCycleDates(15, 5, '2026-12-20');
    expect(afterCutOff.cycleStartDate.toISOString().slice(0, 10)).toBe('2026-12-16');
    expect(afterCutOff.cycleCutOffDate.toISOString().slice(0, 10)).toBe('2027-01-15');
    expect(afterCutOff.paymentDueDate.toISOString().slice(0, 10)).toBe('2027-01-05');
    expect(afterCutOff.daysUntilDue).toBe(16);
  });

  it('clamps cutOffDay 31 safely on February (non-leap and leap years)', () => {
    const nonLeapFeb = CreditCardCycleCalculator.computeCycleDates(31, 18, '2026-02-10');
    expect(nonLeapFeb.cycleStartDate.toISOString().slice(0, 10)).toBe('2026-02-01');
    expect(nonLeapFeb.cycleCutOffDate.toISOString().slice(0, 10)).toBe('2026-02-28');
    expect(nonLeapFeb.paymentDueDate.toISOString().slice(0, 10)).toBe('2026-02-18');
    expect(nonLeapFeb.daysUntilDue).toBe(8);

    const leapFeb = CreditCardCycleCalculator.computeCycleDates(31, 15, '2028-02-20');
    expect(leapFeb.cycleCutOffDate.toISOString().slice(0, 10)).toBe('2028-02-29');
    expect(leapFeb.paymentDueDate.toISOString().slice(0, 10)).toBe('2028-03-15');
  });

  it('calculates cycle purchases, Tasa 0 installments, noInterestPayment, minimumPayment, and availableCredit', () => {
    const card: AccountEntity = {
      id: 'card-1',
      userId: 'user-1',
      name: 'BAC Credomatic Clásica',
      institution: 'BAC',
      type: 'CREDIT_CARD',
      currency: 'NIO',
      // Spot purchases (1500.00 + 250.00) + full Tasa 0 plan principal remaining (6000.00) = 7750.00
      balance: '7750.00',
      creditLimit: '20000.00',
      cutOffDay: 15,
      paymentDueDay: 28,
      interestRate: '42.00',
      minimumPaymentPct: '5.00',
      color: '#E11D48',
      icon: 'credit-card',
      isArchived: false,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-12-01T00:00:00Z'),
    };

    const transactionsInCycle: TransactionEntity[] = [
      {
        id: 'tx-spot-1',
        userId: 'user-1',
        accountId: 'card-1',
        destinationAccountId: null,
        categoryId: 'cat-food',
        installmentPlanId: null,
        installmentNumber: null,
        type: 'EXPENSE',
        amount: '1500.00',
        currency: 'NIO',
        exchangeRateSnapshot: '36.6243',
        description: 'La Colonia',
        merchant: 'La Colonia',
        transactionDate: new Date('2026-11-25T14:00:00Z'),
        isRecurring: false,
        recurrenceRule: null,
        ingestionSource: 'MANUAL',
        rawIngestionText: null,
        createdAt: new Date('2026-11-25T14:00:00Z'),
        updatedAt: new Date('2026-11-25T14:00:00Z'),
      },
      {
        id: 'tx-spot-2',
        userId: 'user-1',
        accountId: 'card-1',
        destinationAccountId: null,
        categoryId: 'cat-food',
        installmentPlanId: null,
        installmentNumber: null,
        type: 'EXPENSE',
        amount: '250.00',
        currency: 'NIO',
        exchangeRateSnapshot: '36.6243',
        description: 'Veterinaria',
        merchant: 'PetVet',
        transactionDate: new Date('2026-12-02T10:00:00Z'),
        isRecurring: false,
        recurrenceRule: null,
        ingestionSource: 'MANUAL',
        rawIngestionText: null,
        createdAt: new Date('2026-12-02T10:00:00Z'),
        updatedAt: new Date('2026-12-02T10:00:00Z'),
      },
    ];

    const activePlans: InstallmentPlanEntity[] = [
      {
        id: 'plan-1',
        userId: 'user-1',
        accountId: 'card-1',
        categoryId: null,
        description: 'Laptop Tasa 0 (6 meses)',
        totalAmount: '6000.00',
        currency: 'NIO',
        exchangeRateSnapshot: '36.6243',
        installmentsCount: 6,
        monthlyInstallment: '1000.00',
        interestRate: '0.00',
        paidInstallments: 0,
        startDate: new Date('2026-11-20T00:00:00Z'),
        nextDueDate: null,
        status: 'ACTIVE',
        createdAt: new Date('2026-11-20T00:00:00Z'),
        updatedAt: new Date('2026-11-20T00:00:00Z'),
      },
    ];

    const summary = CreditCardCycleCalculator.calculateSummary({
      account: card,
      transactionsInCycle,
      activeInstallmentPlans: activePlans,
      fallbackUsdToNioRate: '36.6243',
      referenceDate: '2026-12-10',
    });

    expect(summary.cycleStartDate).toBe('2026-11-16');
    expect(summary.cycleCutOffDate).toBe('2026-12-15');
    expect(summary.paymentDueDate).toBe('2026-12-28');
    expect(summary.daysUntilDue).toBe(18);
    expect(summary.currentCyclePurchases).toBe('1750.00');
    expect(summary.monthlyInstallmentsDue).toBe('1000.00');
    expect(summary.futureInstallmentsPrincipal).toBe('5000.00');
    // 1750.00 spot + 1000.00 current installment = 2750.00
    expect(summary.noInterestPayment).toBe('2750.00');
    // 1000.00 installment + 5% of 1750.00 (87.50) = 1087.50
    expect(summary.minimumPayment).toBe('1087.50');
    expect(summary.availableCredit).toBe('12250.00');
    expect(summary.utilizationPercentage).toBe('38.75');
  });
});

describe('BudgetCalculatorService', () => {
  it('computes consumed percentage and alert levels across NIO and USD expenses', () => {
    const categories: CategoryEntity[] = [
      {
        id: 'cat-food',
        userId: 'user-1',
        name: 'Comida',
        type: 'EXPENSE',
        icon: 'utensils',
        color: '#F97316',
        monthlyBudget: '4000.00',
        budgetCurrency: 'NIO',
        isSystem: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: 'cat-pets',
        userId: 'user-1',
        name: 'Mascotas',
        type: 'EXPENSE',
        icon: 'paw-print',
        color: '#14B8A6',
        monthlyBudget: '50.00',
        budgetCurrency: 'USD',
        isSystem: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    const expenses: TransactionEntity[] = [
      {
        id: 'tx-1',
        userId: 'user-1',
        accountId: 'acc-1',
        destinationAccountId: null,
        categoryId: 'cat-food',
        installmentPlanId: null,
        installmentNumber: null,
        type: 'EXPENSE',
        amount: '3400.00',
        currency: 'NIO',
        exchangeRateSnapshot: '36.6243',
        description: 'Supermercado',
        merchant: null,
        transactionDate: new Date('2026-12-03T12:00:00Z'),
        isRecurring: false,
        recurrenceRule: null,
        ingestionSource: 'MANUAL',
        rawIngestionText: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: 'tx-2',
        userId: 'user-1',
        accountId: 'acc-1',
        destinationAccountId: null,
        categoryId: 'cat-pets',
        installmentPlanId: null,
        installmentNumber: null,
        type: 'EXPENSE',
        amount: '2197.46',
        currency: 'NIO',
        exchangeRateSnapshot: '36.6243',
        description: 'Alimento y vacuna',
        merchant: null,
        transactionDate: new Date('2026-12-04T12:00:00Z'),
        isRecurring: false,
        recurrenceRule: null,
        ingestionSource: 'MANUAL',
        rawIngestionText: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    const report = BudgetCalculatorService.calculateMonthlyReport({
      month: '2026-12',
      categories,
      transactions: expenses,
      preferredCurrency: 'NIO',
      usdToNioRate: '36.6243',
    });

    const food = report.categories.find((c) => c.categoryId === 'cat-food')!;
    expect(food.consumedPercentage).toBe('85.00');
    expect(food.remainingAmount).toBe('600.00');
    expect(food.alertLevel).toBe('WARNING');
    expect(food.isOverBudget).toBe(false);

    const pets = report.categories.find((c) => c.categoryId === 'cat-pets')!;
    // 2197.46 / 36.6243 = 60.00 USD on a 50.00 USD budget => 120.00%
    expect(pets.spentAmount).toBe('60.00');
    expect(pets.consumedPercentage).toBe('120.00');
    expect(pets.alertLevel).toBe('EXCEEDED');
    expect(pets.isOverBudget).toBe(true);
  });
});
