import { Decimal } from 'decimal.js';
import type { Currency } from '../enums/domain.enums.js';
import { ValidationError } from '../errors/domain.error.js';

Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

/**
 * Immutable monetary value object guaranteeing exact 2-decimal arithmetic
 * (never IEEE-754 floating point) and deterministic NIO <-> USD conversion.
 */
export class Money {
  public readonly amount: Decimal;
  public readonly currency: Currency;

  private constructor(amount: Decimal, currency: Currency) {
    this.amount = amount.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    this.currency = currency;
  }

  public static of(value: Decimal.Value, currency: Currency): Money {
    const parsed = new Decimal(value);
    if (!parsed.isFinite()) {
      throw new ValidationError('Monetary amount must be a finite decimal number');
    }
    return new Money(parsed, currency);
  }

  public static zero(currency: Currency): Money {
    return new Money(new Decimal(0), currency);
  }

  public add(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amount.plus(other.amount), this.currency);
  }

  public subtract(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amount.minus(other.amount), this.currency);
  }

  public multiply(factor: Decimal.Value): Money {
    const parsedFactor = new Decimal(factor);
    if (!parsedFactor.isFinite()) {
      throw new ValidationError('Multiplier must be a finite decimal number');
    }
    return new Money(this.amount.times(parsedFactor), this.currency);
  }

  /**
   * Converts between USD and NIO using the official/reference USD->NIO rate
   * (e.g., 1 USD = 36.6243 NIO).
   */
  public convertTo(targetCurrency: Currency, usdToNioRate: Decimal.Value): Money {
    if (this.currency === targetCurrency) {
      return this;
    }

    const rate = new Decimal(usdToNioRate);
    if (!rate.isFinite() || rate.lte(0)) {
      throw new ValidationError('Exchange rate USD -> NIO must be greater than zero');
    }

    if (this.currency === 'USD' && targetCurrency === 'NIO') {
      return new Money(this.amount.times(rate), 'NIO');
    }

    return new Money(this.amount.dividedBy(rate), 'USD');
  }

  /**
   * Splits a total amount across `installmentsCount` months without losing cents.
   * Any remainder cents from rounding are distributed +0.01 (or -0.01) to the earliest installments.
   */
  public allocateInstallments(installmentsCount: number): Money[] {
    if (!Number.isInteger(installmentsCount) || installmentsCount <= 0) {
      throw new ValidationError('Installments count must be a positive integer');
    }

    const totalCents = this.amount.times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    const baseCents = totalCents.dividedToIntegerBy(installmentsCount);
    const remainderCents = totalCents.minus(baseCents.times(installmentsCount)).toNumber();
    const step = remainderCents >= 0 ? 1 : -1;
    const remainderAbs = Math.abs(remainderCents);

    const installments: Money[] = [];
    for (let i = 0; i < installmentsCount; i++) {
      const extraCent = i < remainderAbs ? step : 0;
      const cents = baseCents.plus(extraCent);
      installments.push(new Money(cents.dividedBy(100), this.currency));
    }

    return installments;
  }

  public toFixed(): string {
    return this.amount.toFixed(2);
  }

  public toJSON(): { amount: string; currency: Currency } {
    return {
      amount: this.toFixed(),
      currency: this.currency,
    };
  }

  private assertSameCurrency(other: Money): void {
    if (this.currency !== other.currency) {
      throw new ValidationError(
        `Cannot operate on mismatched currencies (${this.currency} vs ${other.currency}) without explicit conversion`,
      );
    }
  }
}
