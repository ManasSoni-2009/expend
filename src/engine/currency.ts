import type { CurrencySymbol } from '../types/ledger';

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  const rounded = (sign * Math.round(Math.abs(value) * 100 + 1e-9)) / 100;
  return Object.is(rounded, -0) || Math.abs(rounded) === 0 ? 0 : rounded;
}

/** Convert a currency float into exact integer minor units (e.g., paise / cents). */
export function toPaise(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  const paise = sign * Math.round(Math.abs(value) * 100 + 1e-9);
  return Object.is(paise, -0) || paise === 0 ? 0 : paise;
}

/** Convert exact integer minor units back into a normalized currency float (never -0). */
export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise) || paise === 0) return 0;
  const value = Math.round(paise) / 100;
  return Object.is(value, -0) || value === 0 ? 0 : value;
}

export function splitEqually(totalAmount: number, count: number): number[] {
  if (count <= 0) return [];
  const totalPaise = toPaise(totalAmount);
  const basePaise = Math.trunc(totalPaise / count);
  const remainder = totalPaise - basePaise * count;
  const step = totalPaise < 0 ? -1 : 1;
  return Array.from({ length: count }, (_, idx) =>
    fromPaise(basePaise + (idx < Math.abs(remainder) ? step : 0)),
  );
}

export interface FormattedCurrencyParts {
  sign: '' | '+' | '-';
  symbol: CurrencySymbol;
  numberText: string;
  full: string;
}

export function formatCurrencyParts(
  amount: number,
  currency: CurrencySymbol,
  options?: { showPlus?: boolean; showMinus?: boolean; forceDecimals?: boolean },
): FormattedCurrencyParts {
  const rounded = roundCurrency(amount);
  const normalized = Math.abs(rounded) < 0.005 ? 0 : rounded;
  const absVal = Math.abs(normalized);
  const hasDecimals = options?.forceDecimals || Math.abs(absVal - Math.round(absVal)) > 0.001;

  const locale = currency === '₹' ? 'en-IN' : 'en-US';
  const formatter = new Intl.NumberFormat(locale, {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });

  const numberText = formatter.format(absVal);
  let sign: '' | '+' | '-' = '';
  if (normalized < 0 && options?.showMinus !== false) {
    sign = '-';
  } else if (normalized > 0 && options?.showPlus) {
    sign = '+';
  }

  return {
    sign,
    symbol: currency,
    numberText,
    full: `${sign}${currency}${numberText}`,
  };
}

export function formatCurrency(
  amount: number,
  currency: CurrencySymbol,
  options?: { showPlus?: boolean; showMinus?: boolean; forceDecimals?: boolean },
): string {
  return formatCurrencyParts(amount, currency, options).full;
}
