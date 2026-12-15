import type { TabAppState } from '../types/ledger';
import { getTodayISO } from './ledger';

function shiftDaysISO(baseISO: string, deltaDays: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function createDemoState(referenceTodayISO = getTodayISO()): TabAppState {
  const today = referenceTodayISO;
  const yesterday = shiftDaysISO(today, -1);
  const twoDaysAgo = shiftDaysISO(today, -2);
  const fourDaysAgo = shiftDaysISO(today, -4);
  const sixDaysAgo = shiftDaysISO(today, -6);

  return {
    friends: [
      { id: 'fr_rahul', name: 'Rahul', colorToken: 'sage', createdAt: `${sixDaysAgo}T09:00:00.000Z` },
      { id: 'fr_aman', name: 'Aman', colorToken: 'lavender', createdAt: `${sixDaysAgo}T09:05:00.000Z` },
      { id: 'fr_dev', name: 'Dev', colorToken: 'tangerine', createdAt: `${sixDaysAgo}T09:10:00.000Z` },
      { id: 'fr_priya', name: 'Priya', colorToken: 'cobalt', createdAt: `${sixDaysAgo}T09:15:00.000Z` },
    ],
    expenses: [
      {
        id: 'exp_demo_1',
        type: 'friend_paid',
        title: 'Momos & iced tea',
        category: 'snacks',
        dateISO: today,
        totalAmount: 560,
        myShare: 280,
        paidByFriendId: 'fr_rahul',
        splits: [],
        createdAt: `${today}T18:30:00.000Z`,
      },
      {
        id: 'exp_demo_2',
        type: 'solo',
        title: 'Metro & auto',
        category: 'travel',
        dateISO: today,
        totalAmount: 120,
        myShare: 120,
        splits: [],
        createdAt: `${today}T10:15:00.000Z`,
      },
      {
        id: 'exp_demo_3',
        type: 'i_paid',
        title: 'Pizza night',
        category: 'food',
        dateISO: yesterday,
        totalAmount: 1200,
        myShare: 300,
        splits: [
          { friendId: 'fr_aman', amount: 300 },
          { friendId: 'fr_dev', amount: 300 },
          { friendId: 'fr_priya', amount: 300 },
        ],
        createdAt: `${yesterday}T21:00:00.000Z`,
      },
      {
        id: 'exp_demo_4',
        type: 'friend_paid',
        title: 'Chai & samosa',
        category: 'snacks',
        dateISO: twoDaysAgo,
        totalAmount: 150,
        myShare: 60,
        paidByFriendId: 'fr_rahul',
        splits: [],
        createdAt: `${twoDaysAgo}T17:10:00.000Z`,
      },
      {
        id: 'exp_demo_5',
        type: 'friend_paid',
        title: 'Turf booking',
        category: 'outing',
        dateISO: fourDaysAgo,
        totalAmount: 1400,
        myShare: 140,
        paidByFriendId: 'fr_dev',
        splits: [{ friendId: 'fr_aman', amount: 140 }],
        createdAt: `${fourDaysAgo}T20:00:00.000Z`,
      },
      {
        id: 'exp_demo_6',
        type: 'solo',
        title: 'Cold brew & croissant',
        category: 'food',
        dateISO: sixDaysAgo,
        totalAmount: 240,
        myShare: 240,
        splits: [],
        createdAt: `${sixDaysAgo}T11:20:00.000Z`,
      },
    ],
    settlements: [
      {
        id: 'stl_demo_1',
        friendId: 'fr_priya',
        direction: 'friend_paid_me',
        amount: 300,
        dateISO: today,
        note: 'GPay settled',
        createdAt: `${today}T12:00:00.000Z`,
      },
    ],
    settings: {
      themeId: 'electric-sage',
      mode: 'dark',
      currency: '₹',
      monthlyBudget: 5000,
      autoCheckUpdates: true,
      releaseNotifications: true,
    },
    isSampleData: true,
    sampleBannerDismissed: false,
  };
}

export function createEmptyState(prevSettings?: TabAppState['settings']): TabAppState {
  return {
    friends: [],
    expenses: [],
    settlements: [],
    settings: prevSettings ?? {
      themeId: 'electric-sage',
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
