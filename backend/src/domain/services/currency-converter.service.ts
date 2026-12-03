import { Decimal } from 'decimal.js';
import type { Currency } from '../enums/domain.enums.js';
import { ValidationError } from '../errors/domain.error.js';
import { Money } from '../value-objects/money.vo.js';

export interface ConversionResult {
  originalAmount: string;
  originalCurrency: Currency;
  convertedAmount: string;
  targetCurrency: Currency;
  exchangeRateUsed: string;
}

export interface MonetaryBucketItem {
  amount: Decimal.Value;
  currency: Currency;
  exchangeRateSnapshot?: Decimal.Value;
}

/**
 * Deterministic multi-currency helper for NIO <-> USD conversions using Decimal arithmetic.
 */
export class CurrencyConverterService {
  public static normalizeRate(usdToNioRate: Decimal.Value): Decimal {
    const rate = new Decimal(usdToNioRate);
    if (!rate.isFinite() || rate.lte(0)) {
      throw new ValidationError('Exchange rate USD -> NIO must be greater than zero');
    }
    return rate.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  }

  public static formatRate(usdToNioRate: Decimal.Value): string {
    return CurrencyConverterService.normalizeRate(usdToNioRate).toFixed(4);
  }

  public static toMoney(
    amount: Decimal.Value,
    from: Currency,
    to: Currency,
    usdToNioRate: Decimal.Value,
  ): Money {
    const source = Money.of(amount, from);
    const normalizedRate = CurrencyConverterService.normalizeRate(usdToNioRate);
    return source.convertTo(to, normalizedRate);
  }

  public static convert(params: {
    amount: Decimal.Value;
    from: Currency;
    to: Currency;
    usdToNioRate: Decimal.Value;
  }): ConversionResult {
    const normalizedRate = CurrencyConverterService.normalizeRate(params.usdToNioRate);
    const source = Money.of(params.amount, params.from);
    const converted = source.convertTo(params.to, normalizedRate);

    return {
      originalAmount: source.toFixed(),
      originalCurrency: params.from,
      convertedAmount: converted.toFixed(),
      targetCurrency: params.to,
      exchangeRateUsed: normalizedRate.toFixed(4),
    };
  }

  /**
   * Aggregates NIO and USD items into two separate currency buckets first,
   * then converts the non-target bucket once to minimize intermediate rounding drift.
   */
  public static consolidateBuckets(
    items: ReadonlyArray<MonetaryBucketItem>,
    targetCurrency: Currency,
    usdToNioRate: Decimal.Value,
  ): Money {
    const normalizedRate = CurrencyConverterService.normalizeRate(usdToNioRate);
    let nioTotal = Money.zero('NIO');
    let usdTotal = Money.zero('USD');

    for (const item of items) {
      const money = Money.of(item.amount, item.currency);
      if (item.currency === 'NIO') {
        nioTotal = nioTotal.add(money);
      } else {
        usdTotal = usdTotal.add(money);
      }
    }

    if (targetCurrency === 'NIO') {
      return nioTotal.add(usdTotal.convertTo('NIO', normalizedRate));
    }
    return usdTotal.add(nioTotal.convertTo('USD', normalizedRate));
  }

  /**
   * Converts each item individually using its own historical snapshot rate (when provided)
   * or the fallback rate, then sums in `targetCurrency`.
   */
  public static sumConvertedItems(
    items: ReadonlyArray<MonetaryBucketItem>,
    targetCurrency: Currency,
    fallbackUsdToNioRate: Decimal.Value,
  ): Money {
    const fallbackRate = CurrencyConverterService.normalizeRate(fallbackUsdToNioRate);
    let total = Money.zero(targetCurrency);

    for (const item of items) {
      const rate =
        item.exchangeRateSnapshot !== undefined
          ? CurrencyConverterService.normalizeRate(item.exchangeRateSnapshot)
          : fallbackRate;
      const converted = Money.of(item.amount, item.currency).convertTo(targetCurrency, rate);
      total = total.add(converted);
    }

    return total;
  }
}
