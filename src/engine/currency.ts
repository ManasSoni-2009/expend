import type { CurrencySymbol } from '../types/ledger';

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function splitEqually(totalAmount: number, count: number): number[] {
  if (count <= 0) return [];
  const totalPaise = Math.round(roundCurrency(totalAmount) * 100);
  const basePaise = Math.floor(totalPaise / count);
  const remainder = totalPaise - basePaise * count;
  return Array.from({ length: count }, (_, idx) =>
    roundCurrency((basePaise + (idx < remainder ? 1 : 0)) / 100),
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
  const absVal = Math.abs(rounded);
  const hasDecimals = options?.forceDecimals || Math.abs(absVal - Math.round(absVal)) > 0.001;

  const locale = currency === '₹' ? 'en-IN' : 'en-US';
  const formatter = new Intl.NumberFormat(locale, {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });

  const numberText = formatter.format(absVal);
  let sign: '' | '+' | '-' = '';
  if (rounded < -0.005 && options?.showMinus !== false) {
    sign = '-';
  } else if (rounded > 0.005 && options?.showPlus) {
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
