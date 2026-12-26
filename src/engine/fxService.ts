import type { CurrencyCode, FxRateSnapshot } from '../types/ledger';
import { fromMinorUnits, getCurrencyMeta, toMinorUnits } from './currencies';

const FX_CACHE_KEY = 'expend_fx_rates_cache_v1';
const FX_TTL_MS = 24 * 60 * 60 * 1000;

interface CachedRatesTable {
  base: CurrencyCode;
  fetchedAtMs: number;
  /** 1 unit of base = rates[target] units of target */
  rates: Record<string, number>;
}

export function buildIdentityFx(currency: CurrencyCode): FxRateSnapshot {
  const code = currency.toUpperCase();
  return {
    fromCurrency: code,
    toCurrency: code,
    rateMicro: 1_000_000,
    capturedAt: new Date().toISOString(),
    source: 'identity',
  };
}

export function makeManualFx(
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  rateFloat: number,
  nowISO = new Date().toISOString(),
): FxRateSnapshot {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return buildIdentityFx(from);
  const safeRate = Number.isFinite(rateFloat) && rateFloat > 0 ? rateFloat : 1;
  return {
    fromCurrency: from,
    toCurrency: to,
    rateMicro: Math.max(1, Math.round(safeRate * 1_000_000)),
    capturedAt: nowISO,
    source: 'manual',
  };
}

/**
 * Exact integer minor-unit currency conversion using scaled micro-rate (`1e6`).
 * Accounts cleanly for decimal exponents (e.g., JPY 0-dec <-> INR 2-dec <-> KWD 3-dec).
 */
export function convertAmountWithFx(amount: number, fx: FxRateSnapshot): number {
  const fromMeta = getCurrencyMeta(fx.fromCurrency);
  const toMeta = getCurrencyMeta(fx.toCurrency);
  if (fx.fromCurrency.toUpperCase() === fx.toCurrency.toUpperCase()) {
    return fromMinorUnits(toMinorUnits(amount, toMeta.decimals), toMeta.decimals);
  }
  const origMinor = toMinorUnits(amount, fromMeta.decimals);
  const decDiff = toMeta.decimals - fromMeta.decimals;
  const scalePow = Math.pow(10, decDiff);
  const convertedMinor = Math.round((origMinor * fx.rateMicro * scalePow) / 1_000_000);
  return fromMinorUnits(convertedMinor, toMeta.decimals);
}

export function formatFxCaption(fx: FxRateSnapshot): string {
  const rate = fx.rateMicro / 1_000_000;
  const rateStr = rate >= 100 ? rate.toFixed(2) : rate >= 1 ? rate.toFixed(3) : rate.toFixed(4);
  const toMeta = getCurrencyMeta(fx.toCurrency);
  return `1 ${fx.fromCurrency} = ${toMeta.symbol}${rateStr.replace(/\.?0+$/, '')}`;
}

function readCachedTable(base: CurrencyCode): CachedRatesTable | null {
  try {
    const raw = window.localStorage.getItem(`${FX_CACHE_KEY}_${base.toUpperCase()}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedRatesTable;
    if (!parsed?.rates || typeof parsed.fetchedAtMs !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedTable(table: CachedRatesTable): void {
  try {
    window.localStorage.setItem(
      `${FX_CACHE_KEY}_${table.base.toUpperCase()}`,
      JSON.stringify(table),
    );
  } catch {
    // Ignore storage denial gracefully
  }
}

export async function fetchLiveFxRate(
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  opts?: { forceRefresh?: boolean; savedRates?: Record<string, FxRateSnapshot> },
): Promise<FxRateSnapshot | null> {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return buildIdentityFx(from);

  // 1. Cached daily table (zero redundant network calls)
  if (!opts?.forceRefresh) {
    const cached = readCachedTable(from);
    if (cached && Date.now() - cached.fetchedAtMs < FX_TTL_MS && cached.rates[to] > 0) {
      return {
        fromCurrency: from,
        toCurrency: to,
        rateMicro: Math.max(1, Math.round(cached.rates[to] * 1_000_000)),
        capturedAt: new Date(cached.fetchedAtMs).toISOString(),
        source: 'live',
      };
    }
  }

  // 2. Public free no-key HTTPS endpoint (open.er-api.com)
  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`);
    if (res.ok) {
      const json = (await res.json()) as { result?: string; rates?: Record<string, number> };
      if (json.result === 'success' && json.rates && json.rates[to] > 0) {
        const fetchedAtMs = Date.now();
        writeCachedTable({ base: from, fetchedAtMs, rates: json.rates });
        return {
          fromCurrency: from,
          toCurrency: to,
          rateMicro: Math.max(1, Math.round(json.rates[to] * 1_000_000)),
          capturedAt: new Date(fetchedAtMs).toISOString(),
          source: 'live',
        };
      }
    }
  } catch {
    // Offline fallback below
  }

  // 3. Stale cached table or saved user rate
  const stale = readCachedTable(from);
  if (stale && stale.rates[to] > 0) {
    return {
      fromCurrency: from,
      toCurrency: to,
      rateMicro: Math.max(1, Math.round(stale.rates[to] * 1_000_000)),
      capturedAt: new Date(stale.fetchedAtMs).toISOString(),
      source: 'live',
    };
  }
  const pairKey = `${from}_${to}`;
  if (opts?.savedRates?.[pairKey]) return opts.savedRates[pairKey];
  return null;
}

export function getCachedFxRateSync(
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  savedRates?: Record<string, FxRateSnapshot>,
): FxRateSnapshot | null {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return buildIdentityFx(from);
  const cached = readCachedTable(from);
  if (cached && cached.rates[to] > 0) {
    return {
      fromCurrency: from,
      toCurrency: to,
      rateMicro: Math.max(1, Math.round(cached.rates[to] * 1_000_000)),
      capturedAt: new Date(cached.fetchedAtMs).toISOString(),
      source: 'live',
    };
  }
  return savedRates?.[`${from}_${to}`] ?? null;
}
