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
import { formatCurrency, roundCurrency } from './currency';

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

function sortNewestFirst<T extends { dateISO: string; createdAt: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    if (a.dateISO !== b.dateISO) return b.dateISO.localeCompare(a.dateISO);
    return b.createdAt.localeCompare(a.createdAt);
  });
}

function sortChronological<T extends { dateISO: string; createdAt: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    if (a.dateISO !== b.dateISO) return a.dateISO.localeCompare(b.dateISO);
    return a.createdAt.localeCompare(b.createdAt);
  });
}

export function getMonthlySummary(state: TabAppState, monthKey: string): MonthlySummary {
  const monthExpenses = sortNewestFirst(
    state.expenses.filter((e) => getMonthKey(e.dateISO) === monthKey),
  );
  const monthSettlements = sortNewestFirst(
    state.settlements.filter((s) => getMonthKey(s.dateISO) === monthKey),
  );

  let myMonthlySpend = 0;
  let outOfPocketCash = 0;
  let soloSpend = 0;
  let iPaidMyShare = 0;
  let friendPaidMyShare = 0;
  let totalLentToFriends = 0;
  let totalOwedFromHangouts = 0;

  const categoryTotals = new Map<ExpenseCategory, { amount: number; count: number }>();
  const dayTotals = new Map<string, { amount: number; count: number }>();

  for (const exp of monthExpenses) {
    const share = roundCurrency(exp.myShare);
    myMonthlySpend = roundCurrency(myMonthlySpend + share);

    if (exp.type === 'solo') {
      outOfPocketCash = roundCurrency(outOfPocketCash + exp.totalAmount);
      soloSpend = roundCurrency(soloSpend + share);
    } else if (exp.type === 'i_paid') {
      outOfPocketCash = roundCurrency(outOfPocketCash + exp.totalAmount);
      iPaidMyShare = roundCurrency(iPaidMyShare + share);
      const lent = exp.splits.reduce((acc, s) => roundCurrency(acc + s.amount), 0);
      totalLentToFriends = roundCurrency(totalLentToFriends + lent);
    } else if (exp.type === 'friend_paid') {
      // Friend paid out-of-pocket today; my cash out today is 0, my consumption is myShare.
      friendPaidMyShare = roundCurrency(friendPaidMyShare + share);
      totalOwedFromHangouts = roundCurrency(totalOwedFromHangouts + share);
    }

    if (share > 0) {
      const prevCat = categoryTotals.get(exp.category) ?? { amount: 0, count: 0 };
      categoryTotals.set(exp.category, {
        amount: roundCurrency(prevCat.amount + share),
        count: prevCat.count + 1,
      });

      const prevDay = dayTotals.get(exp.dateISO) ?? { amount: 0, count: 0 };
      dayTotals.set(exp.dateISO, {
        amount: roundCurrency(prevDay.amount + share),
        count: prevDay.count + 1,
      });
    }
  }

  const categoryBreakdown: CategoryBreakdownItem[] = Array.from(categoryTotals.entries())
    .map(([category, data]) => ({
      category,
      amount: data.amount,
      percent: myMonthlySpend > 0 ? Math.round((data.amount / myMonthlySpend) * 100) : 0,
      count: data.count,
    }))
    .sort((a, b) => b.amount - a.amount);

  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();

  const dailySeries: DailySpendPoint[] = Array.from({ length: daysInMonth }, (_, idx) => {
    const day = idx + 1;
    const dateISO = `${monthKey}-${String(day).padStart(2, '0')}`;
    const entry = dayTotals.get(dateISO);
    return {
      day,
      dateISO,
      amount: entry?.amount ?? 0,
      count: entry?.count ?? 0,
    };
  });

  return {
    monthKey,
    myMonthlySpend,
    outOfPocketCash,
    soloSpend,
    iPaidMyShare,
    friendPaidMyShare,
    totalLentToFriends,
    totalOwedFromHangouts,
    expenses: monthExpenses,
    settlements: monthSettlements,
    categoryBreakdown,
    dailySeries,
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
  const eventsByFriend = new Map<string, RawFriendEvent[]>();
  for (const f of state.friends) {
    eventsByFriend.set(f.id, []);
  }

  for (const exp of state.expenses) {
    if (exp.type === 'i_paid') {
      const splitCount = exp.splits.length + (exp.myShare > 0 ? 1 : 0);
      for (const sp of exp.splits) {
        if (sp.amount <= 0) continue;
        const list = eventsByFriend.get(sp.friendId);
        if (!list) continue;
        list.push({
          id: `${exp.id}:${sp.friendId}`,
          kind: 'expense',
          dateISO: exp.dateISO,
          createdAt: exp.createdAt,
          title: exp.title,
          category: exp.category,
          delta: roundCurrency(sp.amount),
          totalBill: exp.totalAmount,
          myShare: exp.myShare,
          splitCount,
          expenseType: exp.type,
          sourceExpenseId: exp.id,
        });
      }
    } else if (exp.type === 'friend_paid' && exp.paidByFriendId && exp.myShare > 0) {
      const list = eventsByFriend.get(exp.paidByFriendId);
      if (list) {
        list.push({
          id: `${exp.id}:paidby`,
          kind: 'expense',
          dateISO: exp.dateISO,
          createdAt: exp.createdAt,
          title: exp.title,
          category: exp.category,
          delta: roundCurrency(-exp.myShare),
          totalBill: exp.totalAmount,
          myShare: exp.myShare,
          expenseType: exp.type,
          sourceExpenseId: exp.id,
        });
      }
    }
  }

  for (const stl of state.settlements) {
    if (stl.direction === 'peer_to_peer') continue;
    const list = eventsByFriend.get(stl.friendId);
    if (!list || stl.amount <= 0) continue;
    const delta = stl.direction === 'i_paid_friend' ? roundCurrency(stl.amount) : roundCurrency(-stl.amount);
    list.push({
      id: stl.id,
      kind: 'settlement',
      dateISO: stl.dateISO,
      createdAt: stl.createdAt,
      title: stl.note?.trim() || (stl.direction === 'i_paid_friend' ? 'Settled up (You paid)' : 'Settled up (Paid you)'),
      delta,
      settlementDirection: stl.direction,
      sourceSettlementId: stl.id,
    });
  }

  const ledgers: FriendLedger[] = state.friends.map((friend: Friend) => {
    const chrono = sortChronological(eventsByFriend.get(friend.id) ?? []);
    let running = 0;
    let lastZeroIndex = -1;

    const timelineChrono: FriendTimelineItem[] = chrono.map((ev, idx) => {
      running = roundCurrency(running + ev.delta);
      if (Math.abs(running) < 0.005) {
        running = 0;
        lastZeroIndex = idx;
      }
      return {
        ...ev,
        runningBalanceAfter: running,
      };
    });

    const netBalance = running;
    const status: FriendLedger['status'] =
      netBalance < -0.005 ? 'to_pay' : netBalance > 0.005 ? 'to_collect' : 'settled';

    const activeCycle = timelineChrono.slice(lastZeroIndex + 1);
    const activeExpenseSlice = activeCycle.filter((item) => item.kind === 'expense');

    const owedToMeItems: SimplificationLineItem[] = [];
    const iOweItems: SimplificationLineItem[] = [];
    let grossOwedToMe = 0;
    let grossIOwe = 0;
    let netSettledInCycle = 0;

    for (const item of activeCycle) {
      if (item.kind === 'settlement') {
        netSettledInCycle = roundCurrency(netSettledInCycle + item.delta);
        continue;
      }
      if (item.delta > 0) {
        const amt = roundCurrency(item.delta);
        grossOwedToMe = roundCurrency(grossOwedToMe + amt);
        owedToMeItems.push({
          id: item.id,
          title: item.title,
          amount: amt,
          dateISO: item.dateISO,
          category: item.category,
        });
      } else if (item.delta < 0) {
        const amt = roundCurrency(Math.abs(item.delta));
        grossIOwe = roundCurrency(grossIOwe + amt);
        iOweItems.push({
          id: item.id,
          title: item.title,
          amount: amt,
          dateISO: item.dateISO,
          category: item.category,
        });
      }
    }

    const simplification: FriendSimplification = {
      grossOwedToMe,
      grossIOwe,
      mutualOffset: roundCurrency(Math.min(grossOwedToMe, grossIOwe)),
      netSettledInCycle,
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
      return Math.abs(b.netBalance) - Math.abs(a.netBalance);
    }
    const aDate = a.lastActivityDateISO ?? '';
    const bDate = b.lastActivityDateISO ?? '';
    if (aDate !== bDate) return bDate.localeCompare(aDate);
    return a.friend.name.localeCompare(b.friend.name);
  });

  const toPayList = ledgers.filter((l) => l.status === 'to_pay');
  const toCollectList = ledgers.filter((l) => l.status === 'to_collect');
  const pendingList = ledgers.filter((l) => l.status !== 'settled');

  const totalToPay = roundCurrency(
    toPayList.reduce((acc, item) => acc + Math.abs(item.netBalance), 0),
  );
  const totalToCollect = roundCurrency(
    toCollectList.reduce((acc, item) => acc + item.netBalance, 0),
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
): Settlement | null {
  if (Math.abs(currentNetBalance) < 0.005) return null;
  const absBalance = roundCurrency(Math.abs(currentNetBalance));
  const settleAmt = amount !== undefined ? roundCurrency(Math.min(amount, absBalance)) : absBalance;
  if (settleAmt <= 0) return null;

  const direction: Settlement['direction'] =
    currentNetBalance < 0 ? 'i_paid_friend' : 'friend_paid_me';

  return {
    id: `stl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    friendId,
    direction,
    amount: settleAmt,
    dateISO,
    note: note?.trim() || undefined,
    createdAt: new Date().toISOString(),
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
  const safeAmt = roundCurrency(amount);
  if (safeAmt <= 0 || !collectFriendId || !payFriendId || collectFriendId === payFriendId) {
    return null;
  }
  const offsetGroupId = `off_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const timestamp = new Date().toISOString();

  return [
    {
      id: `stl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_c`,
      friendId: collectFriendId,
      direction: 'friend_paid_me',
      amount: safeAmt,
      dateISO,
      note: `Offset → Paid ${payFriendName}`,
      offsetGroupId,
      createdAt: timestamp,
    },
    {
      id: `stl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_p`,
      friendId: payFriendId,
      direction: 'i_paid_friend',
      amount: safeAmt,
      dateISO,
      note: `Offset ← Covered by ${collectFriendName}`,
      offsetGroupId,
      createdAt: timestamp,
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
  const totalToPay = roundCurrency(
    toPayList.reduce((sum, item) => sum + Math.abs(item.netBalance), 0),
  );
  const totalToCollect = roundCurrency(
    toCollectList.reduce((sum, item) => sum + item.netBalance, 0),
  );
  const netStanding = roundCurrency(totalToCollect - totalToPay);
  const maxOffsettable = roundCurrency(Math.min(totalToPay, totalToCollect));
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
    .map((ledger) => ({ ledger, remaining: roundCurrency(ledger.netBalance) }))
    .sort((a, b) => b.remaining - a.remaining);
  const payers = toPayList
    .map((ledger) => ({ ledger, remaining: roundCurrency(Math.abs(ledger.netBalance)) }))
    .sort((a, b) => b.remaining - a.remaining);

  const suggestions: SmartOffsetSuggestion[] = [];
  const pushMatch = (
    cEntry: { ledger: FriendLedger; remaining: number },
    pEntry: { ledger: FriendLedger; remaining: number },
  ) => {
    const transfer = roundCurrency(Math.min(cEntry.remaining, pEntry.remaining));
    if (transfer <= 0.005) return;
    const collectBefore = cEntry.remaining;
    const payBefore = roundCurrency(-pEntry.remaining);
    cEntry.remaining = roundCurrency(cEntry.remaining - transfer);
    pEntry.remaining = roundCurrency(pEntry.remaining - transfer);
    if (cEntry.remaining < 0.005) cEntry.remaining = 0;
    if (pEntry.remaining < 0.005) pEntry.remaining = 0;

    const clearsCount = (cEntry.remaining === 0 ? 1 : 0) + (pEntry.remaining === 0 ? 1 : 0);
    suggestions.push({
      id: `${cEntry.ledger.friend.id}->${pEntry.ledger.friend.id}`,
      collectFrom: cEntry.ledger,
      payTo: pEntry.ledger,
      amount: transfer,
      collectBefore,
      collectAfter: cEntry.remaining,
      payBefore,
      payAfter: pEntry.remaining === 0 ? 0 : roundCurrency(-pEntry.remaining),
      clearsCount,
    });
  };

  // Pass 1: Exact equal-amount cancellations clear 2 tabs in 1 transfer
  for (const cEntry of collectors) {
    if (cEntry.remaining <= 0) continue;
    const exactPayer = payers.find(
      (pEntry) => pEntry.remaining > 0 && Math.abs(pEntry.remaining - cEntry.remaining) < 0.01,
    );
    if (exactPayer) {
      pushMatch(cEntry, exactPayer);
    }
  }

  // Pass 2: Greedy pairing from largest remaining balances
  for (const cEntry of collectors) {
    if (cEntry.remaining <= 0) continue;
    for (const pEntry of payers) {
      if (pEntry.remaining <= 0) continue;
      if (cEntry.remaining <= 0) break;
      pushMatch(cEntry, pEntry);
    }
  }

  const remainingCollectors = collectors.filter((c) => c.remaining > 0.005).length;
  const remainingPayers = payers.filter((p) => p.remaining > 0.005).length;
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
  chrono.forEach((item, i) => {
    if (Math.abs(item.runningBalanceAfter) < 0.005) lastZero = i;
  });
  return chrono.slice(lastZero + 1);
}

export function buildWhatsAppSummaryNote(
  ledger: FriendLedger,
  currency: CurrencySymbol,
): string {
  const { friend, netBalance, simplification } = ledger;
  const absTotal = formatCurrency(Math.abs(netBalance), currency);

  if (Math.abs(netBalance) < 0.005) {
    return `*expend · ${friend.name}*\nAll settled up (${formatCurrency(0, currency)} open balance).`;
  }

  const cycleItems = getOpenCycleItems(ledger).slice(-10);
  const lines = cycleItems.map((item) => {
    const signed = item.delta >= 0;
    const prefix = signed ? '+' : '−';
    const amt = formatCurrency(Math.abs(item.delta), currency);
    const dateLabel = formatRelativeDateLabel(item.dateISO);
    return `${prefix} ${item.title} (${dateLabel}): ${prefix}${amt}`;
  });

  const subtotalLines: string[] = [];
  if (simplification.mutualOffset > 0 || simplification.netSettledInCycle !== 0) {
    subtotalLines.push(
      `Owed to you: +${formatCurrency(simplification.grossOwedToMe, currency)}`,
    );
    subtotalLines.push(
      `You owe: −${formatCurrency(simplification.grossIOwe, currency)}`,
    );
    if (simplification.netSettledInCycle !== 0) {
      const settledPrefix = simplification.netSettledInCycle > 0 ? '−' : '+';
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
  ];
  return bodyBlocks.join('\n');
}

function makePairKey(a: string, b: string): string {
  return a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
}

function createSkewMatrix(validIds: Set<string>) {
  const balances = new Map<string, number>();

  const get = (creditorId: string, debtorId: string): number => {
    if (creditorId === debtorId) return 0;
    const key = makePairKey(creditorId, debtorId);
    const val = balances.get(key) ?? 0;
    return creditorId < debtorId ? val : -val;
  };

  const addCredit = (creditorId: string, debtorId: string, amount: number) => {
    const safeAmt = roundCurrency(amount);
    if (safeAmt <= 0 || creditorId === debtorId) return;
    if (!validIds.has(creditorId) || !validIds.has(debtorId)) return;
    const key = makePairKey(creditorId, debtorId);
    const prev = balances.get(key) ?? 0;
    const delta = creditorId < debtorId ? safeAmt : -safeAmt;
    const next = roundCurrency(prev + delta);
    balances.set(key, Math.abs(next) < 0.005 ? 0 : next);
  };

  return { get, addCredit };
}

function describeSimplifiedTransfer(
  fromId: string,
  toId: string,
  amount: number,
  rawByPair: Map<string, number>,
  componentEdges: DirectDebtEdge[],
  nameById: Map<string, string>,
): string {
  const directRaw = rawByPair.get(`${fromId}->${toId}`) ?? 0;
  if (Math.abs(directRaw - amount) < 0.01) {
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

  if (directRaw > 0.01 && directRaw < amount) {
    return intermediaries.length > 0 ? `Direct + via ${viaLabel}` : 'Combined with group offset';
  }
  if (directRaw > amount) {
    return 'Reduced via group offset';
  }
  return intermediaries.length > 0 ? `Via ${viaLabel}` : 'Group net offset';
}

/**
 * Computes full multi-party pairwise balances (including Friend <-> Friend debts from
 * multi-party Friend-Paid splits) and solves Minimum-Cash-Flow simplification per
 * connected component while leaving isolated subgraphs untouched.
 */
export function computeCircleSimplification(state: TabAppState): CircleSimplificationPlan {
  const validIds = new Set<string>(['me', ...state.friends.map((f) => f.id)]);
  const nameById = new Map<string, string>([
    ['me', 'You'],
    ...state.friends.map((f) => [f.id, f.name] as const),
  ]);
  const friendById = new Map<string, Friend>(state.friends.map((f) => [f.id, f]));
  const participants = ['me', ...state.friends.map((f) => f.id)];
  const matrix = createSkewMatrix(validIds);

  const peerContextMap = new Map<string, { title: string; dateISO: string; createdAt: string }>();
  const recordPeerContext = (a: string, b: string, title: string, dateISO: string, createdAt: string) => {
    if (a === 'me' || b === 'me' || a === b) return;
    const key = makePairKey(a, b);
    const prev = peerContextMap.get(key);
    if (!prev || dateISO > prev.dateISO || (dateISO === prev.dateISO && createdAt > prev.createdAt)) {
      peerContextMap.set(key, { title, dateISO, createdAt });
    }
  };

  for (const exp of state.expenses) {
    if (exp.type === 'i_paid') {
      for (const sp of exp.splits) {
        if (sp.amount > 0) matrix.addCredit('me', sp.friendId, sp.amount);
      }
    } else if (exp.type === 'friend_paid' && exp.paidByFriendId) {
      if (exp.myShare > 0) {
        matrix.addCredit(exp.paidByFriendId, 'me', exp.myShare);
      }
      for (const sp of exp.splits) {
        if (sp.amount > 0 && sp.friendId !== exp.paidByFriendId) {
          matrix.addCredit(exp.paidByFriendId, sp.friendId, sp.amount);
          recordPeerContext(exp.paidByFriendId, sp.friendId, exp.title, exp.dateISO, exp.createdAt);
        }
      }
    }
  }

  for (const stl of state.settlements) {
    if (stl.amount <= 0) continue;
    if (stl.direction === 'i_paid_friend') {
      matrix.addCredit('me', stl.friendId, stl.amount);
    } else if (stl.direction === 'friend_paid_me') {
      matrix.addCredit(stl.friendId, 'me', stl.amount);
    } else if (stl.direction === 'peer_to_peer' && stl.toFriendId) {
      matrix.addCredit(stl.friendId, stl.toFriendId, stl.amount);
    }
  }

  const rawEdges: DirectDebtEdge[] = [];
  const rawByPair = new Map<string, number>();
  const peerBalancesByFriendId: Record<string, PeerFriendBalance[]> = {};
  for (const f of state.friends) {
    peerBalancesByFriendId[f.id] = [];
  }

  for (let i = 0; i < participants.length; i += 1) {
    for (let j = i + 1; j < participants.length; j += 1) {
      const a = participants[i];
      const b = participants[j];
      const val = roundCurrency(matrix.get(a, b));
      if (Math.abs(val) < 0.01) continue;

      const fromId = val > 0 ? b : a;
      const toId = val > 0 ? a : b;
      const amount = roundCurrency(Math.abs(val));
      rawEdges.push({
        fromId,
        toId,
        fromName: nameById.get(fromId) ?? 'Friend',
        toName: nameById.get(toId) ?? 'Friend',
        amount,
      });
      rawByPair.set(`${fromId}->${toId}`, amount);

      if (a !== 'me' && b !== 'me') {
        const fA = friendById.get(a);
        const fB = friendById.get(b);
        const ctx = peerContextMap.get(makePairKey(a, b));
        if (fA && fB) {
          peerBalancesByFriendId[a].push({
            friendId: a,
            otherFriend: fB,
            netBalance: val,
            latestTitle: ctx?.title ?? null,
            latestDateISO: ctx?.dateISO ?? null,
          });
          peerBalancesByFriendId[b].push({
            friendId: b,
            otherFriend: fA,
            netBalance: roundCurrency(-val),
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

  // Build node net positions
  const netMap = new Map<string, number>();
  const activeNodes = new Set<string>();
  for (const e of rawEdges) {
    activeNodes.add(e.fromId);
    activeNodes.add(e.toId);
  }
  for (const id of participants) {
    const sum = participants.reduce((acc, other) => roundCurrency(acc + matrix.get(id, other)), 0);
    const cleaned = Math.abs(sum) < 0.01 ? 0 : sum;
    if (cleaned !== 0 || activeNodes.has(id)) {
      netMap.set(id, cleaned);
    }
  }

  const netPositions: CircleNetPosition[] = Array.from(netMap.entries())
    .map(([id, netBalance]) => ({
      id,
      name: nameById.get(id) ?? 'Friend',
      netBalance,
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
      .map((id) => ({ id, rem: roundCurrency(netMap.get(id) ?? 0) }))
      .filter((n) => n.rem > 0.005)
      .sort((a, b) => b.rem - a.rem);
    const debtors = compNodes
      .map((id) => ({ id, rem: roundCurrency(-(netMap.get(id) ?? 0)) }))
      .filter((n) => n.rem > 0.005)
      .sort((a, b) => b.rem - a.rem);

    const emitTransfer = (d: { id: string; rem: number }, c: { id: string; rem: number }) => {
      const amt = roundCurrency(Math.min(d.rem, c.rem));
      if (amt < 0.01) return;
      d.rem = roundCurrency(d.rem - amt);
      c.rem = roundCurrency(c.rem - amt);
      if (d.rem < 0.01) d.rem = 0;
      if (c.rem < 0.01) c.rem = 0;

      simplifiedTransfers.push({
        id: `${d.id}->${c.id}`,
        fromId: d.id,
        toId: c.id,
        fromName: nameById.get(d.id) ?? 'Friend',
        toName: nameById.get(c.id) ?? 'Friend',
        amount: amt,
        involvesMe: d.id === 'me' || c.id === 'me',
        explanation: describeSimplifiedTransfer(
          d.id,
          c.id,
          amt,
          rawByPair,
          compEdges,
          nameById,
        ),
      });
    };

    // Pass 1: Exact equal matches where a direct edge already exists
    for (const d of debtors) {
      if (d.rem <= 0) continue;
      const directCreditor = creditors.find(
        (c) =>
          c.rem > 0 &&
          Math.abs(c.rem - d.rem) < 0.01 &&
          (rawByPair.get(`${d.id}->${c.id}`) ?? 0) > 0,
      );
      if (directCreditor) emitTransfer(d, directCreditor);
    }

    // Pass 2: Remaining exact equal matches (1 transfer clears 2 participants)
    for (const d of debtors) {
      if (d.rem <= 0) continue;
      const exactCreditor = creditors.find(
        (c) => c.rem > 0 && Math.abs(c.rem - d.rem) < 0.01,
      );
      if (exactCreditor) emitTransfer(d, exactCreditor);
    }

    // Pass 3: Greedy Min-Cash-Flow across remaining nodes (preferring existing edges on ties)
    for (const d of debtors) {
      while (d.rem > 0.005) {
        const available = creditors.filter((c) => c.rem > 0.005);
        if (available.length === 0) break;
        available.sort((a, b) => {
          const aDirect = (rawByPair.get(`${d.id}->${a.id}`) ?? 0) > 0 ? 1 : 0;
          const bDirect = (rawByPair.get(`${d.id}->${b.id}`) ?? 0) > 0 ? 1 : 0;
          if (Math.abs(a.rem - b.rem) < 0.01 && aDirect !== bDirect) return bDirect - aDirect;
          return b.rem - a.rem;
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
): Settlement | null {
  const safeAmt = roundCurrency(amount);
  if (safeAmt <= 0 || !fromId || !toId || fromId === toId) return null;

  const baseId = `stl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const createdAt = new Date().toISOString();

  if (fromId === 'me') {
    return {
      id: baseId,
      friendId: toId,
      direction: 'i_paid_friend',
      amount: safeAmt,
      dateISO,
      note: note?.trim() || undefined,
      createdAt,
    };
  }
  if (toId === 'me') {
    return {
      id: baseId,
      friendId: fromId,
      direction: 'friend_paid_me',
      amount: safeAmt,
      dateISO,
      note: note?.trim() || undefined,
      createdAt,
    };
  }
  return {
    id: baseId,
    friendId: fromId,
    toFriendId: toId,
    direction: 'peer_to_peer',
    amount: safeAmt,
    dateISO,
    note: note?.trim() || 'Peer settlement',
    createdAt,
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
): Settlement[] {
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
  const offsetGroupId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const timestamp = new Date().toISOString();
  const records: Settlement[] = [];

  for (let i = 0; i < participants.length; i += 1) {
    for (let j = i + 1; j < participants.length; j += 1) {
      const u = participants[i];
      const v = participants[j];
      const delta = roundCurrency(targetMatrix.get(u, v) - currentMatrix.get(u, v));
      if (Math.abs(delta) < 0.01) continue;

      const payerId = delta > 0 ? u : v;
      const payeeId = delta > 0 ? v : u;
      const amt = roundCurrency(Math.abs(delta));
      const suffix = `${records.length}`;

      if (payerId === 'me') {
        records.push({
          id: `stl_${Date.now()}_${suffix}_m`,
          friendId: payeeId,
          direction: 'i_paid_friend',
          amount: amt,
          dateISO,
          note: 'Simplified group tab',
          offsetGroupId,
          createdAt: timestamp,
        });
      } else if (payeeId === 'me') {
        records.push({
          id: `stl_${Date.now()}_${suffix}_f`,
          friendId: payerId,
          direction: 'friend_paid_me',
          amount: amt,
          dateISO,
          note: 'Simplified group tab',
          offsetGroupId,
          createdAt: timestamp,
        });
      } else {
        records.push({
          id: `stl_${Date.now()}_${suffix}_p`,
          friendId: payerId,
          toFriendId: payeeId,
          direction: 'peer_to_peer',
          amount: amt,
          dateISO,
          note: 'Simplified group tab',
          offsetGroupId,
          createdAt: timestamp,
        });
      }
    }
  }

  return records;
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
