import type { TabAppState } from '../types/ledger';
import { toPaise } from './currency';
import { getActiveExpenses, getActiveFriends, getActiveGroups, getActiveSettlements } from './auditTrail';
import { getExpensePaidPaiseMap, getExpenseSharePaiseMap } from './multiPayer';
import { solveSplit } from './splitEngine';
import { convertAmountWithFx } from './fxService';
import {
  computeCircleSimplification,
  getFriendLedgers,
  getMonthlySummary,
  getOpenCycleItems,
} from './ledger';

export interface InvariantViolation {
  code: string;
  message: string;
}

/**
 * Pure integer-paise invariant verifier for expend's locked math engine.
 * Used by tests/mathLock.test.ts across hundreds of complex scenarios and fuzz runs
 * to guarantee zero regressions in accounting conservation, cycle isolation, or parity.
 */
export function checkLedgerInvariants(
  state: TabAppState,
  monthKeys: string[],
  referenceTodayISO = '2026-12-22',
): InvariantViolation[] {
  const violations: InvariantViolation[] = [];
  const friendData = getFriendLedgers(state, referenceTodayISO);
  const circle = computeCircleSimplification(state);

  // 1. Global net balance conservation across circle simplification
  const netSumPaise = circle.netPositions.reduce((acc, p) => acc + toPaise(p.netBalance), 0);
  if (netSumPaise !== 0) {
    violations.push({
      code: 'CIRCLE_NET_SUM_NONZERO',
      message: `sum(netPositions) = ${netSumPaise} paise (expected 0)`,
    });
  }

  // 2. Simplified transfers preserve every participant's exact net position
  const simNetPaise = new Map<string, number>();
  for (const t of circle.simplifiedTransfers) {
    const p = toPaise(t.amount);
    if (p <= 0) {
      violations.push({
        code: 'TRANSFER_NONPOSITIVE',
        message: `Simplified transfer ${t.fromId}->${t.toId} has non-positive amount ${t.amount}`,
      });
    }
    simNetPaise.set(t.toId, (simNetPaise.get(t.toId) ?? 0) + p);
    simNetPaise.set(t.fromId, (simNetPaise.get(t.fromId) ?? 0) - p);
  }
  for (const pos of circle.netPositions) {
    const expected = toPaise(pos.netBalance);
    const actual = simNetPaise.get(pos.id) ?? 0;
    if (expected !== actual) {
      violations.push({
        code: 'SIMPLIFIED_NET_DRIFT',
        message: `Node ${pos.id}: netPosition=${expected}p vs simplifiedSum=${actual}p`,
      });
    }
  }

  // 3. Transfers count never increases after simplification
  if (circle.transfersAfter > circle.transfersBefore) {
    violations.push({
      code: 'SIMPLIFY_GREW_EDGES',
      message: `transfersAfter (${circle.transfersAfter}) > transfersBefore (${circle.transfersBefore})`,
    });
  }

  // 4. Cross-engine parity: 1-on-1 FriendLedger.netBalance === Circle edge('me', friend)
  const totalPayPaise = toPaise(friendData.totalToPay);
  const totalCollectPaise = toPaise(friendData.totalToCollect);
  if (totalPayPaise < 0 || totalCollectPaise < 0) {
    violations.push({
      code: 'NEGATIVE_TOTAL_IOU',
      message: `totalToPay=${totalPayPaise}p, totalToCollect=${totalCollectPaise}p`,
    });
  }

  let checkPayPaise = 0;
  let checkCollectPaise = 0;

  for (const ledger of friendData.ledgers) {
    const fId = ledger.friend.id;
    const netPaise = toPaise(ledger.netBalance);
    if (netPaise < 0) checkPayPaise += -netPaise;
    if (netPaise > 0) checkCollectPaise += netPaise;

    // 4a. Circle raw edge parity with 'me'
    const edgeToMe = circle.rawEdges.find((e) => e.fromId === fId && e.toId === 'me');
    const edgeFromMe = circle.rawEdges.find((e) => e.fromId === 'me' && e.toId === fId);
    const circleMePaise = edgeToMe
      ? toPaise(edgeToMe.amount)
      : edgeFromMe
        ? -toPaise(edgeFromMe.amount)
        : 0;
    if (circleMePaise !== netPaise) {
      violations.push({
        code: 'FRIEND_CIRCLE_PARITY_MISMATCH',
        message: `Friend ${fId}: friendLedger=${netPaise}p vs circleEdge=${circleMePaise}p`,
      });
    }

    // 4b. Post-settlement cycle exact equation: carried + grossOwedToMe - grossIOwe === netBalance
    const s = ledger.simplification;
    const eqPaise =
      toPaise(s.carriedFromPrevSettlement) +
      toPaise(s.grossOwedToMe) -
      toPaise(s.grossIOwe) +
      toPaise(s.netSettledInCycle);
    if (eqPaise !== netPaise) {
      violations.push({
        code: 'CYCLE_EQUATION_MISMATCH',
        message: `Friend ${fId}: carried(${s.carriedFromPrevSettlement}) + owed(${s.grossOwedToMe}) - owe(${s.grossIOwe}) = ${eqPaise}p != net(${netPaise}p)`,
      });
    }

    // 4c. Mutual offset exactness
    const effOwed = toPaise(s.grossOwedToMe) + Math.max(0, toPaise(s.carriedFromPrevSettlement));
    const effIOwe = toPaise(s.grossIOwe) + Math.max(0, -toPaise(s.carriedFromPrevSettlement));
    if (toPaise(s.mutualOffset) !== Math.min(effOwed, effIOwe)) {
      violations.push({
        code: 'MUTUAL_OFFSET_MISMATCH',
        message: `Friend ${fId}: mutualOffset=${s.mutualOffset} != min(${effOwed}, ${effIOwe})p`,
      });
    }

    // 4d. Open cycle contains ZERO settlement items
    const openCycle = getOpenCycleItems(ledger);
    if (openCycle.some((it) => it.kind === 'settlement')) {
      violations.push({
        code: 'SETTLEMENT_IN_OPEN_CYCLE',
        message: `Friend ${fId}: openCycle contains a settlement item`,
      });
    }

    // 4e. Running balance sequence monotonicity matches chronological deltas
    const chrono = [...ledger.timeline].reverse();
    let runPaise = 0;
    for (const item of chrono) {
      runPaise += toPaise(item.delta);
      if (toPaise(item.runningBalanceAfter) !== runPaise) {
        violations.push({
          code: 'RUNNING_BALANCE_CORRUPT',
          message: `Friend ${fId} event ${item.id}: running=${item.runningBalanceAfter} != expected=${runPaise}p`,
        });
      }
    }
    if (runPaise !== netPaise) {
      violations.push({
        code: 'TIMELINE_END_MISMATCH',
        message: `Friend ${fId}: timeline end ${runPaise}p != netBalance ${netPaise}p`,
      });
    }

    // 4f. No NaN / -0
    if (Object.is(ledger.netBalance, -0) || !Number.isFinite(ledger.netBalance)) {
      violations.push({
        code: 'NEG_ZERO_OR_NAN',
        message: `Friend ${fId}: netBalance is ${String(ledger.netBalance)}`,
      });
    }

    // 4g. priorBeforeLastSettlement + lastSettlementDelta === carried when lastSettlement is the boundary
    if (s.hasPriorSettlementBoundary && toPaise(s.carriedFromPrevSettlement) !== 0) {
      const checkPrior =
        toPaise(s.priorBeforeLastSettlement) + toPaise(s.lastSettlementDelta);
      if (checkPrior !== toPaise(s.carriedFromPrevSettlement)) {
        violations.push({
          code: 'CARRIED_PRIOR_MISMATCH',
          message: `Friend ${fId}: prior(${s.priorBeforeLastSettlement}) + lastStl(${s.lastSettlementDelta}) != carried(${s.carriedFromPrevSettlement})`,
        });
      }
    }
  }

  if (checkPayPaise !== totalPayPaise || checkCollectPaise !== totalCollectPaise) {
    violations.push({
      code: 'AGGREGATE_TOTALS_MISMATCH',
      message: `pay ${checkPayPaise} vs ${totalPayPaise}, collect ${checkCollectPaise} vs ${totalCollectPaise}`,
    });
  }

  // 5. Monthly summary conservation invariants
  for (const monthKey of monthKeys) {
    const summary = getMonthlySummary(state, monthKey);
    const spendPaise = toPaise(summary.myMonthlySpend);
    const partsPaise =
      toPaise(summary.soloSpend) +
      toPaise(summary.iPaidMyShare) +
      toPaise(summary.friendPaidMyShare);
    if (spendPaise !== partsPaise) {
      violations.push({
        code: 'MONTHLY_SPEND_PARTS_MISMATCH',
        message: `${monthKey}: spend=${spendPaise}p vs parts=${partsPaise}p`,
      });
    }

    const catSumPaise = summary.categoryBreakdown.reduce((acc, c) => acc + toPaise(c.amount), 0);
    if (catSumPaise !== spendPaise) {
      violations.push({
        code: 'CATEGORY_SUM_MISMATCH',
        message: `${monthKey}: categories=${catSumPaise}p vs spend=${spendPaise}p`,
      });
    }
    if (spendPaise > 0) {
      const pctSum = summary.categoryBreakdown.reduce((acc, c) => acc + c.percent, 0);
      if (pctSum !== 100) {
        violations.push({
          code: 'CATEGORY_PCT_NOT_100',
          message: `${monthKey}: category percentages sum to ${pctSum}% (expected 100%)`,
        });
      }
    }

    const daySumPaise = summary.dailySeries.reduce((acc, d) => acc + toPaise(d.amount), 0);
    if (daySumPaise !== spendPaise) {
      violations.push({
        code: 'DAILY_SERIES_SUM_MISMATCH',
        message: `${monthKey}: dailySeries=${daySumPaise}p vs spend=${spendPaise}p`,
      });
    }
  }

  // 13–15. Multi-payer conservation, splitSpec exactness & FX snapshot consistency
  const activeFriends = getActiveFriends(state);
  const validFriendIds = new Set(activeFriends.map((f) => f.id));
  for (const exp of getActiveExpenses(state)) {
    const totalPaise = toPaise(exp.totalAmount);
    if (exp.payers && exp.payers.length > 0) {
      const paidMap = getExpensePaidPaiseMap(exp, validFriendIds);
      const shareMap = getExpenseSharePaiseMap(exp, validFriendIds);
      const paidSum = Array.from(paidMap.values()).reduce((a, b) => a + b, 0);
      const shareSum = Array.from(shareMap.values()).reduce((a, b) => a + b, 0);
      if (paidSum !== totalPaise || shareSum !== totalPaise) {
        violations.push({
          code: 'MULTIPAYER_CONSERVATION_BROKEN',
          message: `Expense ${exp.id}: paidSum=${paidSum}p, shareSum=${shareSum}p, total=${totalPaise}p`,
        });
      }
    }
    if (exp.splitSpec && exp.splitSpec.inputs.length > 0) {
      const pIds = exp.splitSpec.inputs.map((i) => i.participantId);
      const res = solveSplit(exp.totalAmount, pIds, exp.splitSpec.mode, exp.splitSpec.inputs);
      const specSum = Object.values(res.sharesPaise).reduce((a, b) => a + b, 0);
      if (!res.valid || specSum !== totalPaise) {
        violations.push({
          code: 'SPLIT_SPEC_MISMATCH',
          message: `Expense ${exp.id}: splitSpec(${exp.splitSpec.mode}) valid=${res.valid} sum=${specSum}p vs total=${totalPaise}p`,
        });
      }
    }
    if (exp.fxRate && typeof exp.originalTotalAmount === 'number') {
      const expectedBase = convertAmountWithFx(exp.originalTotalAmount, exp.fxRate);
      if (toPaise(expectedBase) !== totalPaise) {
        violations.push({
          code: 'FX_SNAPSHOT_MISMATCH',
          message: `Expense ${exp.id}: converted=${expectedBase} vs stored total=${exp.totalAmount}`,
        });
      }
    }
  }

  // 16. Soft-delete isolation: deleted expense IDs must never appear in monthly summaries
  const deletedExpIds = new Set(state.expenses.filter((e) => Boolean(e.deletedAt)).map((e) => e.id));
  if (deletedExpIds.size > 0) {
    for (const monthKey of monthKeys) {
      const summary = getMonthlySummary(state, monthKey);
      if (summary.expenses.some((e) => deletedExpIds.has(e.id))) {
        violations.push({
          code: 'SOFT_DELETE_LEAKED_INTO_SUMMARY',
          message: `${monthKey}: soft-deleted expense leaked into getMonthlySummary`,
        });
      }
    }
  }

  // 17. Group rollup parity (single-pass per group for O(G + F) speed):
  //     sum(group edge with 'me') + ungrouped edge with 'me' === global FriendLedger.netBalance
  const activeGroups = getActiveGroups(state);
  const knownGroupIds = new Set(activeGroups.map((g) => g.id));
  const activeExpenses = getActiveExpenses(state);
  const activeSettlements = getActiveSettlements(state);
  const rollupPaiseByFriend = new Map<string, number>();

  const accumulateBucket = (bucketGroupId: string | null) => {
    const scopedExpenses = activeExpenses.filter((e) =>
      bucketGroupId === null
        ? !e.groupId || !knownGroupIds.has(e.groupId)
        : e.groupId === bucketGroupId,
    );
    const scopedSettlements = activeSettlements.filter((s) =>
      bucketGroupId === null
        ? !s.groupId || !knownGroupIds.has(s.groupId)
        : s.groupId === bucketGroupId,
    );
    if (scopedExpenses.length === 0 && scopedSettlements.length === 0) return;
    const plan = computeCircleSimplification({
      ...state,
      friends: activeFriends,
      expenses: scopedExpenses,
      settlements: scopedSettlements,
    });
    for (const e of plan.rawEdges) {
      if (e.toId === 'me') {
        rollupPaiseByFriend.set(e.fromId, (rollupPaiseByFriend.get(e.fromId) ?? 0) + toPaise(e.amount));
      } else if (e.fromId === 'me') {
        rollupPaiseByFriend.set(e.toId, (rollupPaiseByFriend.get(e.toId) ?? 0) - toPaise(e.amount));
      }
    }
  };

  if (activeGroups.length === 0) {
    for (const e of circle.rawEdges) {
      if (e.toId === 'me') {
        rollupPaiseByFriend.set(e.fromId, (rollupPaiseByFriend.get(e.fromId) ?? 0) + toPaise(e.amount));
      } else if (e.fromId === 'me') {
        rollupPaiseByFriend.set(e.toId, (rollupPaiseByFriend.get(e.toId) ?? 0) - toPaise(e.amount));
      }
    }
  } else {
    for (const g of activeGroups) {
      accumulateBucket(g.id);
    }
    accumulateBucket(null);
  }

  for (const ledger of friendData.ledgers) {
    const rollupPaise = rollupPaiseByFriend.get(ledger.friend.id) ?? 0;
    const globalPaise = toPaise(ledger.netBalance);
    if (rollupPaise !== globalPaise) {
      violations.push({
        code: 'GROUP_ROLLUP_PARITY_MISMATCH',
        message: `Friend ${ledger.friend.id}: rollup=${rollupPaise}p vs global=${globalPaise}p`,
      });
    }
  }

  return violations;
}

export function assertLedgerInvariants(
  state: TabAppState,
  monthKeys: string[],
  referenceTodayISO = '2026-12-22',
): void {
  const violations = checkLedgerInvariants(state, monthKeys, referenceTodayISO);
  if (violations.length > 0) {
    throw new Error(
      `Math engine invariant violation(s):\n${violations.map((v) => `- [${v.code}] ${v.message}`).join('\n')}`,
    );
  }
}
