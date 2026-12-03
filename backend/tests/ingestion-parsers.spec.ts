import { describe, expect, it } from 'vitest';
import type { CategoryEntity, TransactionEntity } from '../src/domain/entities/index.js';
import { BankNotificationParserService } from '../src/domain/services/bank-notification-parser.service.js';
import { CategoryMatcherService } from '../src/domain/services/category-matcher.service.js';
import { StatementParserService } from '../src/domain/services/statement-parser.service.js';

function makeCategories(): CategoryEntity[] {
  const now = new Date('2026-01-01T00:00:00Z');
  return [
    {
      id: 'cat-food',
      userId: 'user-1',
      name: 'Comida',
      type: 'EXPENSE',
      icon: 'utensils',
      color: '#F97316',
      monthlyBudget: null,
      budgetCurrency: null,
      isSystem: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cat-pets',
      userId: 'user-1',
      name: 'Mascotas',
      type: 'EXPENSE',
      icon: 'paw-print',
      color: '#14B8A6',
      monthlyBudget: null,
      budgetCurrency: null,
      isSystem: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cat-transport',
      userId: 'user-1',
      name: 'Transporte',
      type: 'EXPENSE',
      icon: 'car',
      color: '#3B82F6',
      monthlyBudget: null,
      budgetCurrency: null,
      isSystem: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cat-health',
      userId: 'user-1',
      name: 'Salud',
      type: 'EXPENSE',
      icon: 'heart-pulse',
      color: '#EF4444',
      monthlyBudget: null,
      budgetCurrency: null,
      isSystem: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cat-home',
      userId: 'user-1',
      name: 'Hogar',
      type: 'EXPENSE',
      icon: 'home',
      color: '#8B5CF6',
      monthlyBudget: null,
      budgetCurrency: null,
      isSystem: false,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

describe('BankNotificationParserService (Nicaraguan Banks Regex)', () => {
  it('parses BAC Credomatic C$ purchase notifications deterministically', () => {
    const text =
      'BAC Credomatic: Notificación de compra en LA COLONIA CARRETERA MASAYA por C$ 1,450.75 el 02/12/2026 14:22 con tarjeta *4532. Aut: 192837.';

    const parsed = BankNotificationParserService.parse(text);

    expect(parsed.isComplete).toBe(true);
    expect(parsed.detectedInstitution).toBe('BAC');
    expect(parsed.amount).toBe('1450.75');
    expect(parsed.currency).toBe('NIO');
    expect(parsed.merchant).toBe('LA COLONIA CARRETERA MASAYA');
    expect(parsed.cardLast4).toBe('4532');
    expect(parsed.dateExtracted).toBe(true);
    expect(parsed.date.toISOString().slice(0, 10)).toBe('2026-12-02');
    expect(parsed.type).toBe('EXPENSE');
  });

  it('parses Banpro USD purchase alerts deterministically', () => {
    const text =
      'Alerta Banpro: Compra aprobada tarjeta Visa ****3344 por $45.00 USD en FARMACIA KIELSA fecha 02-12-2026.';

    const parsed = BankNotificationParserService.parse(text);

    expect(parsed.isComplete).toBe(true);
    expect(parsed.detectedInstitution).toBe('BANPRO');
    expect(parsed.amount).toBe('45.00');
    expect(parsed.currency).toBe('USD');
    expect(parsed.merchant).toBe('FARMACIA KIELSA');
    expect(parsed.cardLast4).toBe('3344');
    expect(parsed.date.toISOString().slice(0, 10)).toBe('2026-12-02');
  });

  it('parses LAFISE NIO purchase alerts deterministically', () => {
    const text =
      'LAFISE: Compra aprobada por NIO 620.50 en VETERINARIA MASCOTAS FELICES tarjeta XX7721 el 02/12/26.';

    const parsed = BankNotificationParserService.parse(text);

    expect(parsed.isComplete).toBe(true);
    expect(parsed.detectedInstitution).toBe('LAFISE');
    expect(parsed.amount).toBe('620.50');
    expect(parsed.currency).toBe('NIO');
    expect(parsed.merchant).toBe('VETERINARIA MASCOTAS FELICES');
    expect(parsed.cardLast4).toBe('7721');
    expect(parsed.date.toISOString().slice(0, 10)).toBe('2026-12-02');
  });

  it('parses Ficohsa C$ purchase alerts deterministically', () => {
    const text =
      'Ficohsa: Se registro consumo en GASOLINERA UNO por C$ 1,800.00 tarjeta terminacion 6612 Fecha 02/12/2026.';

    const parsed = BankNotificationParserService.parse(text);

    expect(parsed.isComplete).toBe(true);
    expect(parsed.detectedInstitution).toBe('FICOHSA');
    expect(parsed.amount).toBe('1800.00');
    expect(parsed.currency).toBe('NIO');
    expect(parsed.merchant).toBe('GASOLINERA UNO');
    expect(parsed.cardLast4).toBe('6612');
    expect(parsed.date.toISOString().slice(0, 10)).toBe('2026-12-02');
  });

  it('marks unstructured conversational text as incomplete without mistaking years for cardLast4', () => {
    const text =
      'Hola, ayer en la tarde pagué algo en la suscripción familiar con la cuenta del 2026 pero no me acuerdo del monto exacto ni moneda';

    const parsed = BankNotificationParserService.parse(text, {
      referenceDate: new Date('2026-12-02T12:00:00Z'),
    });

    expect(parsed.isComplete).toBe(false);
    expect(parsed.cardLast4).toBeNull();
  });
});

describe('CategoryMatcherService', () => {
  it('suggests matching user categories from Nicaraguan merchant keywords', () => {
    const categories = makeCategories();

    expect(CategoryMatcherService.suggestCategory('LA COLONIA MANAGUA', categories)).toEqual({
      suggestedCategory: 'Comida',
      suggestedCategoryId: 'cat-food',
    });
    expect(CategoryMatcherService.suggestCategory('VETERINARIA MASCOTAS FELICES', categories)).toEqual({
      suggestedCategory: 'Mascotas',
      suggestedCategoryId: 'cat-pets',
    });
    expect(CategoryMatcherService.suggestCategory('GASOLINERA UNO', categories)).toEqual({
      suggestedCategory: 'Transporte',
      suggestedCategoryId: 'cat-transport',
    });
    expect(CategoryMatcherService.suggestCategory('FARMACIA KIELSA', categories)).toEqual({
      suggestedCategory: 'Salud',
      suggestedCategoryId: 'cat-health',
    });
    expect(CategoryMatcherService.suggestCategory('DISNORTE ENACAL', categories)).toEqual({
      suggestedCategory: 'Hogar',
      suggestedCategoryId: 'cat-home',
    });
  });
});

describe('StatementParserService (CSV & PDF Text + Duplicate Detection)', () => {
  it('parses CSV statements with quoted amounts and flags DB + in-file duplicates by date+amount+merchant', () => {
    const categories = makeCategories();
    const existingTransactions: TransactionEntity[] = [
      {
        id: 'tx-existing-1',
        userId: 'user-1',
        accountId: 'acc-1',
        destinationAccountId: null,
        categoryId: 'cat-food',
        installmentPlanId: null,
        installmentNumber: null,
        type: 'EXPENSE',
        amount: '1450.75',
        currency: 'NIO',
        exchangeRateSnapshot: '36.6243',
        description: 'Supermercado',
        merchant: 'La Colonia - Managua',
        transactionDate: new Date('2026-12-02T14:22:00Z'),
        isRecurring: false,
        recurrenceRule: null,
        ingestionSource: 'MANUAL',
        rawIngestionText: null,
        createdAt: new Date('2026-12-02T14:22:00Z'),
        updatedAt: new Date('2026-12-02T14:22:00Z'),
      },
    ];

    const csvContent = [
      'Fecha,Comercio,Monto,Moneda',
      '02/12/2026,"LA COLONIA MANAGUA","1,450.75",NIO',
      '03/12/2026,"FARMACIA KIELSA",320.00,NIO',
      '03/12/2026,"Farmacia Kielsa",320.00,NIO',
      '04/12/2026,"VETERINARIA MASCOTAS",850.00,NIO',
    ].join('\n');

    const result = StatementParserService.parseAndDetectDuplicates({
      content: csvContent,
      format: 'CSV',
      defaultCurrency: 'NIO',
      existingTransactions,
      categories,
    });

    expect(result.detectedFormat).toBe('CSV');
    expect(result.summary.totalParsed).toBe(4);
    expect(result.summary.duplicateCount).toBe(2);
    expect(result.summary.readyToImportCount).toBe(2);

    expect(result.items[0]!.isDuplicate).toBe(true);
    expect(result.items[0]!.duplicateReason).toBe('EXISTING_TRANSACTION');
    expect(result.items[0]!.duplicateOfTransactionId).toBe('tx-existing-1');

    expect(result.items[1]!.isDuplicate).toBe(false);
    expect(result.items[1]!.suggestedCategory).toBe('Salud');

    expect(result.items[2]!.isDuplicate).toBe(true);
    expect(result.items[2]!.duplicateReason).toBe('DUPLICATE_IN_FILE');

    expect(result.items[3]!.isDuplicate).toBe(false);
    expect(result.items[3]!.suggestedCategory).toBe('Mascotas');
  });

  it('parses PDF extracted text statements ignoring summary header lines', () => {
    const categories = makeCategories();
    const pdfText = [
      'ESTADO DE CUENTA BAC CREDOMATIC',
      'SALDO ANTERIOR C$ 5,000.00',
      'FECHA LIMITE DE PAGO 28/12/2026',
      '02/12/2026  PRICE SMART MANAGUA   C$ 2,350.00',
      '04/12/2026  UBER TRIP             US$ 8.50',
    ].join('\n');

    const result = StatementParserService.parseAndDetectDuplicates({
      content: pdfText,
      format: 'PDF_TEXT',
      defaultCurrency: 'NIO',
      existingTransactions: [],
      categories,
    });

    expect(result.detectedFormat).toBe('PDF_TEXT');
    expect(result.summary.totalParsed).toBe(2);
    expect(result.items[0]!.merchant).toBe('PRICE SMART MANAGUA');
    expect(result.items[0]!.amount).toBe('2350.00');
    expect(result.items[0]!.currency).toBe('NIO');
    expect(result.items[1]!.merchant).toBe('UBER TRIP');
    expect(result.items[1]!.amount).toBe('8.50');
    expect(result.items[1]!.currency).toBe('USD');
    expect(result.items[1]!.suggestedCategory).toBe('Transporte');
  });
});
