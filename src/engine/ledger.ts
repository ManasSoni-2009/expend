import type {
  CategoryBreakdownItem,
  CircleNetPosition,
  CircleSimplificationPlan,
  CircleTransfer,
  CurrencySymbol,
  DailySpendPoint,
  DirectDebtEdge,
  Expense,
  ExpenseCategory,
  Friend,
  FriendLedger,
  FriendSimplification,
  FriendTimelineItem,
  MonthlySummary,
  PeerFriendBalance,
  Settlement,
  SimplificationLineItem,
  SmartOffsetPlan,
  SmartOffsetSuggestion,
  TabAppState,
} from '../types/ledger';
import { formatCurrency, fromPaise, toPaise } from './currency';
import { getActiveExpenses, getActiveFriends, getActiveSettlements } from './auditTrail';
import { expandExpenseToPairwiseCredits, getMyOutOfPocketPaise } from './multiPayer';

let lastStampMs = 0;
let idSequence = 0;

/**
 * Generates strictly monotonic ISO timestamps and unique IDs so rapid double-taps,
 * paired offsets, and circle rewrites always have unambiguous chronological order.
 */
function nextMonotonicStamp(prefix: string): { id: string; createdAt: string } {
  const now = Date.now();
  lastStampMs = now > lastStampMs ? now : lastStampMs + 1;
  idSequence = (idSequence + 1) % 1_000_000;
  const seq = String(idSequence).padStart(6, '0');
  const rand = Math.random().toString(36).slice(2, 6);
  return {
    id: `${prefix}_${lastStampMs}_${seq}_${rand}`,
    createdAt: new Date(lastStampMs).toISOString(),
  };
}

function parseCreatedAtEpoch(createdAt: string): number {
  const parsed = Date.parse(createdAt);
  return Number.isFinite(parsed) ? parsed : 0;
}

export const EXPENSE_CATEGORIES: Array<{
  id: ExpenseCategory;
  label: string;
  shortLabel: string;
}> = [
  { id: 'food', label: 'Food', shortLabel: 'Food' },
  { id: 'snacks', label: 'Chai & Snacks', shortLabel: 'Chai & Snacks' },
  { id: 'outing', label: 'Hangouts', shortLabel: 'Hangouts' },
  { id: 'travel', label: 'Travel', shortLabel: 'Travel' },
  { id: 'shopping', label: 'Shopping', shortLabel: 'Shopping' },
  { id: 'entertainment', label: 'Entertainment', shortLabel: 'Entertainment' },
  { id: 'bills', label: 'Bills', shortLabel: 'Bills' },
  { id: 'other', label: 'Other', shortLabel: 'Other' },
];

export function getTodayISO(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMonthKey(dateISO: string): string {
  return dateISO.slice(0, 7);
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  const date = new Date(Date.UTC(y, m + deltaMonths, 1));
  const nextY = date.getUTCFullYear();
  const nextM = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${nextY}-${nextM}`;
}

export function formatMonthLabel(monthKey: string, style: 'short' | 'long' = 'short'): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  const date = new Date(Date.UTC(y, m, 15));
  return new Intl.DateTimeFormat('en-US', {
    month: style,
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function formatMonthUpperName(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  const date = new Date(Date.UTC(y, m, 15));
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    timeZone: 'UTC',
  })
    .format(date)
    .toUpperCase();
}

export function formatRelativeDateLabel(dateISO: string, referenceTodayISO = getTodayISO()): string {
  if (dateISO === referenceTodayISO) return 'Today';
  const ref = new Date(`${referenceTodayISO}T00:00:00Z`).getTime();
  const target = new Date(`${dateISO}T00:00:00Z`).getTime();
  const diffDays = Math.round((ref - target) / 86_400_000);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays > 1 && diffDays <= 6) return `${diffDays} days ago`;
  const d = new Date(`${dateISO}T00:00:00Z`);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

export interface SortableLedgerEvent {
  id: string;
  dateISO: string;
  createdAt: string;
  kind?: 'expense' | 'settlement';
}

function eventKindOrder(kind?: 'expense' | 'settlement'): number {
  return kind === 'settlement' ? 1 : 0;
}

export function compareEventsChronological(a: SortableLedgerEvent, b: SortableLedgerEvent): number {
  if (a.dateISO !== b.dateISO) return a.dateISO.localeCompare(b.dateISO);
  const tA = parseCreatedAtEpoch(a.createdAt);
  const tB = parseCreatedAtEpoch(b.createdAt);
  if (tA !== tB) return tA - tB;
  const kDiff = eventKindOrder(a.kind) - eventKindOrder(b.kind);
  if (kDiff !== 0) return kDiff;
  return a.id.localeCompare(b.id);
}

export function compareEventsNewestFirst(a: SortableLedgerEvent, b: SortableLedgerEvent): number {
  return compareEventsChronological(b, a);
}

function sortNewestFirst<T extends SortableLedgerEvent>(items: T[]): T[] {
  return [...items].sort(compareEventsNewestFirst);
}

function sortChronological<T extends SortableLedgerEvent>(items: T[]): T[] {
  return [...items].sort(compareEventsChronological);
}

export function getMonthlySummary(state: TabAppState, monthKey: string): MonthlySummary {
  const activeFriends = getActiveFriends(state);
  const monthExpenses = sortNewestFirst(
    getActiveExpenses(state).filter((e) => getMonthKey(e.dateISO) === monthKey),
  );
  const monthSettlements = sortNewestFirst(
    getActiveSettlements(state).filter((s) => getMonthKey(s.dateISO) === monthKey),
  );
  const validFriendIds = new Set(activeFriends.map((f) => f.id));

  let myMonthlySpendPaise = 0;
  let outOfPocketPaise = 0;
  let soloPaise = 0;
  let iPaidMySharePaise = 0;
  let friendPaidMySharePaise = 0;
  let totalLentPaise = 0;
  let totalOwedPaise = 0;

  const categoryTotals = new Map<ExpenseCategory, { paise: number; count: number }>();
  const dayTotals = new Map<string, { paise: number; count: number }>();

  for (const exp of monthExpenses) {
    const sharePaise = Math.max(0, toPaise(exp.myShare));
    myMonthlySpendPaise += sharePaise;
    outOfPocketPaise += getMyOutOfPocketPaise(exp, validFriendIds);

    if (exp.payers && exp.payers.length > 1) {
      const credits = expandExpenseToPairwiseCredits(exp, validFriendIds);
      const myPaid = getMyOutOfPocketPaise(exp, validFriendIds);
      if (myPaid >= sharePaise) {
        iPaidMySharePaise += sharePaise;
      } else {
        friendPaidMySharePaise += sharePaise;
      }
      for (const c of credits) {
        if (c.creditorId === 'me') totalLentPaise += c.amountPaise;
        else if (c.debtorId === 'me') totalOwedPaise += c.amountPaise;
      }
    } else if (exp.type === 'solo') {
      soloPaise += sharePaise;
    } else if (exp.type === 'i_paid') {
      iPaidMySharePaise += sharePaise;
      for (const sp of exp.splits) {
        const spPaise = Math.max(0, toPaise(sp.amount));
        if (spPaise > 0 && validFriendIds.has(sp.friendId)) {
          totalLentPaise += spPaise;
        }
      }
    } else if (exp.type === 'friend_paid') {
      // Friend paid out-of-pocket today; my cash out today is 0, my consumption is myShare.
      friendPaidMySharePaise += sharePaise;
      if (sharePaise > 0 && exp.paidByFriendId && validFriendIds.has(exp.paidByFriendId)) {
        totalOwedPaise += sharePaise;
      }
    }

    if (sharePaise > 0) {
      const prevCat = categoryTotals.get(exp.category) ?? { paise: 0, count: 0 };
      categoryTotals.set(exp.category, {
        paise: prevCat.paise + sharePaise,
        count: prevCat.count + 1,
      });

      const prevDay = dayTotals.get(exp.dateISO) ?? { paise: 0, count: 0 };
      dayTotals.set(exp.dateISO, {
        paise: prevDay.paise + sharePaise,
        count: prevDay.count + 1,
      });
    }
  }

  // Largest-Remainder Method so non-empty monthly category percentages always sum to 100%
  const sortedCategories = Array.from(categoryTotals.entries())
    .map(([category, data]) => ({
      category,
      paise: data.paise,
      count: data.count,
    }))
    .sort((a, b) => b.paise - a.paise || a.category.localeCompare(b.category));

  const pctByIndex = new Map<number, number>();
  if (myMonthlySpendPaise > 0 && sortedCategories.length > 0) {
    const items = sortedCategories.map((item, idx) => {
      const exact = (item.paise / myMonthlySpendPaise) * 100;
      const floored = Math.floor(exact);
      return { idx, floored, frac: exact - floored };
    });
    let remainder = 100 - items.reduce((acc, x) => acc + x.floored, 0);
    const byFraction = [...items].sort((a, b) => b.frac - a.frac || a.idx - b.idx);
    for (let i = 0; i < byFraction.length && remainder > 0; i += 1) {
      byFraction[i].floored += 1;
      remainder -= 1;
    }
    for (const item of items) {
      pctByIndex.set(item.idx, item.floored);
    }
  }

  const categoryBreakdown: CategoryBreakdownItem[] = sortedCategories.map((item, idx) => ({
    category: item.category,
    amount: fromPaise(item.paise),
    percent: pctByIndex.get(idx) ?? 0,
    count: item.count,
  }));

  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const isValidMonth = Number.isInteger(y) && Number.isInteger(m) && m >= 1 && m <= 12;
  const daysInMonth = isValidMonth ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 30;

  const dailySeries: DailySpendPoint[] = Array.from({ length: daysInMonth }, (_, idx) => {
    const day = idx + 1;
    const dateISO = `${monthKey}-${String(day).padStart(2, '0')}`;
    const entry = dayTotals.get(dateISO);
    return {
      day,
      dateISO,
      amount: entry ? fromPaise(entry.paise) : 0,
      count: entry?.count ?? 0,
    };
  });

  return {
    monthKey,
    myMonthlySpend: fromPaise(myMonthlySpendPaise),
    outOfPocketCash: fromPaise(outOfPocketPaise),
    soloSpend: fromPaise(soloPaise),
    iPaidMyShare: fromPaise(iPaidMySharePaise),
    friendPaidMyShare: fromPaise(friendPaidMySharePaise),
    totalLentToFriends: fromPaise(totalLentPaise),
    totalOwedFromHangouts: fromPaise(totalOwedPaise),
    expenses: monthExpenses,
    settlements: monthSettlements,
    categoryBreakdown,
    dailySeries,
  };
}

export interface RhythmSeriesResult {
  points: DailySpendPoint[];
  totalSpend: number;
  expenseCount: number;
  avgPerDay: number;
  rangeLabel: string;
  bucketedWeekly: boolean;
}

function addDaysISO(dateISO: string, deltaDays: number): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function formatShortMonthDay(dateISO: string): string {
  const dt = new Date(`${dateISO}T00:00:00Z`);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

function daysBetweenInclusive(startISO: string, endISO: string): number {
  const a = new Date(`${startISO}T00:00:00Z`).getTime();
  const b = new Date(`${endISO}T00:00:00Z`).getTime();
  return Math.max(1, Math.round((b - a) / 86_400_000) + 1);
}

/**
 * Builds date- and filter-reactive daily (or weekly when range > 62 days) bars
 * for the Ledger rhythm chart, using exact integer paise math.
 */
export function buildRhythmSeries(params: {
  expenses: Expense[];
  selectedMonth: string;
  rhythmWindow: '7d' | 'month';
  dateFrom?: string;
  dateTo?: string;
  todayISO?: string;
}): RhythmSeriesResult {
  const { expenses, selectedMonth, rhythmWindow } = params;
  const todayISO = params.todayISO ?? getTodayISO();
  const active = expenses.filter((e) => !e.deletedAt);

  let rawStart = (params.dateFrom ?? '').trim();
  let rawEnd = (params.dateTo ?? '').trim();
  const hasExplicitRange = Boolean(rawStart || rawEnd);

  let startISO: string;
  let endISO: string;
  let rangeLabel: string;

  if (hasExplicitRange) {
    if (rawStart && !rawEnd) {
      rawEnd = todayISO >= rawStart ? todayISO : addDaysISO(rawStart, 6);
    } else if (!rawStart && rawEnd) {
      rawStart = `${getMonthKey(rawEnd)}-01`;
      if (rawStart > rawEnd) rawStart = addDaysISO(rawEnd, -6);
    }
    if (rawStart > rawEnd) {
      const tmp = rawStart;
      rawStart = rawEnd;
      rawEnd = tmp;
    }
    startISO = rawStart;
    endISO = rawEnd;
    rangeLabel =
      startISO === endISO
        ? formatShortMonthDay(startISO)
        : `${formatShortMonthDay(startISO)} – ${formatShortMonthDay(endISO)}`;
  } else {
    const [yStr, mStr] = selectedMonth.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    const isValidMonth = Number.isInteger(y) && Number.isInteger(m) && m >= 1 && m <= 12;
    const daysInMonth = isValidMonth ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 30;
    const monthStart = `${selectedMonth}-01`;
    const monthEnd = `${selectedMonth}-${String(daysInMonth).padStart(2, '0')}`;

    if (rhythmWindow === 'month') {
      startISO = monthStart;
      endISO = monthEnd;
      rangeLabel = formatMonthLabel(selectedMonth, 'long');
    } else {
      const isCurrentMonth = selectedMonth === getMonthKey(todayISO);
      if (isCurrentMonth) {
        endISO = todayISO;
        startISO = addDaysISO(endISO, -6);
      } else {
        const monthExpenseDates = active
          .map((e) => e.dateISO)
          .filter((d) => getMonthKey(d) === selectedMonth)
          .sort();
        const anchorEnd =
          monthExpenseDates.length > 0
            ? monthExpenseDates[monthExpenseDates.length - 1]
            : `${selectedMonth}-07`;
        endISO = anchorEnd > monthEnd ? monthEnd : anchorEnd;
        startISO = addDaysISO(endISO, -6);
        if (startISO < monthStart) {
          startISO = monthStart;
          endISO = addDaysISO(monthStart, Math.min(6, daysInMonth - 1));
        }
      }
      rangeLabel = `${formatShortMonthDay(startISO)} – ${formatShortMonthDay(endISO)}`;
    }
  }

  const dayTotals = new Map<string, { paise: number; count: number }>();
  let totalPaise = 0;
  let expenseCount = 0;

  for (const exp of active) {
    if (exp.dateISO < startISO || exp.dateISO > endISO) continue;
    const sharePaise = Math.max(0, toPaise(exp.myShare));
    totalPaise += sharePaise;
    expenseCount += 1;
    const prev = dayTotals.get(exp.dateISO) ?? { paise: 0, count: 0 };
    dayTotals.set(exp.dateISO, {
      paise: prev.paise + sharePaise,
      count: prev.count + 1,
    });
  }

  const totalDays = daysBetweenInclusive(startISO, endISO);
  const bucketedWeekly = totalDays > 62;
  const points: DailySpendPoint[] = [];

  if (bucketedWeekly) {
    let cursor = startISO;
    let bucketIdx = 1;
    while (cursor <= endISO && bucketIdx <= 54) {
      const bucketEndRaw = addDaysISO(cursor, 6);
      const bucketEnd = bucketEndRaw < endISO ? bucketEndRaw : endISO;
      let bPaise = 0;
      let bCount = 0;
      let d = cursor;
      while (d <= bucketEnd) {
        const entry = dayTotals.get(d);
        if (entry) {
          bPaise += entry.paise;
          bCount += entry.count;
        }
        d = addDaysISO(d, 1);
      }
      points.push({
        day: Number(cursor.slice(8, 10)),
        dateISO: cursor,
        amount: fromPaise(bPaise),
        count: bCount,
      });
      cursor = addDaysISO(bucketEnd, 1);
      bucketIdx += 1;
    }
  } else {
    for (let i = 0; i < totalDays; i += 1) {
      const iso = addDaysISO(startISO, i);
      const entry = dayTotals.get(iso);
      points.push({
        day: Number(iso.slice(8, 10)),
        dateISO: iso,
        amount: entry ? fromPaise(entry.paise) : 0,
        count: entry?.count ?? 0,
      });
    }
  }

  return {
    points,
    totalSpend: fromPaise(totalPaise),
    expenseCount,
    avgPerDay: fromPaise(Math.round(totalPaise / Math.max(1, totalDays))),
    rangeLabel,
    bucketedWeekly,
  };
}

interface RawFriendEvent {
  id: string;
  kind: 'expense' | 'settlement';
  dateISO: string;
  createdAt: string;
  title: string;
  category?: ExpenseCategory;
  delta: number;
  totalBill?: number;
  myShare?: number;
  splitCount?: number;
  expenseType?: Expense['type'];
  settlementDirection?: Settlement['direction'];
  sourceExpenseId?: string;
  sourceSettlementId?: string;
  groupId?: string | null;
  originalCurrency?: string;
  originalTotalAmount?: number;
  revision?: number;
  history?: Expense['history'];
  commentCount?: number;
  hasOpenDispute?: boolean;
  isMultiPayer?: boolean;
}

export function getFriendLedgers(
  state: TabAppState,
  referenceTodayISO = getTodayISO(),
): {
  ledgers: FriendLedger[];
  toPayList: FriendLedger[];
  toCollectList: FriendLedger[];
  pendingList: FriendLedger[];
  totalToPay: number;
  totalToCollect: number;
} {
  const activeFriends = getActiveFriends(state);
  const activeExpenses = getActiveExpenses(state);
  const activeSettlements = getActiveSettlements(state);
  const validFriendIds = new Set(activeFriends.map((f) => f.id));

  const eventsByFriend = new Map<string, RawFriendEvent[]>();
  for (const f of activeFriends) {
    eventsByFriend.set(f.id, []);
  }

  for (const exp of activeExpenses) {
    const credits = expandExpenseToPairwiseCredits(exp, validFriendIds);
    const splitCount =
      exp.splits.filter((sp) => toPaise(sp.amount) > 0).length + (toPaise(exp.myShare) > 0 ? 1 : 0);
    const isMultiPayer = Boolean(exp.payers && exp.payers.length > 1);

    for (const c of credits) {
      if (c.creditorId === 'me' && c.debtorId !== 'me') {
        const list = eventsByFriend.get(c.debtorId);
        if (!list) continue;
        list.push({
          id: `${exp.id}:${c.debtorId}`,
          kind: 'expense',
          dateISO: exp.dateISO,
          createdAt: exp.createdAt,
          title: exp.title,
          category: exp.category,
          delta: fromPaise(c.amountPaise),
          totalBill: exp.totalAmount,
          myShare: exp.myShare,
          splitCount,
          expenseType: exp.type,
          sourceExpenseId: exp.id,
          groupId: exp.groupId ?? null,
          originalCurrency: exp.originalCurrency,
          originalTotalAmount: exp.originalTotalAmount,
          revision: exp.revision,
          history: exp.history,
          commentCount: exp.commentCount ?? exp.comments?.length ?? 0,
          hasOpenDispute: exp.hasOpenDispute,
          isMultiPayer,
        });
      } else if (c.debtorId === 'me' && c.creditorId !== 'me') {
        const list = eventsByFriend.get(c.creditorId);
        if (!list) continue;
        list.push({
          id: `${exp.id}:paidby:${c.creditorId}`,
          kind: 'expense',
          dateISO: exp.dateISO,
          createdAt: exp.createdAt,
          title: exp.title,
          category: exp.category,
          delta: fromPaise(-c.amountPaise),
          totalBill: exp.totalAmount,
          myShare: exp.myShare,
          splitCount,
          expenseType: exp.type,
          sourceExpenseId: exp.id,
          groupId: exp.groupId ?? null,
          originalCurrency: exp.originalCurrency,
          originalTotalAmount: exp.originalTotalAmount,
          revision: exp.revision,
          history: exp.history,
          commentCount: exp.commentCount ?? exp.comments?.length ?? 0,
          hasOpenDispute: exp.hasOpenDispute,
          isMultiPayer,
        });
      }
    }
  }

  for (const stl of activeSettlements) {
    if (stl.direction === 'peer_to_peer') continue;
    const stlPaise = toPaise(stl.amount);
    const list = eventsByFriend.get(stl.friendId);
    if (!list || stlPaise <= 0) continue;
    const deltaPaise = stl.direction === 'i_paid_friend' ? stlPaise : -stlPaise;
    list.push({
      id: stl.id,
      kind: 'settlement',
      dateISO: stl.dateISO,
      createdAt: stl.createdAt,
      title: stl.note?.trim() || (stl.direction === 'i_paid_friend' ? 'Settled up (You paid)' : 'Settled up (Paid you)'),
      delta: fromPaise(deltaPaise),
      settlementDirection: stl.direction,
      sourceSettlementId: stl.id,
      groupId: stl.groupId ?? null,
    });
  }

  const ledgers: FriendLedger[] = activeFriends.map((friend: Friend) => {
    const chrono = sortChronological(eventsByFriend.get(friend.id) ?? []);
    let runningPaise = 0;
    let lastZeroIndex = -1;
    let lastSettlementIndex = -1;
    const runningPaiseAtIdx: number[] = [];

    const timelineChrono: FriendTimelineItem[] = chrono.map((ev, idx) => {
      const deltaPaise = toPaise(ev.delta);
      runningPaise += deltaPaise;
      if (runningPaise === 0) {
        lastZeroIndex = idx;
      }
      if (ev.kind === 'settlement') {
        lastSettlementIndex = idx;
      }
      runningPaiseAtIdx.push(runningPaise);
      return {
        ...ev,
        delta: fromPaise(deltaPaise),
        runningBalanceAfter: fromPaise(runningPaise),
      };
    });

    const netBalance = fromPaise(runningPaise);
    const status: FriendLedger['status'] =
      runningPaise < 0 ? 'to_pay' : runningPaise > 0 ? 'to_collect' : 'settled';

    // Strict post-settlement cycle boundary: exclude all items at or before the latest settlement
    // (or zero balance). Unpaid residuals from partial settlements fold into carriedFromPrevSettlement.
    const cycleBoundaryIndex = Math.max(lastZeroIndex, lastSettlementIndex);
    const hasPriorSettlementBoundary = lastSettlementIndex >= 0;
    const lastSettlementDateISO =
      lastSettlementIndex >= 0 ? timelineChrono[lastSettlementIndex].dateISO : null;
    const carriedPaise =
      cycleBoundaryIndex >= 0 ? (runningPaiseAtIdx[cycleBoundaryIndex] ?? 0) : 0;

    const activeCycle = timelineChrono.slice(cycleBoundaryIndex + 1);
    const activeExpenseSlice = activeCycle.filter((item) => item.kind === 'expense');

    const owedToMeItems: SimplificationLineItem[] = [];
    const iOweItems: SimplificationLineItem[] = [];
    let grossOwedToMePaise = 0;
    let grossIOwePaise = 0;

    for (const item of activeExpenseSlice) {
      const itemPaise = toPaise(item.delta);
      if (itemPaise > 0) {
        grossOwedToMePaise += itemPaise;
        owedToMeItems.push({
          id: item.id,
          title: item.title,
          amount: fromPaise(itemPaise),
          dateISO: item.dateISO,
          category: item.category,
        });
      } else if (itemPaise < 0) {
        const absPaise = Math.abs(itemPaise);
        grossIOwePaise += absPaise;
        iOweItems.push({
          id: item.id,
          title: item.title,
          amount: fromPaise(absPaise),
          dateISO: item.dateISO,
          category: item.category,
        });
      }
    }

    const effectiveOwedPaise = grossOwedToMePaise + (carriedPaise > 0 ? carriedPaise : 0);
    const effectiveIOwePaise = grossIOwePaise + (carriedPaise < 0 ? -carriedPaise : 0);
    const mutualOffsetPaise = Math.min(effectiveOwedPaise, effectiveIOwePaise);

    const lastSettlementRawNote =
      lastSettlementIndex >= 0
        ? (activeSettlements.find((s) => s.id === timelineChrono[lastSettlementIndex].sourceSettlementId)?.note?.trim() ?? null)
        : null;
    const priorBeforeLastSettlementPaise =
      lastSettlementIndex > 0 ? (runningPaiseAtIdx[lastSettlementIndex - 1] ?? 0) : 0;
    const lastSettlementDeltaPaise =
      lastSettlementIndex >= 0 ? toPaise(timelineChrono[lastSettlementIndex].delta) : 0;

    const simplification: FriendSimplification = {
      grossOwedToMe: fromPaise(grossOwedToMePaise),
      grossIOwe: fromPaise(grossIOwePaise),
      mutualOffset: fromPaise(mutualOffsetPaise),
      netSettledInCycle: 0,
      carriedFromPrevSettlement: fromPaise(carriedPaise),
      priorBeforeLastSettlement: fromPaise(priorBeforeLastSettlementPaise),
      lastSettlementDelta: fromPaise(lastSettlementDeltaPaise),
      lastSettlementNote: lastSettlementRawNote,
      lastSettlementDateISO,
      hasPriorSettlementBoundary,
      owedToMeItems: [...owedToMeItems].reverse(),
      iOweItems: [...iOweItems].reverse(),
    };

    const latestEvent = timelineChrono[timelineChrono.length - 1] ?? null;
    const lastActivityDateISO = latestEvent?.dateISO ?? null;

    let contextSubtitle = 'No hangouts logged yet';
    if (status === 'settled' && latestEvent) {
      contextSubtitle = `All square · ${formatRelativeDateLabel(latestEvent.dateISO, referenceTodayISO)}`;
    } else if (activeExpenseSlice.length > 0) {
      const latestExp = activeExpenseSlice[activeExpenseSlice.length - 1];
      const extraCount = activeExpenseSlice.length - 1;
      const dateText = formatRelativeDateLabel(latestExp.dateISO, referenceTodayISO);
      contextSubtitle =
        extraCount > 0
          ? `${latestExp.title} · +${extraCount} more · ${dateText}`
          : `${latestExp.title} · ${dateText}`;
    } else if (hasPriorSettlementBoundary && lastSettlementDateISO) {
      contextSubtitle = `After settlement · ${formatRelativeDateLabel(lastSettlementDateISO, referenceTodayISO)}`;
    } else if (latestEvent) {
      contextSubtitle = `${latestEvent.title} · ${formatRelativeDateLabel(latestEvent.dateISO, referenceTodayISO)}`;
    }

    return {
      friend,
      netBalance,
      status,
      lastActivityDateISO,
      contextSubtitle,
      simplification,
      timeline: [...timelineChrono].reverse(),
    };
  });

  ledgers.sort((a, b) => {
    const aActive = a.status !== 'settled' ? 1 : 0;
    const bActive = b.status !== 'settled' ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    if (aActive && bActive) {
      return toPaise(Math.abs(b.netBalance)) - toPaise(Math.abs(a.netBalance));
    }
    const aDate = a.lastActivityDateISO ?? '';
    const bDate = b.lastActivityDateISO ?? '';
    if (aDate !== bDate) return bDate.localeCompare(aDate);
    return a.friend.name.localeCompare(b.friend.name);
  });

  const toPayList = ledgers.filter((l) => l.status === 'to_pay');
  const toCollectList = ledgers.filter((l) => l.status === 'to_collect');
  const pendingList = ledgers.filter((l) => l.status !== 'settled');

  const totalToPay = fromPaise(
    toPayList.reduce((acc, item) => acc + toPaise(Math.abs(item.netBalance)), 0),
  );
  const totalToCollect = fromPaise(
    toCollectList.reduce((acc, item) => acc + toPaise(item.netBalance), 0),
  );

  return {
    ledgers,
    toPayList,
    toCollectList,
    pendingList,
    totalToPay,
    totalToCollect,
  };
}

export function buildSettlementRecord(
  friendId: string,
  currentNetBalance: number,
  amount?: number,
  dateISO = getTodayISO(),
  note?: string,
  extra?: { groupId?: string | null; paymentMethod?: Settlement['paymentMethod']; upiRef?: string },
): Settlement | null {
  const balancePaise = toPaise(currentNetBalance);
  if (balancePaise === 0) return null;
  const absPaise = Math.abs(balancePaise);
  const settlePaise =
    amount !== undefined ? Math.min(Math.max(0, toPaise(amount)), absPaise) : absPaise;
  if (settlePaise <= 0) return null;

  const direction: Settlement['direction'] =
    balancePaise < 0 ? 'i_paid_friend' : 'friend_paid_me';
  const stamp = nextMonotonicStamp('stl');

  return {
    id: stamp.id,
    friendId,
    direction,
    amount: fromPaise(settlePaise),
    dateISO,
    note: note?.trim() || undefined,
    createdAt: stamp.createdAt,
    ...(extra?.groupId !== undefined ? { groupId: extra.groupId } : {}),
    ...(extra?.paymentMethod ? { paymentMethod: extra.paymentMethod } : {}),
    ...(extra?.upiRef ? { upiRef: extra.upiRef } : {}),
  };
}

/**
 * Create a paired reversible settlement transfer redirecting what a debtor owes
 * directly toward a creditor, simplifying both open balances with zero impact on spend.
 */
export function buildSmartOffsetSettlements(
  collectFriendId: string,
  collectFriendName: string,
  payFriendId: string,
  payFriendName: string,
  amount: number,
  dateISO = getTodayISO(),
): [Settlement, Settlement] | null {
  const safePaise = toPaise(amount);
  if (safePaise <= 0 || !collectFriendId || !payFriendId || collectFriendId === payFriendId) {
    return null;
  }
  const safeAmt = fromPaise(safePaise);
  const groupStamp = nextMonotonicStamp('off');
  const collectStamp = nextMonotonicStamp('stl');
  const payStamp = nextMonotonicStamp('stl');

  return [
    {
      id: `${collectStamp.id}_c`,
      friendId: collectFriendId,
      direction: 'friend_paid_me',
      amount: safeAmt,
      dateISO,
      note: `Offset → Paid ${payFriendName}`,
      offsetGroupId: groupStamp.id,
      createdAt: collectStamp.createdAt,
    },
    {
      id: `${payStamp.id}_p`,
      friendId: payFriendId,
      direction: 'i_paid_friend',
      amount: safeAmt,
      dateISO,
      note: `Offset ← Covered by ${collectFriendName}`,
      offsetGroupId: groupStamp.id,
      createdAt: payStamp.createdAt,
    },
  ];
}

/**
 * Compute minimum-transfer relay suggestions across open To-Pay and To-Collect tabs,
 * prioritizing exact cancellations first to eliminate as many separate transfers as possible.
 */
export function computeSmartOffsets(
  toPayList: FriendLedger[],
  toCollectList: FriendLedger[],
): SmartOffsetPlan {
  const totalToPayPaise = toPayList.reduce((sum, item) => sum + toPaise(Math.abs(item.netBalance)), 0);
  const totalToCollectPaise = toCollectList.reduce((sum, item) => sum + toPaise(item.netBalance), 0);
  const totalToPay = fromPaise(totalToPayPaise);
  const totalToCollect = fromPaise(totalToCollectPaise);
  const netStanding = fromPaise(totalToCollectPaise - totalToPayPaise);
  const maxOffsettable = fromPaise(Math.min(totalToPayPaise, totalToCollectPaise));
  const transfersBefore = toPayList.length + toCollectList.length;

  if (toPayList.length === 0 || toCollectList.length === 0) {
    return {
      totalToPay,
      totalToCollect,
      netStanding,
      maxOffsettable: 0,
      suggestions: [],
      transfersBefore,
      transfersAfterAll: transfersBefore,
      paymentsSaved: 0,
    };
  }

  const collectors = toCollectList
    .map((ledger) => ({ ledger, remPaise: toPaise(ledger.netBalance) }))
    .filter((c) => c.remPaise > 0)
    .sort((a, b) => b.remPaise - a.remPaise);
  const payers = toPayList
    .map((ledger) => ({ ledger, remPaise: toPaise(Math.abs(ledger.netBalance)) }))
    .filter((p) => p.remPaise > 0)
    .sort((a, b) => b.remPaise - a.remPaise);

  const suggestions: SmartOffsetSuggestion[] = [];
  const pushMatch = (
    cEntry: { ledger: FriendLedger; remPaise: number },
    pEntry: { ledger: FriendLedger; remPaise: number },
  ) => {
    const transferPaise = Math.min(cEntry.remPaise, pEntry.remPaise);
    if (transferPaise <= 0) return;
    const collectBefore = fromPaise(cEntry.remPaise);
    const payBefore = fromPaise(-pEntry.remPaise);
    cEntry.remPaise -= transferPaise;
    pEntry.remPaise -= transferPaise;

    const clearsCount = (cEntry.remPaise === 0 ? 1 : 0) + (pEntry.remPaise === 0 ? 1 : 0);
    suggestions.push({
      id: `${cEntry.ledger.friend.id}->${pEntry.ledger.friend.id}`,
      collectFrom: cEntry.ledger,
      payTo: pEntry.ledger,
      amount: fromPaise(transferPaise),
      collectBefore,
      collectAfter: fromPaise(cEntry.remPaise),
      payBefore,
      payAfter: pEntry.remPaise === 0 ? 0 : fromPaise(-pEntry.remPaise),
      clearsCount,
    });
  };

  // Pass 1: Exact equal-amount cancellations clear 2 tabs in 1 transfer
  for (const cEntry of collectors) {
    if (cEntry.remPaise <= 0) continue;
    const exactPayer = payers.find(
      (pEntry) => pEntry.remPaise > 0 && pEntry.remPaise === cEntry.remPaise,
    );
    if (exactPayer) {
      pushMatch(cEntry, exactPayer);
    }
  }

  // Pass 2: Greedy pairing from largest remaining balances
  for (const cEntry of collectors) {
    if (cEntry.remPaise <= 0) continue;
    for (const pEntry of payers) {
      if (pEntry.remPaise <= 0) continue;
      if (cEntry.remPaise <= 0) break;
      pushMatch(cEntry, pEntry);
    }
  }

  const remainingCollectors = collectors.filter((c) => c.remPaise > 0).length;
  const remainingPayers = payers.filter((p) => p.remPaise > 0).length;
  const transfersAfterAll = remainingCollectors + remainingPayers;

  return {
    totalToPay,
    totalToCollect,
    netStanding,
    maxOffsettable,
    suggestions,
    transfersBefore,
    transfersAfterAll,
    paymentsSaved: Math.max(0, transfersBefore - transfersAfterAll),
  };
}

export function getOpenCycleItems(ledger: FriendLedger): FriendTimelineItem[] {
  const chrono = [...ledger.timeline].reverse();
  let lastZero = -1;
  let lastSettlement = -1;
  chrono.forEach((item, i) => {
    if (toPaise(item.runningBalanceAfter) === 0) lastZero = i;
    if (item.kind === 'settlement') lastSettlement = i;
  });
  const boundary = Math.max(lastZero, lastSettlement);
  return chrono.slice(boundary + 1);
}

export function buildWhatsAppSummaryNote(
  ledger: FriendLedger,
  currency: CurrencySymbol,
  opts?: { upiUri?: string | null; snapshotUrl?: string | null },
): string {
  const { friend, netBalance, simplification } = ledger;
  const absTotal = formatCurrency(Math.abs(netBalance), currency);

  if (toPaise(netBalance) === 0) {
    return `*expend · ${friend.name}*\nAll settled up (${formatCurrency(0, currency)} open balance).`;
  }

  const allCycleItems = getOpenCycleItems(ledger);
  const cycleItems = allCycleItems.slice(-10);
  const extraCount = Math.max(0, allCycleItems.length - cycleItems.length);
  const lines = cycleItems.map((item) => {
    const signed = item.delta >= 0;
    const prefix = signed ? '+' : '−';
    const amt = formatCurrency(Math.abs(item.delta), currency);
    const dateLabel = formatRelativeDateLabel(item.dateISO);
    return `${prefix} ${item.title} (${dateLabel}): ${prefix}${amt}`;
  });
  if (extraCount > 0) {
    lines.unshift(`(+${extraCount} earlier post-settlement ${extraCount === 1 ? 'entry' : 'entries'})`);
  }

  const carriedPaise = toPaise(simplification.carriedFromPrevSettlement ?? 0);
  const hasCarried = carriedPaise !== 0;
  const hasSettledLegacy = toPaise(simplification.netSettledInCycle) !== 0;
  const effectiveOwedPaise = toPaise(simplification.grossOwedToMe) + (carriedPaise > 0 ? carriedPaise : 0);
  const effectiveIOwePaise = toPaise(simplification.grossIOwe) + (carriedPaise < 0 ? -carriedPaise : 0);

  const subtotalLines: string[] = [];
  if (simplification.mutualOffset > 0 || hasCarried || hasSettledLegacy) {
    if (hasCarried) {
      const noteLower = (simplification.lastSettlementNote ?? '').toLowerCase();
      const isPartialNote = noteLower.includes('partial') || /\bpart\b/.test(noteLower);
      const isOffsetNote = noteLower.includes('offset') || noteLower.includes('simplified');
      const carriedLabel = isPartialNote
        ? 'After partial settlement'
        : isOffsetNote
          ? 'After group simplify'
          : 'Prior balance carried';
      const cPrefix = carriedPaise > 0 ? '+' : '−';
      subtotalLines.push(
        `${carriedLabel}: ${cPrefix}${formatCurrency(
          Math.abs(simplification.carriedFromPrevSettlement),
          currency,
        )}`,
      );
      if (!isPartialNote && !isOffsetNote && toPaise(simplification.lastSettlementDelta ?? 0) !== 0) {
        const pb = simplification.priorBeforeLastSettlement ?? 0;
        const ld = simplification.lastSettlementDelta ?? 0;
        subtotalLines.push(
          `(${pb >= 0 ? '+' : '−'}${formatCurrency(Math.abs(pb), currency)} before ${ld >= 0 ? '+' : '−'}${formatCurrency(Math.abs(ld), currency)} settled)`,
        );
      }
    }
    if (toPaise(simplification.grossOwedToMe) > 0) {
      subtotalLines.push(
        `${hasCarried ? 'New owed to you' : 'Owed to you'}: +${formatCurrency(simplification.grossOwedToMe, currency)}`,
      );
    }
    if (toPaise(simplification.grossIOwe) > 0) {
      subtotalLines.push(
        `${hasCarried ? 'New you owe' : 'You owe'}: −${formatCurrency(simplification.grossIOwe, currency)}`,
      );
    }
    if (hasCarried && effectiveOwedPaise > 0 && effectiveIOwePaise > 0) {
      subtotalLines.push(
        `Total: +${formatCurrency(fromPaise(effectiveOwedPaise), currency)} vs −${formatCurrency(fromPaise(effectiveIOwePaise), currency)}`,
      );
    }
    if (hasSettledLegacy) {
      const settledPrefix = simplification.netSettledInCycle > 0 ? '+' : '−';
      subtotalLines.push(
        `Settled in cycle: ${settledPrefix}${formatCurrency(
          Math.abs(simplification.netSettledInCycle),
          currency,
        )}`,
      );
    }
  }

  const netLine =
    netBalance < 0
      ? `*Net: You owe ${friend.name} ${absTotal}*`
      : `*Net: ${friend.name} owes you ${absTotal}*`;

  const bodyBlocks = [
    `*expend · Tab with ${friend.name}*`,
    ...(lines.length > 0 ? ['', ...lines] : []),
    '────────────────────',
    ...subtotalLines,
    netLine,
    ...(opts?.upiUri ? ['', `Pay via UPI: ${opts.upiUri}`] : []),
    ...(opts?.snapshotUrl ? [`View breakdown: ${opts.snapshotUrl}`] : []),
  ];
  return bodyBlocks.join('\n');
}

function makePairKey(a: string, b: string): string {
  return a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
}

function createSkewMatrix(validIds: Set<string>) {
  const balancesPaise = new Map<string, number>();

  const getPaise = (creditorId: string, debtorId: string): number => {
    if (creditorId === debtorId) return 0;
    const key = makePairKey(creditorId, debtorId);
    const val = balancesPaise.get(key) ?? 0;
    return creditorId < debtorId ? val : -val;
  };

  const addCredit = (creditorId: string, debtorId: string, amount: number) => {
    const safePaise = toPaise(amount);
    if (safePaise <= 0 || creditorId === debtorId) return;
    if (!validIds.has(creditorId) || !validIds.has(debtorId)) return;
    const key = makePairKey(creditorId, debtorId);
    const prev = balancesPaise.get(key) ?? 0;
    const delta = creditorId < debtorId ? safePaise : -safePaise;
    const next = prev + delta;
    balancesPaise.set(key, next);
  };

  return { getPaise, addCredit };
}

function describeSimplifiedTransfer(
  fromId: string,
  toId: string,
  amountPaise: number,
  rawPaiseByPair: Map<string, number>,
  componentEdges: DirectDebtEdge[],
  nameById: Map<string, string>,
): string {
  const directRawPaise = rawPaiseByPair.get(`${fromId}->${toId}`) ?? 0;
  if (directRawPaise === amountPaise) {
    return 'Direct balance';
  }

  const intermediaries = Array.from(
    new Set(
      componentEdges
        .filter((e) => e.fromId === fromId && e.toId !== toId)
        .map((e) => e.toId)
        .filter((mid) => componentEdges.some((e) => e.fromId === mid && e.toId === toId)),
    ),
  );

  const viaLabel =
    intermediaries.length === 1
      ? nameById.get(intermediaries[0]) ?? 'group'
      : intermediaries.includes('me')
        ? 'You'
        : 'group offset';

  if (directRawPaise > 0 && directRawPaise < amountPaise) {
    return intermediaries.length > 0 ? `Direct + via ${viaLabel}` : 'Combined with group offset';
  }
  if (directRawPaise > amountPaise) {
    return 'Reduced via group offset';
  }
  return intermediaries.length > 0 ? `Via ${viaLabel}` : 'Group net offset';
}

/**
 * Computes full multi-party pairwise balances (including Friend <-> Friend debts from
 * multi-party Friend-Paid splits) and solves Minimum-Cash-Flow simplification per
 * connected component using exact integer minor units (paise).
 */
export function computeCircleSimplification(state: TabAppState): CircleSimplificationPlan {
  const activeFriends = getActiveFriends(state);
  const activeExpenses = getActiveExpenses(state);
  const activeSettlements = getActiveSettlements(state);
  const validFriendIds = new Set(activeFriends.map((f) => f.id));
  const validIds = new Set<string>(['me', ...activeFriends.map((f) => f.id)]);
  const nameById = new Map<string, string>([
    ['me', 'You'],
    ...activeFriends.map((f) => [f.id, f.name] as const),
  ]);
  const friendById = new Map<string, Friend>(activeFriends.map((f) => [f.id, f]));
  const participants = ['me', ...activeFriends.map((f) => f.id)];
  const matrix = createSkewMatrix(validIds);

  const peerContextMap = new Map<string, { title: string; dateISO: string; createdEpoch: number }>();
  const recordPeerContext = (a: string, b: string, title: string, dateISO: string, createdAt: string) => {
    if (a === 'me' || b === 'me' || a === b) return;
    const key = makePairKey(a, b);
    const createdEpoch = parseCreatedAtEpoch(createdAt);
    const prev = peerContextMap.get(key);
    if (!prev || dateISO > prev.dateISO || (dateISO === prev.dateISO && createdEpoch >= prev.createdEpoch)) {
      peerContextMap.set(key, { title, dateISO, createdEpoch });
    }
  };

  for (const exp of activeExpenses) {
    const credits = expandExpenseToPairwiseCredits(exp, validFriendIds);
    for (const c of credits) {
      matrix.addCredit(c.creditorId, c.debtorId, fromPaise(c.amountPaise));
      recordPeerContext(c.creditorId, c.debtorId, exp.title, exp.dateISO, exp.createdAt);
    }
  }

  for (const stl of activeSettlements) {
    if (toPaise(stl.amount) <= 0) continue;
    if (stl.direction === 'i_paid_friend') {
      matrix.addCredit('me', stl.friendId, stl.amount);
    } else if (stl.direction === 'friend_paid_me') {
      matrix.addCredit(stl.friendId, 'me', stl.amount);
    } else if (stl.direction === 'peer_to_peer' && stl.toFriendId) {
      matrix.addCredit(stl.friendId, stl.toFriendId, stl.amount);
    }
  }

  const rawEdges: DirectDebtEdge[] = [];
  const rawPaiseByPair = new Map<string, number>();
  const peerBalancesByFriendId: Record<string, PeerFriendBalance[]> = {};
  for (const f of activeFriends) {
    peerBalancesByFriendId[f.id] = [];
  }

  for (let i = 0; i < participants.length; i += 1) {
    for (let j = i + 1; j < participants.length; j += 1) {
      const a = participants[i];
      const b = participants[j];
      const valPaise = matrix.getPaise(a, b);
      if (Math.abs(valPaise) < 1) continue;

      const fromId = valPaise > 0 ? b : a;
      const toId = valPaise > 0 ? a : b;
      const amountPaise = Math.abs(valPaise);
      const amount = fromPaise(amountPaise);
      rawEdges.push({
        fromId,
        toId,
        fromName: nameById.get(fromId) ?? 'Friend',
        toName: nameById.get(toId) ?? 'Friend',
        amount,
      });
      rawPaiseByPair.set(`${fromId}->${toId}`, amountPaise);

      if (a !== 'me' && b !== 'me') {
        const fA = friendById.get(a);
        const fB = friendById.get(b);
        const ctx = peerContextMap.get(makePairKey(a, b));
        if (fA && fB) {
          peerBalancesByFriendId[a].push({
            friendId: a,
            otherFriend: fB,
            netBalance: fromPaise(valPaise),
            latestTitle: ctx?.title ?? null,
            latestDateISO: ctx?.dateISO ?? null,
          });
          peerBalancesByFriendId[b].push({
            friendId: b,
            otherFriend: fA,
            netBalance: fromPaise(-valPaise),
            latestTitle: ctx?.title ?? null,
            latestDateISO: ctx?.dateISO ?? null,
          });
        }
      }
    }
  }

  for (const fId of Object.keys(peerBalancesByFriendId)) {
    peerBalancesByFriendId[fId].sort((x, y) => Math.abs(y.netBalance) - Math.abs(x.netBalance));
  }

  rawEdges.sort((a, b) => {
    const aMe = a.fromId === 'me' || a.toId === 'me' ? 1 : 0;
    const bMe = b.fromId === 'me' || b.toId === 'me' ? 1 : 0;
    if (aMe !== bMe) return bMe - aMe;
    return b.amount - a.amount;
  });

  const peerEdgeCount = rawEdges.filter((e) => e.fromId !== 'me' && e.toId !== 'me').length;

  // Derive net positions strictly from rawEdges so sum(netPositions) === 0 and zero orphan nodes exist
  const netPaiseMap = new Map<string, number>();
  const activeNodes = new Set<string>();
  for (const e of rawEdges) {
    const amtPaise = toPaise(e.amount);
    activeNodes.add(e.fromId);
    activeNodes.add(e.toId);
    netPaiseMap.set(e.toId, (netPaiseMap.get(e.toId) ?? 0) + amtPaise);
    netPaiseMap.set(e.fromId, (netPaiseMap.get(e.fromId) ?? 0) - amtPaise);
  }

  const netPositions: CircleNetPosition[] = Array.from(netPaiseMap.entries())
    .map(([id, netPaise]) => ({
      id,
      name: nameById.get(id) ?? 'Friend',
      netBalance: fromPaise(netPaise),
      colorToken: id === 'me' ? undefined : friendById.get(id)?.colorToken,
    }))
    .sort((a, b) => {
      if (a.id === 'me') return -1;
      if (b.id === 'me') return 1;
      return Math.abs(b.netBalance) - Math.abs(a.netBalance);
    });

  // Partition into connected components so unrelated clusters stay independent
  const adj = new Map<string, string[]>();
  for (const id of activeNodes) adj.set(id, []);
  for (const e of rawEdges) {
    adj.get(e.fromId)?.push(e.toId);
    adj.get(e.toId)?.push(e.fromId);
  }

  const visited = new Set<string>();
  const simplifiedTransfers: CircleTransfer[] = [];

  for (const seed of activeNodes) {
    if (visited.has(seed)) continue;
    const compNodes: string[] = [];
    const stack = [seed];
    visited.add(seed);
    while (stack.length > 0) {
      const cur = stack.pop()!;
      compNodes.push(cur);
      for (const nxt of adj.get(cur) ?? []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          stack.push(nxt);
        }
      }
    }

    const compSet = new Set(compNodes);
    const compEdges = rawEdges.filter((e) => compSet.has(e.fromId) && compSet.has(e.toId));

    const creditors = compNodes
      .map((id) => ({ id, remPaise: netPaiseMap.get(id) ?? 0 }))
      .filter((n) => n.remPaise > 0)
      .sort((a, b) => b.remPaise - a.remPaise);
    const debtors = compNodes
      .map((id) => ({ id, remPaise: -(netPaiseMap.get(id) ?? 0) }))
      .filter((n) => n.remPaise > 0)
      .sort((a, b) => b.remPaise - a.remPaise);

    const emitTransfer = (d: { id: string; remPaise: number }, c: { id: string; remPaise: number }) => {
      const amtPaise = Math.min(d.remPaise, c.remPaise);
      if (amtPaise < 1) return;
      d.remPaise -= amtPaise;
      c.remPaise -= amtPaise;

      simplifiedTransfers.push({
        id: `${d.id}->${c.id}`,
        fromId: d.id,
        toId: c.id,
        fromName: nameById.get(d.id) ?? 'Friend',
        toName: nameById.get(c.id) ?? 'Friend',
        amount: fromPaise(amtPaise),
        involvesMe: d.id === 'me' || c.id === 'me',
        explanation: describeSimplifiedTransfer(
          d.id,
          c.id,
          amtPaise,
          rawPaiseByPair,
          compEdges,
          nameById,
        ),
      });
    };

    // Pass 1: Exact equal matches where a direct edge already exists
    for (const d of debtors) {
      if (d.remPaise <= 0) continue;
      const directCreditor = creditors.find(
        (c) =>
          c.remPaise > 0 &&
          c.remPaise === d.remPaise &&
          (rawPaiseByPair.get(`${d.id}->${c.id}`) ?? 0) > 0,
      );
      if (directCreditor) emitTransfer(d, directCreditor);
    }

    // Pass 2: Remaining exact equal matches (1 transfer clears 2 participants)
    for (const d of debtors) {
      if (d.remPaise <= 0) continue;
      const exactCreditor = creditors.find(
        (c) => c.remPaise > 0 && c.remPaise === d.remPaise,
      );
      if (exactCreditor) emitTransfer(d, exactCreditor);
    }

    // Pass 2.5 (Exact Small-Component Partition Solver for 3 <= k <= 10 non-zero nodes):
    // Finds maximum number of disjoint zero-sum subsets so transfersAfter reaches true mathematical minimum.
    const remNodes = [
      ...creditors.filter((c) => c.remPaise > 0).map((c) => ({ ref: c, signed: c.remPaise, isCred: true })),
      ...debtors.filter((d) => d.remPaise > 0).map((d) => ({ ref: d, signed: -d.remPaise, isCred: false })),
    ];
    if (remNodes.length >= 3 && remNodes.length <= 10) {
      const k = remNodes.length;
      const fullMask = (1 << k) - 1;
      const subsetSum = new Int32Array(1 << k);
      let safe32 = true;
      for (const node of remNodes) {
        if (Math.abs(node.signed) > 2_000_000_000) safe32 = false;
      }
      if (safe32) {
        const dp = new Int8Array(1 << k);
        const choice = new Int32Array(1 << k);
        for (let mask = 1; mask <= fullMask; mask += 1) {
          const lsb = mask & -mask;
          const idx = Math.clz32(lsb) ^ 31;
          subsetSum[mask] = subsetSum[mask ^ lsb] + remNodes[idx].signed;
          if (subsetSum[mask] === 0) {
            dp[mask] = 1;
            choice[mask] = mask;
          }
          for (let sub = (mask - 1) & mask; sub > 0; sub = (sub - 1) & mask) {
            if (subsetSum[sub] === 0 && dp[mask ^ sub] > 0) {
              const cand = 1 + dp[mask ^ sub];
              if (cand > dp[mask]) {
                dp[mask] = cand;
                choice[mask] = sub;
              }
            }
          }
        }
        if (dp[fullMask] >= 2) {
          let curMask = fullMask;
          while (curMask > 0) {
            const sub = choice[curMask] || curMask;
            const subCreds: Array<{ id: string; remPaise: number }> = [];
            const subDebts: Array<{ id: string; remPaise: number }> = [];
            for (let i = 0; i < k; i += 1) {
              if ((sub & (1 << i)) === 0) continue;
              if (remNodes[i].isCred) subCreds.push(remNodes[i].ref);
              else subDebts.push(remNodes[i].ref);
            }
            for (const d of subDebts) {
              while (d.remPaise > 0) {
                const avail = subCreds.filter((c) => c.remPaise > 0);
                if (avail.length === 0) break;
                emitTransfer(d, avail[0]);
              }
            }
            curMask ^= sub;
          }
        }
      }
    }

    // Pass 3: Greedy Min-Cash-Flow across remaining nodes (preferring existing edges on ties)
    for (const d of debtors) {
      while (d.remPaise > 0) {
        const available = creditors.filter((c) => c.remPaise > 0);
        if (available.length === 0) break;
        available.sort((a, b) => {
          const aDirect = (rawPaiseByPair.get(`${d.id}->${a.id}`) ?? 0) > 0 ? 1 : 0;
          const bDirect = (rawPaiseByPair.get(`${d.id}->${b.id}`) ?? 0) > 0 ? 1 : 0;
          if (a.remPaise === b.remPaise && aDirect !== bDirect) return bDirect - aDirect;
          return b.remPaise - a.remPaise;
        });
        emitTransfer(d, available[0]);
      }
    }
  }

  simplifiedTransfers.sort((a, b) => {
    if (a.involvesMe !== b.involvesMe) return Number(b.involvesMe) - Number(a.involvesMe);
    return b.amount - a.amount;
  });

  const transfersBefore = rawEdges.length;
  const transfersAfter = simplifiedTransfers.length;

  return {
    rawEdges,
    simplifiedTransfers,
    netPositions,
    transfersBefore,
    transfersAfter,
    paymentsSaved: Math.max(0, transfersBefore - transfersAfter),
    hasPeerDebts: peerEdgeCount > 0,
    peerEdgeCount,
    peerBalancesByFriendId,
  };
}

/**
 * Creates a reversible peer-to-peer settlement (or user settlement) for any direct or simplified transfer.
 */
export function buildTransferSettlementRecord(
  fromId: string,
  toId: string,
  amount: number,
  dateISO = getTodayISO(),
  note?: string,
  groupId?: string | null,
): Settlement | null {
  const safePaise = toPaise(amount);
  if (safePaise <= 0 || !fromId || !toId || fromId === toId) return null;
  const safeAmt = fromPaise(safePaise);
  const stamp = nextMonotonicStamp('stl');
  const groupProp = groupId !== undefined ? { groupId } : {};

  if (fromId === 'me') {
    return {
      id: stamp.id,
      friendId: toId,
      direction: 'i_paid_friend',
      amount: safeAmt,
      dateISO,
      note: note?.trim() || undefined,
      createdAt: stamp.createdAt,
      ...groupProp,
    };
  }
  if (toId === 'me') {
    return {
      id: stamp.id,
      friendId: fromId,
      direction: 'friend_paid_me',
      amount: safeAmt,
      dateISO,
      note: note?.trim() || undefined,
      createdAt: stamp.createdAt,
      ...groupProp,
    };
  }
  return {
    id: stamp.id,
    friendId: fromId,
    toFriendId: toId,
    direction: 'peer_to_peer',
    amount: safeAmt,
    dateISO,
    note: note?.trim() || 'Peer settlement',
    createdAt: stamp.createdAt,
    ...groupProp,
  };
}

/**
 * Rewires redundant multi-party chains in-app into the minimal transfer graph
 * WITHOUT altering anyone's net standing or double-counting monthly spend.
 * Emits linked settlement adjustments sharing one offsetGroupId for 1-tap Undo.
 */
export function buildCircleRewriteSettlements(
  rawEdges: DirectDebtEdge[],
  simplifiedTransfers: CircleTransfer[],
  dateISO = getTodayISO(),
  groupId?: string | null,
): Settlement[] {
  const groupProp = groupId !== undefined ? { groupId } : {};
  const validIds = new Set<string>();
  for (const e of rawEdges) {
    validIds.add(e.fromId);
    validIds.add(e.toId);
  }
  for (const t of simplifiedTransfers) {
    validIds.add(t.fromId);
    validIds.add(t.toId);
  }
  if (validIds.size === 0) return [];

  const currentMatrix = createSkewMatrix(validIds);
  for (const e of rawEdges) {
    currentMatrix.addCredit(e.toId, e.fromId, e.amount);
  }

  const targetMatrix = createSkewMatrix(validIds);
  for (const t of simplifiedTransfers) {
    targetMatrix.addCredit(t.toId, t.fromId, t.amount);
  }

  const participants = Array.from(validIds);
  const groupStamp = nextMonotonicStamp('grp');
  const records: Settlement[] = [];

  for (let i = 0; i < participants.length; i += 1) {
    for (let j = i + 1; j < participants.length; j += 1) {
      const u = participants[i];
      const v = participants[j];
      const deltaPaise = targetMatrix.getPaise(u, v) - currentMatrix.getPaise(u, v);
      if (Math.abs(deltaPaise) < 1) continue;

      const payerId = deltaPaise > 0 ? u : v;
      const payeeId = deltaPaise > 0 ? v : u;
      const amt = fromPaise(Math.abs(deltaPaise));
      const recStamp = nextMonotonicStamp('stl');

      if (payerId === 'me') {
        records.push({
          id: `${recStamp.id}_m`,
          friendId: payeeId,
          direction: 'i_paid_friend',
          amount: amt,
          dateISO,
          note: 'Simplified group tab',
          offsetGroupId: groupStamp.id,
          createdAt: recStamp.createdAt,
          ...groupProp,
        });
      } else if (payeeId === 'me') {
        records.push({
          id: `${recStamp.id}_f`,
          friendId: payerId,
          direction: 'friend_paid_me',
          amount: amt,
          dateISO,
          note: 'Simplified group tab',
          offsetGroupId: groupStamp.id,
          createdAt: recStamp.createdAt,
          ...groupProp,
        });
      } else {
        records.push({
          id: `${recStamp.id}_p`,
          friendId: payerId,
          toFriendId: payeeId,
          direction: 'peer_to_peer',
          amount: amt,
          dateISO,
          note: 'Simplified group tab',
          offsetGroupId: groupStamp.id,
          createdAt: recStamp.createdAt,
          ...groupProp,
        });
      }
    }
  }

  return records;
}

/**
 * Atomically settles a simplified (possibly relayed) transfer from CircleSimplificationPlan.
 * If the transfer exceeds or differs from the direct raw edge between (fromId, toId),
 * rewrites the transfer's connected component FIRST and links all adjustment records + the
 * settlement itself under ONE shared offsetGroupId so 1-on-1 FriendLedgers never overshoot.
 */
export function buildSimplifiedTransferSettlements(
  state: TabAppState,
  fromId: string,
  toId: string,
  requestedAmount: number,
  dateISO = getTodayISO(),
  groupId?: string | null,
): Settlement[] {
  const scopedState =
    groupId !== undefined
      ? {
          ...state,
          expenses: getActiveExpenses(state).filter((e) => (e.groupId ?? null) === groupId),
          settlements: getActiveSettlements(state).filter((s) => (s.groupId ?? null) === groupId),
        }
      : state;
  const plan = computeCircleSimplification(scopedState);
  const transfer = plan.simplifiedTransfers.find((t) => t.fromId === fromId && t.toId === toId);
  if (!transfer) return [];

  const safePaise = Math.min(toPaise(requestedAmount), toPaise(transfer.amount));
  if (safePaise <= 0) return [];
  const safeAmt = fromPaise(safePaise);

  const directRaw = plan.rawEdges.find((e) => e.fromId === fromId && e.toId === toId);
  const directRawPaise = directRaw ? toPaise(directRaw.amount) : 0;

  // Simple direct edge matching the transfer amount -> no rewrite needed
  if (directRawPaise >= safePaise) {
    const rec = buildTransferSettlementRecord(fromId, toId, safeAmt, dateISO, undefined, groupId);
    return rec ? [rec] : [];
  }

  // Relay / simplified transfer -> isolate connected component, rewrite atomically, then settle
  const adj = new Map<string, string[]>();
  for (const e of plan.rawEdges) {
    if (!adj.has(e.fromId)) adj.set(e.fromId, []);
    if (!adj.has(e.toId)) adj.set(e.toId, []);
    adj.get(e.fromId)!.push(e.toId);
    adj.get(e.toId)!.push(e.fromId);
  }
  const compSet = new Set<string>([fromId]);
  const stack = [fromId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    for (const nxt of adj.get(cur) ?? []) {
      if (!compSet.has(nxt)) {
        compSet.add(nxt);
        stack.push(nxt);
      }
    }
  }
  const compRawEdges = plan.rawEdges.filter((e) => compSet.has(e.fromId) && compSet.has(e.toId));
  const compSimplified = plan.simplifiedTransfers.filter(
    (t) => compSet.has(t.fromId) && compSet.has(t.toId),
  );
  const rewrites = buildCircleRewriteSettlements(compRawEdges, compSimplified, dateISO, groupId);
  const payRec = buildTransferSettlementRecord(
    fromId,
    toId,
    safeAmt,
    dateISO,
    'Settled simplified tab',
    groupId,
  );
  if (!payRec) return [];

  const sharedGroupId =
    rewrites[0]?.offsetGroupId ?? nextMonotonicStamp('grp').id;
  return [
    ...rewrites.map((r) => ({ ...r, offsetGroupId: sharedGroupId })),
    { ...payRec, offsetGroupId: sharedGroupId },
  ];
}

export function buildCirclePlanShareText(
  plan: CircleSimplificationPlan,
  currency: CurrencySymbol,
): string {
  if (plan.simplifiedTransfers.length === 0) {
    return '*expend · Group Settle-Up*\nZero open balances across the group right now.';
  }
  const subtitle =
    plan.paymentsSaved > 0
      ? `Simplified ${plan.transfersBefore} tabs → ${plan.transfersAfter} payments`
      : `${plan.transfersAfter} direct payments`;
  const lines = plan.simplifiedTransfers.map(
    (t, idx) => `${idx + 1}. ${t.fromName} → ${t.toName}: ${formatCurrency(t.amount, currency)}`,
  );
  return `*expend · Group Settle-Up*\n${subtitle}\n\n${lines.join('\n')}`;
}
