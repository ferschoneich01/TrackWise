import { Decimal } from 'decimal.js';
import type { CategoryEntity, TransactionEntity } from '../entities/index.js';
import type { Currency, TransactionType } from '../enums/domain.enums.js';
import { extractDateFromText } from './bank-notification-parser.service.js';
import { CategoryMatcherService, normalizeMatchText } from './category-matcher.service.js';

export type StatementInputFormat = 'CSV' | 'PDF_TEXT' | 'AUTO';
export type DuplicateReason = 'EXISTING_TRANSACTION' | 'DUPLICATE_IN_FILE';

export interface ParsedStatementItem {
  rowNumber: number;
  date: string;
  merchant: string;
  description: string;
  amount: string;
  currency: Currency;
  type: TransactionType;
  suggestedCategory: string | null;
  suggestedCategoryId: string | null;
  isDuplicate: boolean;
  duplicateReason: DuplicateReason | null;
  duplicateOfTransactionId: string | null;
  fingerprint: string;
}

export interface StatementPreviewResult {
  detectedFormat: 'CSV' | 'PDF_TEXT';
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
  items: ParsedStatementItem[];
  unparsedLines: Array<{
    lineNumber: number;
    rawLine: string;
    reason: string;
  }>;
}

interface RawParsedRow {
  rowNumber: number;
  dateIso: string;
  merchant: string;
  description: string;
  amount: string;
  currency: Currency;
  type: TransactionType;
}

function splitCsvRow(line: string, delimiter: ',' | ';'): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === delimiter && !inQuotes) {
      fields.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }

  fields.push(current.trim());
  return fields;
}

function parseStatementAmount(rawValue: string, defaultCurrency: Currency): {
  amount: string;
  currency: Currency;
  isNegative: boolean;
} | null {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  let currency: Currency = defaultCurrency;
  if (/C\$|NIO|COR/i.test(trimmed)) {
    currency = 'NIO';
  } else if (/US\$|USD|\$/i.test(trimmed)) {
    currency = 'USD';
  }

  const isNegative = trimmed.startsWith('-') || /^\(.*\)$/.test(trimmed);
  const numericOnly = trimmed.replace(/[^0-9.,]/g, '');
  if (!numericOnly) return null;

  let normalized = numericOnly;
  if (/^\d{1,3}(?:,\d{3})+(\.\d{1,2})?$/.test(normalized)) {
    normalized = normalized.replace(/,/g, '');
  } else if (/^\d+,\d{1,2}$/.test(normalized)) {
    normalized = normalized.replace(',', '.');
  } else {
    normalized = normalized.replace(/,/g, '');
  }

  try {
    const dec = new Decimal(normalized);
    if (!dec.isFinite() || dec.lte(0)) return null;
    return {
      amount: dec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
      currency,
      isNegative,
    };
  } catch {
    return null;
  }
}

function parseCurrencyCell(rawCell: string | undefined, fallback: Currency): Currency {
  if (!rawCell) return fallback;
  const upper = rawCell.trim().toUpperCase();
  if (upper.includes('USD') || upper.includes('US$') || upper === '$') return 'USD';
  if (upper.includes('NIO') || upper.includes('C$') || upper.includes('COR')) return 'NIO';
  return fallback;
}

function buildFingerprint(dateIso: string, currency: Currency, amount: string, merchant: string): string {
  return `${dateIso}|${currency}|${amount}|${normalizeMatchText(merchant)}`;
}

function detectStatementFormat(content: string, requested?: StatementInputFormat): 'CSV' | 'PDF_TEXT' {
  if (requested === 'CSV' || requested === 'PDF_TEXT') {
    return requested;
  }
  const firstLines = content.split(/\r?\n/).slice(0, 5).join('\n');
  if (/fecha|date|comercio|monto|amount/i.test(firstLines) && /[,;]/.test(firstLines)) {
    return 'CSV';
  }
  return 'PDF_TEXT';
}

function parseCsvRows(
  lines: string[],
  defaultCurrency: Currency,
): { rows: RawParsedRow[]; unparsed: StatementPreviewResult['unparsedLines'] } {
  const nonEmpty = lines
    .map((raw, idx) => ({ raw: raw.trim(), lineNumber: idx + 1 }))
    .filter((entry) => entry.raw.length > 0);

  if (nonEmpty.length === 0) {
    return { rows: [], unparsed: [] };
  }

  const firstRaw = nonEmpty[0]!.raw;
  const delimiter: ',' | ';' =
    (firstRaw.match(/;/g)?.length ?? 0) > (firstRaw.match(/,/g)?.length ?? 0) ? ';' : ',';

  const firstFields = splitCsvRow(firstRaw, delimiter).map((f) => normalizeMatchText(f));
  const hasHeader = firstFields.some((f) =>
    ['fecha', 'date', 'comercio', 'merchant', 'descripcion', 'monto', 'amount', 'debito'].includes(f),
  );

  let dateIdx = 0;
  let merchantIdx = 1;
  let amountIdx = 2;
  let currencyIdx = 3;
  let debitIdx = -1;
  let creditIdx = -1;
  let typeIdx = -1;

  if (hasHeader) {
    dateIdx = firstFields.findIndex((f) => f.includes('fecha') || f === 'date');
    merchantIdx = firstFields.findIndex(
      (f) =>
        f.includes('comercio') ||
        f.includes('merchant') ||
        f.includes('descripcion') ||
        f.includes('concepto'),
    );
    amountIdx = firstFields.findIndex((f) => f.includes('monto') || f.includes('amount'));
    currencyIdx = firstFields.findIndex((f) => f.includes('moneda') || f.includes('currency'));
    debitIdx = firstFields.findIndex((f) => f.includes('debito') || f.includes('cargo'));
    creditIdx = firstFields.findIndex((f) => f.includes('credito') || f.includes('abono'));
    typeIdx = firstFields.findIndex((f) => f === 'tipo' || f === 'type');

    if (dateIdx < 0) dateIdx = 0;
    if (merchantIdx < 0) merchantIdx = 1;
  }

  const startIndex = hasHeader ? 1 : 0;
  const rows: RawParsedRow[] = [];
  const unparsed: StatementPreviewResult['unparsedLines'] = [];

  for (let i = startIndex; i < nonEmpty.length; i++) {
    const entry = nonEmpty[i]!;
    const cols = splitCsvRow(entry.raw, delimiter);
    const dateCell = cols[dateIdx] ?? '';
    const merchantCell = (cols[merchantIdx] ?? '').trim();

    const { date, dateExtracted } = extractDateFromText(dateCell, new Date(0));
    if (!dateExtracted || !merchantCell) {
      unparsed.push({
        lineNumber: entry.lineNumber,
        rawLine: entry.raw,
        reason: 'Missing valid date or merchant column',
      });
      continue;
    }

    const explicitCurrency = parseCurrencyCell(
      currencyIdx >= 0 ? cols[currencyIdx] : undefined,
      defaultCurrency,
    );

    let parsedAmount: { amount: string; currency: Currency; isNegative: boolean } | null = null;
    let txType: TransactionType = 'EXPENSE';

    if (amountIdx >= 0 && cols[amountIdx]) {
      parsedAmount = parseStatementAmount(cols[amountIdx]!, explicitCurrency);
      if (parsedAmount && typeIdx >= 0 && cols[typeIdx]) {
        const typeText = normalizeMatchText(cols[typeIdx]!);
        if (typeText.includes('ingreso') || typeText.includes('credito')) {
          txType = 'INCOME';
        }
      }
    } else if (debitIdx >= 0 || creditIdx >= 0) {
      const debitVal = debitIdx >= 0 && cols[debitIdx] ? parseStatementAmount(cols[debitIdx]!, explicitCurrency) : null;
      const creditVal = creditIdx >= 0 && cols[creditIdx] ? parseStatementAmount(cols[creditIdx]!, explicitCurrency) : null;
      if (debitVal) {
        parsedAmount = debitVal;
        txType = 'EXPENSE';
      } else if (creditVal) {
        parsedAmount = creditVal;
        txType = 'INCOME';
      }
    }

    if (!parsedAmount) {
      unparsed.push({
        lineNumber: entry.lineNumber,
        rawLine: entry.raw,
        reason: 'Missing or invalid monetary amount',
      });
      continue;
    }

    rows.push({
      rowNumber: entry.lineNumber,
      dateIso: date.toISOString().slice(0, 10),
      merchant: merchantCell.slice(0, 120),
      description: merchantCell.slice(0, 255),
      amount: parsedAmount.amount,
      currency: parsedAmount.currency,
      type: txType,
    });
  }

  return { rows, unparsed };
}

const PDF_SUMMARY_IGNORE_REGEX =
  /^(?:estado\s+de\s+cuenta|saldo\s+anterior|saldo\s+actual|saldo\s+al\s+corte|pago\s+m[ií]nimo|pago\s+de\s+contado|fecha\s+l[ií]mite|fecha\s+de\s+corte|p[aá]gina\s+\d+)/i;

function parsePdfTextRows(
  lines: string[],
  defaultCurrency: Currency,
): { rows: RawParsedRow[]; unparsed: StatementPreviewResult['unparsedLines'] } {
  const rows: RawParsedRow[] = [];
  const unparsed: StatementPreviewResult['unparsedLines'] = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!.trim();
    if (!raw || PDF_SUMMARY_IGNORE_REGEX.test(raw)) {
      continue;
    }

    const lineRegex =
      /^(\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{4}[-/]\d{1,2}[-/]\d{1,2})\s+(.+?)\s+((?:C\$|US\$|U\$|NIO|USD|\$)?\s*-?[\d.,]+(?:\s*(?:NIO|USD))?)$/i;
    const match = lineRegex.exec(raw);

    if (!match?.[1] || !match[2] || !match[3]) {
      unparsed.push({
        lineNumber: i + 1,
        rawLine: raw,
        reason: 'Line did not match date + merchant + amount layout',
      });
      continue;
    }

    const { date, dateExtracted } = extractDateFromText(match[1], new Date(0));
    const parsedAmt = parseStatementAmount(match[3], defaultCurrency);
    const merchant = match[2].replace(/\s+/g, ' ').trim();

    if (!dateExtracted || !parsedAmt || !merchant) {
      unparsed.push({
        lineNumber: i + 1,
        rawLine: raw,
        reason: 'Could not extract valid date, merchant, or amount',
      });
      continue;
    }

    rows.push({
      rowNumber: i + 1,
      dateIso: date.toISOString().slice(0, 10),
      merchant: merchant.slice(0, 120),
      description: merchant.slice(0, 255),
      amount: parsedAmt.amount,
      currency: parsedAmt.currency,
      type: 'EXPENSE',
    });
  }

  return { rows, unparsed };
}

export class StatementParserService {
  public static parseAndDetectDuplicates(input: {
    content: string;
    format?: StatementInputFormat;
    defaultCurrency: Currency;
    existingTransactions: ReadonlyArray<TransactionEntity>;
    categories: ReadonlyArray<CategoryEntity>;
  }): StatementPreviewResult {
    const detectedFormat = detectStatementFormat(input.content, input.format);
    const lines = input.content.split(/\r?\n/);

    const { rows, unparsed } =
      detectedFormat === 'CSV'
        ? parseCsvRows(lines, input.defaultCurrency)
        : parsePdfTextRows(lines, input.defaultCurrency);

    const existingFingerprints = new Map<string, string>();
    for (const tx of input.existingTransactions) {
      const dateIso = new Date(tx.transactionDate).toISOString().slice(0, 10);
      const merchantOrDesc = tx.merchant ?? tx.description ?? '';
      if (!merchantOrDesc) continue;
      const fp = buildFingerprint(
        dateIso,
        tx.currency,
        new Decimal(tx.amount).toFixed(2),
        merchantOrDesc,
      );
      if (!existingFingerprints.has(fp)) {
        existingFingerprints.set(fp, tx.id);
      }
    }

    const seenInFile = new Set<string>();
    const items: ParsedStatementItem[] = [];
    let duplicateCount = 0;
    let totalNio = new Decimal('0.00');
    let totalUsd = new Decimal('0.00');

    for (const row of rows) {
      const fingerprint = buildFingerprint(row.dateIso, row.currency, row.amount, row.merchant);
      const existingMatchId = existingFingerprints.get(fingerprint) ?? null;

      let isDuplicate = false;
      let duplicateReason: DuplicateReason | null = null;
      let duplicateOfTransactionId: string | null = null;

      if (existingMatchId) {
        isDuplicate = true;
        duplicateReason = 'EXISTING_TRANSACTION';
        duplicateOfTransactionId = existingMatchId;
      } else if (seenInFile.has(fingerprint)) {
        isDuplicate = true;
        duplicateReason = 'DUPLICATE_IN_FILE';
      } else {
        seenInFile.add(fingerprint);
      }

      if (isDuplicate) {
        duplicateCount++;
      } else if (row.currency === 'NIO') {
        totalNio = totalNio.plus(row.amount);
      } else {
        totalUsd = totalUsd.plus(row.amount);
      }

      const categoryMatch = CategoryMatcherService.suggestCategory(
        row.merchant,
        input.categories,
        row.type,
      );

      items.push({
        rowNumber: row.rowNumber,
        date: row.dateIso,
        merchant: row.merchant,
        description: row.description,
        amount: row.amount,
        currency: row.currency,
        type: row.type,
        suggestedCategory: categoryMatch.suggestedCategory,
        suggestedCategoryId: categoryMatch.suggestedCategoryId,
        isDuplicate,
        duplicateReason,
        duplicateOfTransactionId,
        fingerprint,
      });
    }

    return {
      detectedFormat,
      summary: {
        totalParsed: items.length,
        readyToImportCount: items.length - duplicateCount,
        duplicateCount,
        unparsedCount: unparsed.length,
        totalAmountByCurrency: {
          NIO: totalNio.toFixed(2),
          USD: totalUsd.toFixed(2),
        },
      },
      items,
      unparsedLines: unparsed,
    };
  }
}
