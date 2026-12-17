import type { TabAppState } from '../types/ledger';

export function createEmptyState(prevSettings?: TabAppState['settings']): TabAppState {
  return {
    friends: [],
    expenses: [],
    settlements: [],
    settings: prevSettings ?? {
      themeId: 'monochrome-ink',
      mode: 'dark',
      currency: '₹',
      monthlyBudget: null,
      autoCheckUpdates: true,
      releaseNotifications: true,
    },
    isSampleData: false,
    sampleBannerDismissed: true,
  };
}
