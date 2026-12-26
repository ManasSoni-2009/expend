import type { TabAppState } from '../types/ledger';

export function createEmptyState(prevSettings?: TabAppState['settings']): TabAppState {
  return {
    schemaVersion: 2,
    friends: [],
    expenses: [],
    settlements: [],
    groups: [],
    fxRates: {},
    settings: prevSettings ?? {
      themeId: 'monochrome-ink',
      mode: 'dark',
      currency: '₹',
      baseCurrencyCode: 'INR',
      monthlyBudget: null,
      fxAutoFetch: true,
      autoCheckUpdates: true,
      releaseNotifications: true,
    },
    isSampleData: false,
    sampleBannerDismissed: true,
  };
}
