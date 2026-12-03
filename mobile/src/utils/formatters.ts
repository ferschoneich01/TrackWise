export type Currency = 'NIO' | 'USD';

const SHORT_MONTHS_ES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
] as const;

const FULL_MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export function currencySymbol(currency: Currency): string {
  return currency === 'NIO' ? 'C$' : 'US$';
}

export function formatCurrency(value: string | number, currency: Currency): string {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) {
    return `${currencySymbol(currency)} 0.00`;
  }

  const sign = numeric < 0 ? '-' : '';
  const abs = Math.abs(numeric);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return `${sign}${currencySymbol(currency)} ${formatted}`;
}

export function formatShortMonth(monthKey: string): string {
  const parts = monthKey.split('-');
  const monthIdx = Number(parts[1]) - 1;
  return SHORT_MONTHS_ES[monthIdx] ?? monthKey;
}

export function formatFullMonthYear(monthKey: string): string {
  const parts = monthKey.split('-');
  const year = parts[0] ?? '';
  const monthIdx = Number(parts[1]) - 1;
  const monthName = FULL_MONTHS_ES[monthIdx];
  return monthName ? `${monthName} ${year}` : monthKey;
}

export function formatSpanishDate(isoDate: string): string {
  const parts = isoDate.slice(0, 10).split('-');
  const year = parts[0] ?? '';
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const monthShort = SHORT_MONTHS_ES[monthIdx]?.toLowerCase() ?? '';
  if (!year || !monthShort || !Number.isFinite(day)) {
    return isoDate;
  }
  return `${day} ${monthShort} ${year}`;
}

export function formatCompactNumber(value: number, currency: Currency): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  const sym = currencySymbol(currency);
  if (abs >= 1_000_000) {
    return `${sign}${sym}${(abs / 1_000_000).toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    return `${sign}${sym}${(abs / 1_000).toFixed(1)}k`;
  }
  return `${sign}${sym}${abs.toFixed(0)}`;
}
