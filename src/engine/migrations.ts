import type { CurrencyCode, CurrencySymbol, Expense, FxRateSnapshot, TabAppState } from '../types/ledger';
import { roundCurrency } from './currency';

export const CURRENT_SCHEMA_VERSION = 2;

export function currencySymbolToCode(symbol: CurrencySymbol): CurrencyCode {
  switch (symbol) {
    case '₹':
      return 'INR';
    case '$':
      return 'USD';
    case '€':
      return 'EUR';
    case '£':
      return 'GBP';
    default:
      return 'INR';
  }
}

export function currencyCodeToSymbol(code?: CurrencyCode): CurrencySymbol {
  switch ((code ?? '').toUpperCase()) {
    case 'USD':
      return '$';
    case 'EUR':
      return '€';
    case 'GBP':
      return '£';
    case 'INR':
    default:
      return '₹';
  }
}

function safeNonNegativeAmount(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? roundCurrency(n) : 0;
}

function safeString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

/**
 * Lossless, deterministic migration & normalization pipeline from v1 (or malformed JSON)
 * into Expend Schema v2 while preserving every historical expense and settlement identically.
 */
export function migrateStateV1ToV2(raw: TabAppState): TabAppState {
  const nowISO = new Date().toISOString();

  const friends = (Array.isArray(raw.friends) ? raw.friends : [])
    .filter((f) => f && typeof f.id === 'string' && typeof f.name === 'string')
    .map((f) => ({
      ...f,
      name: f.name.trim() || 'Friend',
      colorToken: typeof f.colorToken === 'string' && f.colorToken ? f.colorToken : 'slate',
      createdAt: safeString(f.createdAt, nowISO),
      ...(typeof f.upiId === 'string' && f.upiId.trim() ? { upiId: f.upiId.trim() } : {}),
      ...(typeof f.defaultSplitRatioWithMe === 'number' &&
      Number.isFinite(f.defaultSplitRatioWithMe) &&
      f.defaultSplitRatioWithMe >= 0 &&
      f.defaultSplitRatioWithMe <= 100
        ? { defaultSplitRatioWithMe: f.defaultSplitRatioWithMe }
        : {}),
      deletedAt: f.deletedAt ?? null,
    }));

  const expenses: Expense[] = (Array.isArray(raw.expenses) ? raw.expenses : [])
    .filter((e) => e && typeof e.id === 'string' && typeof e.dateISO === 'string')
    .map((e) => {
      const payers = Array.isArray(e.payers)
        ? e.payers
            .filter((p) => p && typeof p.participantId === 'string')
            .map((p) => ({
              participantId: p.participantId,
              amount: safeNonNegativeAmount(p.amount),
            }))
            .filter((p) => p.amount > 0)
        : undefined;

      return {
        ...e,
        title: safeString(e.title, 'Expense').trim() || 'Expense',
        totalAmount: safeNonNegativeAmount(e.totalAmount),
        myShare: safeNonNegativeAmount(e.myShare),
        splits: Array.isArray(e.splits)
          ? e.splits
              .filter((s) => s && typeof s.friendId === 'string')
              .map((s) => ({
                friendId: s.friendId,
                amount: safeNonNegativeAmount(s.amount),
              }))
          : [],
        createdAt: safeString(e.createdAt, nowISO),
        groupId: typeof e.groupId === 'string' ? e.groupId : null,
        ...(payers && payers.length > 0 ? { payers } : { payers: undefined }),
        revision: typeof e.revision === 'number' && Number.isFinite(e.revision) ? e.revision : 1,
        history: Array.isArray(e.history) ? e.history : [],
        comments: Array.isArray(e.comments) ? e.comments : [],
        deletedAt: e.deletedAt ?? null,
      };
    });

  const settlements = (Array.isArray(raw.settlements) ? raw.settlements : [])
    .filter(
      (s) =>
        s &&
        typeof s.id === 'string' &&
        typeof s.friendId === 'string' &&
        typeof s.dateISO === 'string',
    )
    .map((s) => ({
      ...s,
      amount: safeNonNegativeAmount(s.amount),
      createdAt: safeString(s.createdAt, nowISO),
      groupId: typeof s.groupId === 'string' ? s.groupId : null,
      history: Array.isArray(s.history) ? s.history : [],
      deletedAt: s.deletedAt ?? null,
    }));

  const groups = (Array.isArray(raw.groups) ? raw.groups : [])
    .filter((g) => g && typeof g.id === 'string' && typeof g.name === 'string')
    .map((g) => ({
      ...g,
      name: g.name.trim() || 'Group',
      kind: g.kind ?? 'trip',
      colorToken: typeof g.colorToken === 'string' && g.colorToken ? g.colorToken : 'sage',
      memberIds: Array.isArray(g.memberIds) ? g.memberIds.filter((id) => typeof id === 'string') : [],
      simplifyDebts: g.simplifyDebts !== false,
      archivedAt: g.archivedAt ?? null,
      createdAt: safeString(g.createdAt, nowISO),
      deletedAt: g.deletedAt ?? null,
    }));

  const fxRates: Record<string, FxRateSnapshot> = {};
  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  if (raw.fxRates && typeof raw.fxRates === 'object') {
    for (const [key, val] of Object.entries(raw.fxRates)) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      if (
        val &&
        typeof val === 'object' &&
        typeof val.fromCurrency === 'string' &&
        typeof val.toCurrency === 'string' &&
        typeof val.rateMicro === 'number' &&
        Number.isFinite(val.rateMicro) &&
        val.rateMicro > 0 &&
        val.rateMicro <= 1_000_000_000_000
      ) {
        fxRates[key] = val;
      }
    }
  }

  const rawSettings = raw.settings ?? ({} as TabAppState['settings']);
  const currency: CurrencySymbol =
    rawSettings.currency === '$' ||
    rawSettings.currency === '€' ||
    rawSettings.currency === '£' ||
    rawSettings.currency === '₹'
      ? rawSettings.currency
      : '₹';
  const mode =
    rawSettings.mode === 'light' || rawSettings.mode === 'dark' || rawSettings.mode === 'system'
      ? rawSettings.mode
      : 'dark';

  const LEGACY_THEME_MAP: Record<string, TabAppState['settings']['themeId']> = {
    'electric-sage': 'ios-liquid',
    'tangerine-bloom': 'nothing-lucent',
  };
  const VALID_THEMES = new Set<TabAppState['settings']['themeId']>([
    'ios-liquid',
    'digital-lavender',
    'nothing-lucent',
    'cobalt-mist',
    'rose-quartz',
    'monochrome-ink',
  ]);
  const rawTheme = String(rawSettings.themeId ?? '');
  const mappedTheme = LEGACY_THEME_MAP[rawTheme] ?? rawTheme;
  const resolvedThemeId: TabAppState['settings']['themeId'] = VALID_THEMES.has(
    mappedTheme as TabAppState['settings']['themeId'],
  )
    ? (mappedTheme as TabAppState['settings']['themeId'])
    : 'monochrome-ink';

  return {
    ...raw,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    friends,
    expenses,
    settlements,
    groups,
    fxRates,
    settings: {
      themeId: resolvedThemeId,
      mode,
      currency,
      baseCurrencyCode: rawSettings.baseCurrencyCode || currencySymbolToCode(currency),
      monthlyBudget:
        typeof rawSettings.monthlyBudget === 'number' &&
        Number.isFinite(rawSettings.monthlyBudget) &&
        rawSettings.monthlyBudget > 0
          ? rawSettings.monthlyBudget
          : null,
      ...(typeof rawSettings.myDisplayName === 'string'
        ? { myDisplayName: rawSettings.myDisplayName.trim() }
        : {}),
      ...(typeof rawSettings.myUpiId === 'string' && rawSettings.myUpiId.trim()
        ? { myUpiId: rawSettings.myUpiId.trim() }
        : {}),
      fxAutoFetch: rawSettings.fxAutoFetch !== false,
      lastFxUpdatedAt: rawSettings.lastFxUpdatedAt ?? null,
      autoCheckUpdates: rawSettings.autoCheckUpdates !== false,
      releaseNotifications: rawSettings.releaseNotifications !== false,
    },
  };
}
