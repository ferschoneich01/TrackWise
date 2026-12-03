import { Decimal } from 'decimal.js';
import type { Currency, TransactionType } from '../enums/domain.enums.js';

export type BankInstitution = 'BAC' | 'BANPRO' | 'LAFISE' | 'FICOHSA';

export interface RegexNotificationParseResult {
  amount: string | null;
  currency: Currency | null;
  merchant: string | null;
  date: Date;
  dateExtracted: boolean;
  cardLast4: string | null;
  type: TransactionType;
  detectedInstitution: BankInstitution | null;
  isComplete: boolean;
}

const SPANISH_MONTHS: Record<string, number> = {
  ene: 0,
  enero: 0,
  feb: 1,
  febrero: 1,
  mar: 2,
  marzo: 2,
  abr: 3,
  abril: 3,
  may: 4,
  mayo: 4,
  jun: 5,
  junio: 5,
  jul: 6,
  julio: 6,
  ago: 7,
  agosto: 7,
  sep: 8,
  sept: 8,
  septiembre: 8,
  oct: 9,
  octubre: 9,
  nov: 10,
  noviembre: 10,
  dic: 11,
  diciembre: 11,
};

function detectInstitution(text: string): BankInstitution | null {
  const lower = text.toLowerCase();
  if (lower.includes('bac') || lower.includes('credomatic')) return 'BAC';
  if (lower.includes('banpro')) return 'BANPRO';
  if (lower.includes('lafise')) return 'LAFISE';
  if (lower.includes('ficohsa')) return 'FICOHSA';
  return null;
}

function detectTransactionType(text: string): TransactionType {
  const normalized = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (/(?:pago|abono)\s+(?:a|de)\s+tarjeta/.test(normalized)) {
    return 'CREDIT_CARD_PAYMENT';
  }
  if (
    /(?:deposito\s+recibido|transferencia\s+recibida|acreditacion|abono\s+a\s+su\s+cuenta|nomina\s+acreditada)/.test(
      normalized,
    )
  ) {
    return 'INCOME';
  }
  return 'EXPENSE';
}

function parseFormattedDecimal(rawNumber: string): string | null {
  let cleaned = rawNumber.replace(/\s+/g, '');
  // Handle comma decimal separator (e.g. "1450,75") vs thousands comma ("1,450.75")
  if (/^\d{1,3}(?:,\d{3})+(\.\d{1,2})?$/.test(cleaned)) {
    cleaned = cleaned.replace(/,/g, '');
  } else if (/^\d+,\d{1,2}$/.test(cleaned)) {
    cleaned = cleaned.replace(',', '.');
  } else {
    cleaned = cleaned.replace(/,/g, '');
  }

  try {
    const dec = new Decimal(cleaned);
    if (!dec.isFinite() || dec.lte(0)) {
      return null;
    }
    return dec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
  } catch {
    return null;
  }
}

function extractAmountAndCurrency(text: string): {
  amount: string | null;
  currency: Currency | null;
} {
  // Ordered patterns: explicit prefix currency before generic standalone '$'
  const patterns: Array<{ regex: RegExp; currency: Currency }> = [
    {
      regex: /(?:C\$|NIO|COR)\s*([\d.,]+)/i,
      currency: 'NIO',
    },
    {
      regex: /([\d.,]+)\s*(?:C\$|NIO|c[oó]rdobas?)\b/i,
      currency: 'NIO',
    },
    {
      regex: /(?:US\$|U\$|USD)\s*([\d.,]+)/i,
      currency: 'USD',
    },
    {
      regex: /\$\s*([\d.,]+)\s*(?:USD|US\$|d[oó]lares?)/i,
      currency: 'USD',
    },
    {
      regex: /([\d.,]+)\s*(?:USD|US\$|d[oó]lares?)\b/i,
      currency: 'USD',
    },
    {
      regex: /(?:^|[^\wC])\$(?:\s*)([\d.,]+)/,
      currency: 'USD',
    },
  ];

  for (const { regex, currency } of patterns) {
    const match = regex.exec(text);
    if (match?.[1]) {
      const parsed = parseFormattedDecimal(match[1]);
      if (parsed) {
        return { amount: parsed, currency };
      }
    }
  }

  return { amount: null, currency: null };
}

function extractCardLast4(text: string): string | null {
  const fullPanMatch = /\b(?:\d{4}[\s-]){3}(\d{4})\b/.exec(text);
  if (fullPanMatch?.[1]) {
    return fullPanMatch[1];
  }

  const cardContextPatterns = [
    /(?:tarjeta|card)[^0-9\n]{0,24}(?:[*xX#]+\s*)?(\d{4})\b/i,
    /(?:cta\.?|cuenta)[^0-9\n]{0,24}(?:[*xX#]+\s*|terminada\s+en\s+|terminaci[oó]n\s+)(\d{4})\b/i,
    /(?:terminada\s+en|terminaci[oó]n)\s*(?:[*xX#]+\s*)?(\d{4})\b/i,
    /(?:[*xX#]{2,6})\s*(\d{4})\b/,
  ];

  for (const pattern of cardContextPatterns) {
    const match = pattern.exec(text);
    if (match?.[1]) {
      return match[1];
    }
  }

  return null;
}

function buildValidUtcDate(year: number, month0: number, day: number): Date | null {
  const fullYear = year < 100 ? 2000 + year : year;
  if (month0 < 0 || month0 > 11 || day < 1 || day > 31) {
    return null;
  }
  const candidate = new Date(Date.UTC(fullYear, month0, day, 12, 0, 0, 0));
  if (
    candidate.getUTCFullYear() !== fullYear ||
    candidate.getUTCMonth() !== month0 ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }
  return candidate;
}

export function extractDateFromText(
  text: string,
  fallbackDate: Date,
): { date: Date; dateExtracted: boolean } {
  // 1. ISO YYYY-MM-DD
  const isoMatch = /\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/.exec(text);
  if (isoMatch?.[1] && isoMatch[2] && isoMatch[3]) {
    const parsed = buildValidUtcDate(
      Number(isoMatch[1]),
      Number(isoMatch[2]) - 1,
      Number(isoMatch[3]),
    );
    if (parsed) return { date: parsed, dateExtracted: true };
  }

  // 2. Nicaraguan DD/MM/YYYY or DD-MM-YY
  const latamMatch = /\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/.exec(text);
  if (latamMatch?.[1] && latamMatch[2] && latamMatch[3]) {
    const parsed = buildValidUtcDate(
      Number(latamMatch[3]),
      Number(latamMatch[2]) - 1,
      Number(latamMatch[1]),
    );
    if (parsed) return { date: parsed, dateExtracted: true };
  }

  // 3. Spanish day + month name + year (e.g. "02 dic 2026" or "02 de diciembre de 2026")
  const namedMonthMatch =
    /\b(\d{1,2})\s+(?:de\s+)?([a-zA-Z]{3,10})\s+(?:de\s+)?(20\d{2})\b/i.exec(text);
  if (namedMonthMatch?.[1] && namedMonthMatch[2] && namedMonthMatch[3]) {
    const monthIndex = SPANISH_MONTHS[namedMonthMatch[2].toLowerCase()];
    if (monthIndex !== undefined) {
      const parsed = buildValidUtcDate(
        Number(namedMonthMatch[3]),
        monthIndex,
        Number(namedMonthMatch[1]),
      );
      if (parsed) return { date: parsed, dateExtracted: true };
    }
  }

  return { date: fallbackDate, dateExtracted: false };
}

function cleanMerchant(raw: string): string | null {
  const cleaned = raw
    .replace(/\s+/g, ' ')
    .replace(/^[\s:,-]+|[\s:.,-]+$/g, '')
    .trim();

  if (cleaned.length < 2) {
    return null;
  }
  return cleaned.slice(0, 120);
}

function extractMerchant(text: string): string | null {
  const explicitFieldMatch = /(?:comercio|establecimiento|merchant)\s*:\s*([^\n.;]+)/i.exec(text);
  if (explicitFieldMatch?.[1]) {
    return cleanMerchant(explicitFieldMatch[1]);
  }

  const contextualPatterns = [
    /(?:compra|consumo|transacci[oó]n|cargo|retiro|pago)\s+(?:aprobada\s+|autorizada\s+|exitosa\s+)?(?:por\s+(?:C\$|US\$|U\$|\$|NIO|USD|COR)?\s*[\d.,]+\s*(?:USD|NIO)?\s+)?en\s+([A-ZÀ-ÿ0-9][A-ZÀ-ÿ0-9\s.&'/-]{1,80}?)(?=\s+(?:por|el|en\s+fecha|fecha|con\s+(?:tu\s+|su\s+|mi\s+)?(?:tarjeta|cuenta)|tarjeta|cuenta|terminada|terminaci[oó]n|aut[:.]?|ref[:.]?|\*|$)|[.,;\n]|$)/i,
    /\ben\s+([A-Z0-9][A-Z0-9\s.&'/-]{2,60}?)(?=\s+(?:por|el|fecha|con\s+(?:tu\s+|su\s+|mi\s+)?(?:tarjeta|cuenta)|tarjeta|cuenta|aut[:.]?|ref[:.]?|$)|[.,;\n]|$)/,
  ];

  for (const pattern of contextualPatterns) {
    const match = pattern.exec(text);
    if (match?.[1]) {
      const candidate = cleanMerchant(match[1]);
      if (candidate && !/^(fecha|tarjeta|la\s+suscripcion)$/i.test(candidate)) {
        return candidate;
      }
    }
  }

  return null;
}

export class BankNotificationParserService {
  public static parse(
    rawText: string,
    options?: { referenceDate?: Date },
  ): RegexNotificationParseResult {
    const normalizedText = rawText.replace(/\r\n/g, '\n').trim();
    const fallbackDate = options?.referenceDate ?? new Date();

    const detectedInstitution = detectInstitution(normalizedText);
    const type = detectTransactionType(normalizedText);
    const { amount, currency } = extractAmountAndCurrency(normalizedText);
    const cardLast4 = extractCardLast4(normalizedText);
    const { date, dateExtracted } = extractDateFromText(normalizedText, fallbackDate);
    const merchant = extractMerchant(normalizedText);

    const isComplete = Boolean(amount && currency && merchant);

    return {
      amount,
      currency,
      merchant,
      date,
      dateExtracted,
      cardLast4,
      type,
      detectedInstitution,
      isComplete,
    };
  }
}
