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

/** User preference in Settings ('system' follows OS prefers-color-scheme). */
export type ThemePreference = 'dark' | 'light' | 'system';

/** Concrete resolved palette mode passed to rendering & canvas APIs. */
export type ThemeMode = 'dark' | 'light';

export type CurrencySymbol = '₹' | '$' | '€' | '£';

/** ISO-4217 currency code (e.g. 'INR', 'USD', 'EUR', 'GBP', 'JPY', 'THB', 'KWD'). */
export type CurrencyCode = string;

export interface FxRateSnapshot {
  fromCurrency: CurrencyCode;
  toCurrency: CurrencyCode;
  /** Scaled integer: 1 unit of fromCurrency = (rateMicro / 1_000_000) units of toCurrency. */
  rateMicro: number;
  capturedAt: string; // ISO timestamp
  source: 'live' | 'manual' | 'identity';
}

export type SplitMode = 'equal' | 'exact' | 'percent' | 'shares' | 'adjustment';

export interface ExpensePayer {
  /** 'me' or a Friend.id */
  participantId: string;
  /** Paid amount in base currency (matches totalAmount unit). */
  amount: number;
}

export interface SplitParticipantInput {
  participantId: string; // 'me' or Friend.id
  /** Meaning depends on mode: exact amt | percent (0..100) | weight | signed adjustment */
  value: number;
}

export interface SplitSpec {
  mode: SplitMode;
  inputs: SplitParticipantInput[];
  excludeMe?: boolean;
}

export interface ReceiptAttachment {
  id: string;
  storageKey: string;
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png';
  width: number;
  height: number;
  sizeBytes: number;
}

export interface RevisionEntry {
  id: string;
  at: string; // ISO timestamp
  actorId: string; // 'me' or Firebase UID / Friend.id in live groups
  actorName: string;
  action: 'created' | 'edited' | 'deleted' | 'restored' | 'commented' | 'settled';
  summary: string;
  diff?: Record<string, { before: unknown; after: unknown }>;
}

export interface ExpenseComment {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
  disputeFlag?: boolean;
  resolvedAt?: string | null;
}

export type GroupKind = 'trip' | 'home' | 'couple' | 'event' | 'other';

export interface ExpenseGroup {
  id: string;
  name: string;
  kind: GroupKind;
  colorToken: string;
  memberIds: string[]; // Friend.ids ('me' is implicit)
  simplifyDebts: boolean;
  defaultCurrency?: CurrencyCode;
  defaultSplit?: SplitSpec;
  archivedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
  /** Optional linked Firebase Firestore circle ID (v2.3 live sync). */
  sharedCircleId?: string | null;
  deletedAt?: string | null;
}

export interface Friend {
  id: string;
  name: string;
  colorToken: string;
  createdAt: string;
  /** Optional UPI VPA handle (e.g. rahul@okaxis) — strictly user-entered, zero contacts access. */
  upiId?: string;
  /** Optional default percentage ratio for You in 1-on-1 splits (0..100). */
  defaultSplitRatioWithMe?: number;
  deletedAt?: string | null;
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
  /** Always stored in baseCurrency for deterministic offline math parity. */
  totalAmount: number;
  myShare: number;
  paidByFriendId?: string;
  splits: ExpenseSplit[];
  createdAt: string;
  /** Optional group container ID (null/undefined = direct / ungrouped). */
  groupId?: string | null;
  /** Multi-payer entries; when absent, falls back cleanly to legacy type/paidByFriendId. */
  payers?: ExpensePayer[];
  /** Preserves original %, shares, or adjustment inputs when editing. */
  splitSpec?: SplitSpec;
  /** Multi-currency receipt snapshot (totalAmount/myShare/splits stay in baseCurrency). */
  originalCurrency?: CurrencyCode;
  originalTotalAmount?: number;
  fxRate?: FxRateSnapshot;
  notes?: string;
  /** Optional local-only compressed photo attachment (zero OCR, zero cloud storage). */
  receipt?: ReceiptAttachment | null;
  updatedAt?: string;
  revision?: number;
  history?: RevisionEntry[];
  comments?: ExpenseComment[];
  commentCount?: number;
  hasOpenDispute?: boolean;
  deletedAt?: string | null;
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
  groupId?: string | null;
  paymentMethod?: 'cash' | 'upi' | 'bank' | 'offset' | 'other';
  upiRef?: string;
  updatedAt?: string;
  history?: RevisionEntry[];
  deletedAt?: string | null;
}

export interface Settings {
  themeId: ThemeId;
  mode: ThemePreference;
  currency: CurrencySymbol;
  baseCurrencyCode?: CurrencyCode;
  monthlyBudget: number | null;
  myDisplayName?: string;
  myUpiId?: string;
  fxAutoFetch?: boolean;
  lastFxUpdatedAt?: string | null;
  autoCheckUpdates?: boolean;
  releaseNotifications?: boolean;
}

export interface TabAppState {
  schemaVersion?: number;
  friends: Friend[];
  expenses: Expense[];
  settlements: Settlement[];
  groups?: ExpenseGroup[];
  fxRates?: Record<string, FxRateSnapshot>;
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
  groupId?: string | null;
  originalCurrency?: CurrencyCode;
  originalTotalAmount?: number;
  revision?: number;
  history?: RevisionEntry[];
  commentCount?: number;
  hasOpenDispute?: boolean;
  isMultiPayer?: boolean;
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

export interface GroupFriendBalanceRow {
  friend: Friend;
  /** > 0 means friend owes me inside this group; < 0 means I owe friend inside this group. */
  netWithMe: number;
  /** Friend's overall net position across all members of this group. */
  groupNetPosition: number;
}

export interface GroupSummary {
  group: ExpenseGroup;
  members: Friend[];
  expenseCount: number;
  totalGroupSpend: number;
  totalYouPaid: number;
  yourTotalShare: number;
  myNetInGroup: number;
  memberBalances: GroupFriendBalanceRow[];
  circlePlan: CircleSimplificationPlan;
  categoryBreakdown: CategoryBreakdownItem[];
  lastActivityDateISO: string | null;
  openDisputeCount: number;
  commentCount: number;
}

export interface CrossGroupFriendEntry {
  groupId: string | null;
  label: string;
  kind: GroupKind | 'direct';
  colorToken: string;
  /** > 0 means friend owes me here; < 0 means I owe friend here. */
  netBalance: number;
}
