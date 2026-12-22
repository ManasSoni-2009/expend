export type ExpenseType = 'solo' | 'i_paid' | 'friend_paid';

export type ExpenseCategory =
  | 'food'
  | 'snacks'
  | 'outing'
  | 'travel'
  | 'shopping'
  | 'entertainment'
  | 'bills'
  | 'other';

export type ThemeId =
  | 'electric-sage'
  | 'digital-lavender'
  | 'tangerine-bloom'
  | 'cobalt-mist'
  | 'rose-quartz'
  | 'monochrome-ink';

export type ThemeMode = 'dark' | 'light';

export type CurrencySymbol = '₹' | '$' | '€' | '£';

export interface Friend {
  id: string;
  name: string;
  colorToken: string;
  createdAt: string;
}

export interface ExpenseSplit {
  friendId: string;
  amount: number;
}

export interface Expense {
  id: string;
  type: ExpenseType;
  title: string;
  category: ExpenseCategory;
  dateISO: string; // YYYY-MM-DD
  totalAmount: number;
  myShare: number;
  paidByFriendId?: string;
  splits: ExpenseSplit[];
  createdAt: string;
}

export type SettlementDirection = 'i_paid_friend' | 'friend_paid_me' | 'peer_to_peer';

export interface Settlement {
  id: string;
  /** Counterparty friend for user settlements; payer friendId when direction === 'peer_to_peer' */
  friendId: string;
  /** Recipient friendId when direction === 'peer_to_peer' */
  toFriendId?: string;
  direction: SettlementDirection;
  amount: number;
  dateISO: string; // YYYY-MM-DD
  note?: string;
  offsetGroupId?: string;
  createdAt: string;
}

export interface Settings {
  themeId: ThemeId;
  mode: ThemeMode;
  currency: CurrencySymbol;
  monthlyBudget: number | null;
  autoCheckUpdates?: boolean;
  releaseNotifications?: boolean;
}

export interface TabAppState {
  friends: Friend[];
  expenses: Expense[];
  settlements: Settlement[];
  settings: Settings;
  isSampleData: boolean;
  sampleBannerDismissed: boolean;
}

export interface FriendTimelineItem {
  id: string;
  kind: 'expense' | 'settlement';
  dateISO: string;
  createdAt: string;
  title: string;
  category?: ExpenseCategory;
  /** Positive = friend owes me more; Negative = I owe friend more */
  delta: number;
  runningBalanceAfter: number;
  totalBill?: number;
  myShare?: number;
  splitCount?: number;
  expenseType?: ExpenseType;
  settlementDirection?: SettlementDirection;
  sourceExpenseId?: string;
  sourceSettlementId?: string;
}

export interface SimplificationLineItem {
  id: string;
  title: string;
  amount: number;
  dateISO: string;
  category?: ExpenseCategory;
}

export interface FriendSimplification {
  grossOwedToMe: number;
  grossIOwe: number;
  mutualOffset: number;
  netSettledInCycle: number;
  /** Signed balance remaining right after the latest settlement boundary (0 after full settlement). */
  carriedFromPrevSettlement: number;
  /** Signed running balance immediately before the latest settlement event. */
  priorBeforeLastSettlement: number;
  /** Signed delta applied by the latest settlement event. */
  lastSettlementDelta: number;
  /** Raw note on the latest settlement event (null for full "Settled up" taps). */
  lastSettlementNote: string | null;
  lastSettlementDateISO: string | null;
  hasPriorSettlementBoundary: boolean;
  owedToMeItems: SimplificationLineItem[];
  iOweItems: SimplificationLineItem[];
}

export interface FriendLedger {
  friend: Friend;
  /** > 0 means friend owes me (To Collect); < 0 means I owe friend (To Pay); 0 means All Square */
  netBalance: number;
  status: 'to_pay' | 'to_collect' | 'settled';
  lastActivityDateISO: string | null;
  contextSubtitle: string;
  simplification: FriendSimplification;
  timeline: FriendTimelineItem[];
}

export interface SmartOffsetSuggestion {
  id: string;
  collectFrom: FriendLedger;
  payTo: FriendLedger;
  amount: number;
  collectBefore: number;
  collectAfter: number;
  payBefore: number;
  payAfter: number;
  clearsCount: number;
}

export interface SmartOffsetPlan {
  totalToPay: number;
  totalToCollect: number;
  netStanding: number;
  maxOffsettable: number;
  suggestions: SmartOffsetSuggestion[];
  transfersBefore: number;
  transfersAfterAll: number;
  paymentsSaved: number;
}

export interface DirectDebtEdge {
  fromId: string;
  toId: string;
  fromName: string;
  toName: string;
  amount: number;
}

export interface CircleTransfer {
  id: string;
  fromId: string;
  toId: string;
  fromName: string;
  toName: string;
  amount: number;
  involvesMe: boolean;
  explanation: string;
}

export interface CircleNetPosition {
  id: string;
  name: string;
  netBalance: number;
  colorToken?: string;
}

export interface PeerFriendBalance {
  friendId: string;
  otherFriend: Friend;
  /** > 0 means otherFriend owes friendId; < 0 means friendId owes otherFriend */
  netBalance: number;
  latestTitle: string | null;
  latestDateISO: string | null;
}

export interface CircleSimplificationPlan {
  rawEdges: DirectDebtEdge[];
  simplifiedTransfers: CircleTransfer[];
  netPositions: CircleNetPosition[];
  transfersBefore: number;
  transfersAfter: number;
  paymentsSaved: number;
  hasPeerDebts: boolean;
  peerEdgeCount: number;
  peerBalancesByFriendId: Record<string, PeerFriendBalance[]>;
}

export interface CategoryBreakdownItem {
  category: ExpenseCategory;
  amount: number;
  percent: number;
  count: number;
}

export interface DailySpendPoint {
  day: number;
  dateISO: string;
  amount: number;
  count: number;
}

export interface MonthlySummary {
  monthKey: string;
  myMonthlySpend: number;
  outOfPocketCash: number;
  soloSpend: number;
  iPaidMyShare: number;
  friendPaidMyShare: number;
  totalLentToFriends: number;
  totalOwedFromHangouts: number;
  expenses: Expense[];
  settlements: Settlement[];
  categoryBreakdown: CategoryBreakdownItem[];
  dailySeries: DailySpendPoint[];
}
