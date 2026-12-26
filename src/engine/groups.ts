import type {
  CategoryBreakdownItem,
  CrossGroupFriendEntry,
  ExpenseCategory,
  ExpenseGroup,
  GroupFriendBalanceRow,
  GroupSummary,
  TabAppState,
} from '../types/ledger';
import { getActiveExpenses, getActiveFriends, getActiveGroups, getActiveSettlements } from './auditTrail';
import { fromPaise, toPaise } from './currency';
import { computeCircleSimplification } from './ledger';
import { getExpenseSharePaiseMap, getMyOutOfPocketPaise } from './multiPayer';

function computeCategoryBreakdown(
  items: Array<{ category: ExpenseCategory; amountPaise: number }>,
  totalPaise: number,
): CategoryBreakdownItem[] {
  const map = new Map<ExpenseCategory, { paise: number; count: number }>();
  for (const it of items) {
    if (it.amountPaise <= 0) continue;
    const prev = map.get(it.category) ?? { paise: 0, count: 0 };
    map.set(it.category, { paise: prev.paise + it.amountPaise, count: prev.count + 1 });
  }
  const sorted = Array.from(map.entries())
    .map(([category, data]) => ({ category, paise: data.paise, count: data.count }))
    .sort((a, b) => b.paise - a.paise || a.category.localeCompare(b.category));

  const pctByIdx = new Map<number, number>();
  if (totalPaise > 0 && sorted.length > 0) {
    const tmp = sorted.map((it, idx) => {
      const exact = (it.paise / totalPaise) * 100;
      const floored = Math.floor(exact);
      return { idx, floored, frac: exact - floored };
    });
    let rem = 100 - tmp.reduce((acc, x) => acc + x.floored, 0);
    const ordered = [...tmp].sort((a, b) => b.frac - a.frac || a.idx - b.idx);
    for (let i = 0; i < ordered.length && rem > 0; i += 1) {
      ordered[i].floored += 1;
      rem -= 1;
    }
    for (const x of tmp) pctByIdx.set(x.idx, x.floored);
  }

  return sorted.map((it, idx) => ({
    category: it.category,
    amount: fromPaise(it.paise),
    percent: pctByIdx.get(idx) ?? 0,
    count: it.count,
  }));
}

function buildGroupScopedState(state: TabAppState, groupId: string | null): TabAppState {
  const expenses = getActiveExpenses(state).filter((e) => (e.groupId ?? null) === groupId);
  const settlements = getActiveSettlements(state).filter((s) => (s.groupId ?? null) === groupId);
  return {
    ...state,
    friends: getActiveFriends(state),
    expenses,
    settlements,
  };
}

/**
 * Computes analytics, member net standings, and scoped simplification plan
 * for every active ExpenseGroup container.
 */
export function getGroupSummaries(state: TabAppState): GroupSummary[] {
  const groups = getActiveGroups(state);
  const activeFriends = getActiveFriends(state);
  const validFriendIds = new Set(activeFriends.map((f) => f.id));
  const friendById = new Map(activeFriends.map((f) => [f.id, f]));

  return groups
    .map((group: ExpenseGroup): GroupSummary => {
      const scoped = buildGroupScopedState(state, group.id);
      const rawPlan = computeCircleSimplification(scoped);
      // Respect per-group simplifyDebts toggle: when false, show raw pairwise edges directly
      const circlePlan = group.simplifyDebts
        ? rawPlan
        : {
            ...rawPlan,
            simplifiedTransfers: rawPlan.rawEdges.map((e) => ({
              id: `${e.fromId}->${e.toId}`,
              fromId: e.fromId,
              toId: e.toId,
              fromName: e.fromName,
              toName: e.toName,
              amount: e.amount,
              involvesMe: e.fromId === 'me' || e.toId === 'me',
              explanation: 'Direct balance (simplify off)',
            })),
            transfersAfter: rawPlan.transfersBefore,
            paymentsSaved: 0,
          };

      let totalGroupPaise = 0;
      let totalYouPaidPaise = 0;
      let yourSharePaise = 0;
      let openDisputeCount = 0;
      let commentCount = 0;
      let lastActivityDateISO: string | null = null;
      const catItems: Array<{ category: ExpenseCategory; amountPaise: number }> = [];

      for (const exp of scoped.expenses) {
        const totalP = Math.max(0, toPaise(exp.totalAmount));
        totalGroupPaise += totalP;
        totalYouPaidPaise += getMyOutOfPocketPaise(exp, validFriendIds);
        const shareMap = getExpenseSharePaiseMap(exp, validFriendIds);
        yourSharePaise += shareMap.get('me') ?? 0;
        catItems.push({ category: exp.category, amountPaise: totalP });
        if (exp.hasOpenDispute) openDisputeCount += 1;
        commentCount += exp.commentCount ?? exp.comments?.length ?? 0;
        if (!lastActivityDateISO || exp.dateISO > lastActivityDateISO) {
          lastActivityDateISO = exp.dateISO;
        }
      }
      for (const stl of scoped.settlements) {
        if (!lastActivityDateISO || stl.dateISO > lastActivityDateISO) {
          lastActivityDateISO = stl.dateISO;
        }
      }

      const memberIdSet = new Set(group.memberIds.filter((id) => validFriendIds.has(id)));
      for (const e of rawPlan.rawEdges) {
        if (e.fromId !== 'me' && validFriendIds.has(e.fromId)) memberIdSet.add(e.fromId);
        if (e.toId !== 'me' && validFriendIds.has(e.toId)) memberIdSet.add(e.toId);
      }
      const members = Array.from(memberIdSet)
        .map((id) => friendById.get(id))
        .filter((f): f is NonNullable<typeof f> => Boolean(f));

      const posMap = new Map(rawPlan.netPositions.map((p) => [p.id, toPaise(p.netBalance)]));
      const myNetPaise = posMap.get('me') ?? 0;

      const memberBalances: GroupFriendBalanceRow[] = members.map((friend) => {
        const owesMe = rawPlan.rawEdges.find((e) => e.fromId === friend.id && e.toId === 'me');
        const iOwe = rawPlan.rawEdges.find((e) => e.fromId === 'me' && e.toId === friend.id);
        const netWithMePaise = owesMe ? toPaise(owesMe.amount) : iOwe ? -toPaise(iOwe.amount) : 0;
        return {
          friend,
          netWithMe: fromPaise(netWithMePaise),
          groupNetPosition: fromPaise(posMap.get(friend.id) ?? 0),
        };
      });

      return {
        group,
        members,
        expenseCount: scoped.expenses.length,
        totalGroupSpend: fromPaise(totalGroupPaise),
        totalYouPaid: fromPaise(totalYouPaidPaise),
        yourTotalShare: fromPaise(yourSharePaise),
        myNetInGroup: fromPaise(myNetPaise),
        memberBalances,
        circlePlan,
        categoryBreakdown: computeCategoryBreakdown(catItems, totalGroupPaise),
        lastActivityDateISO,
        openDisputeCount,
        commentCount,
      };
    })
    .sort((a, b) => {
      const aArch = a.group.archivedAt ? 1 : 0;
      const bArch = b.group.archivedAt ? 1 : 0;
      if (aArch !== bArch) return aArch - bArch;
      const aDate = a.lastActivityDateISO ?? a.group.createdAt.slice(0, 10);
      const bDate = b.lastActivityDateISO ?? b.group.createdAt.slice(0, 10);
      return bDate.localeCompare(aDate);
    });
}

/**
 * Returns per-group + direct (ungrouped) net balance rows for a single friend.
 * Enforces Invariant #17: sum(entries.netBalance) === global FriendLedger.netBalance.
 */
export function getCrossGroupBreakdownForFriend(
  state: TabAppState,
  friendId: string,
): CrossGroupFriendEntry[] {
  const activeGroupList = getActiveGroups(state);
  const entries: CrossGroupFriendEntry[] = [];

  const getEdgePaise = (groupId: string | null): number => {
    const scoped = buildGroupScopedState(state, groupId);
    const plan = computeCircleSimplification(scoped);
    const owesMe = plan.rawEdges.find((e) => e.fromId === friendId && e.toId === 'me');
    const iOwe = plan.rawEdges.find((e) => e.fromId === 'me' && e.toId === friendId);
    if (owesMe) return toPaise(owesMe.amount);
    if (iOwe) return -toPaise(iOwe.amount);
    return 0;
  };

  for (const g of activeGroupList) {
    const paise = getEdgePaise(g.id);
    if (paise !== 0) {
      entries.push({
        groupId: g.id,
        label: g.name,
        kind: g.kind,
        colorToken: g.colorToken,
        netBalance: fromPaise(paise),
      });
    }
  }

  // Account for any expenses/settlements pointing to unknown/deleted groupIds as direct/ungrouped
  const knownGroupIds = new Set(activeGroupList.map((g) => g.id));
  const ungroupedState: TabAppState = {
    ...state,
    friends: getActiveFriends(state),
    expenses: getActiveExpenses(state).filter((e) => !e.groupId || !knownGroupIds.has(e.groupId)),
    settlements: getActiveSettlements(state).filter(
      (s) => !s.groupId || !knownGroupIds.has(s.groupId),
    ),
  };
  const ugPlan = computeCircleSimplification(ungroupedState);
  const ugOwesMe = ugPlan.rawEdges.find((e) => e.fromId === friendId && e.toId === 'me');
  const ugIOwe = ugPlan.rawEdges.find((e) => e.fromId === 'me' && e.toId === friendId);
  const ugPaise = ugOwesMe ? toPaise(ugOwesMe.amount) : ugIOwe ? -toPaise(ugIOwe.amount) : 0;
  if (ugPaise !== 0) {
    entries.push({
      groupId: null,
      label: 'Direct tabs',
      kind: 'direct',
      colorToken: 'slate',
      netBalance: fromPaise(ugPaise),
    });
  }

  return entries.sort((a, b) => Math.abs(b.netBalance) - Math.abs(a.netBalance));
}
