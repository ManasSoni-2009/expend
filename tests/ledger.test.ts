import { describe, expect, it } from 'vitest';
import {
  buildCirclePlanShareText,
  buildCircleRewriteSettlements,
  buildSettlementRecord,
  buildSmartOffsetSettlements,
  buildTransferSettlementRecord,
  buildWhatsAppSummaryNote,
  computeCircleSimplification,
  computeSmartOffsets,
  getFriendLedgers,
  getMonthlySummary,
} from '../src/engine/ledger';
import { formatCurrency, splitEqually } from '../src/engine/currency';
import { createEmptyState } from '../src/engine/defaults';
import { createDemoState } from './fixtures/sampleState';
import type { TabAppState } from '../src/types/ledger';

describe('Currency & Indian Numbering', () => {
  it('formats INR with Indian digit grouping', () => {
    expect(formatCurrency(124500, '₹')).toBe('₹1,24,500');
    expect(formatCurrency(1450, '₹')).toBe('₹1,450');
    expect(formatCurrency(266.67, '₹')).toBe('₹266.67');
  });

  it('splits unevenly without losing paise', () => {
    const parts = splitEqually(100, 3);
    expect(parts).toEqual([33.34, 33.33, 33.33]);
    expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 2);
  });
});

describe('Ledger Accounting Engine (Zero Double-Counting)', () => {
  it('handles Solo expenses without altering friend balances', () => {
    const state = createEmptyState();
    state.friends.push({
      id: 'fr_1',
      name: 'Rahul',
      colorToken: 'sage',
      createdAt: '2026-12-01T10:00:00Z',
    });
    state.expenses.push({
      id: 'e_solo',
      type: 'solo',
      title: 'Auto',
      category: 'travel',
      dateISO: '2026-12-10',
      totalAmount: 120,
      myShare: 120,
      splits: [],
      createdAt: '2026-12-10T10:00:00Z',
    });

    const summary = getMonthlySummary(state, '2026-12');
    const friends = getFriendLedgers(state, '2026-12-14');

    expect(summary.myMonthlySpend).toBe(120);
    expect(summary.outOfPocketCash).toBe(120);
    expect(friends.totalToPay).toBe(0);
    expect(friends.totalToCollect).toBe(0);
  });

  it('handles Friend Paid expenses immediately in monthly spend & To Pay', () => {
    const state = createEmptyState();
    state.friends.push({
      id: 'fr_rahul',
      name: 'Rahul',
      colorToken: 'sage',
      createdAt: '2026-12-01T10:00:00Z',
    });
    state.expenses.push({
      id: 'e_fp',
      type: 'friend_paid',
      title: 'Dinner',
      category: 'food',
      dateISO: '2026-12-11',
      totalAmount: 1120,
      myShare: 280,
      paidByFriendId: 'fr_rahul',
      splits: [],
      createdAt: '2026-12-11T20:00:00Z',
    });

    const summary = getMonthlySummary(state, '2026-12');
    const friends = getFriendLedgers(state, '2026-12-14');

    expect(summary.myMonthlySpend).toBe(280);
    expect(summary.outOfPocketCash).toBe(0);
    expect(friends.totalToPay).toBe(280);
    expect(friends.toPayList[0].netBalance).toBe(-280);
  });

  it('handles I Paid hangout splits (only my share in monthly expense, cash out = total)', () => {
    const state = createEmptyState();
    state.friends.push(
      { id: 'fr_rahul', name: 'Rahul', colorToken: 'sage', createdAt: '2026-12-01T10:00:00Z' },
      { id: 'fr_aman', name: 'Aman', colorToken: 'lavender', createdAt: '2026-12-01T10:00:00Z' },
      { id: 'fr_dev', name: 'Dev', colorToken: 'tangerine', createdAt: '2026-12-01T10:00:00Z' },
    );
    state.expenses.push({
      id: 'e_ip',
      type: 'i_paid',
      title: 'Hangout dinner',
      category: 'food',
      dateISO: '2026-12-12',
      totalAmount: 1000,
      myShare: 250,
      splits: [
        { friendId: 'fr_rahul', amount: 250 },
        { friendId: 'fr_aman', amount: 250 },
        { friendId: 'fr_dev', amount: 250 },
      ],
      createdAt: '2026-12-12T20:00:00Z',
    });

    const summary = getMonthlySummary(state, '2026-12');
    const friends = getFriendLedgers(state, '2026-12-14');

    expect(summary.myMonthlySpend).toBe(250);
    expect(summary.outOfPocketCash).toBe(1000);
    expect(friends.totalToCollect).toBe(750);
    expect(friends.toCollectList).toHaveLength(3);
  });

  it('supports I Paid with includeMe=false (zero personal expense, friend owes full)', () => {
    const state = createEmptyState();
    state.friends.push({
      id: 'fr_rahul',
      name: 'Rahul',
      colorToken: 'sage',
      createdAt: '2026-12-01T10:00:00Z',
    });
    state.expenses.push({
      id: 'e_for_rahul',
      type: 'i_paid',
      title: 'Medicine for Rahul',
      category: 'other',
      dateISO: '2026-12-12',
      totalAmount: 420,
      myShare: 0,
      splits: [{ friendId: 'fr_rahul', amount: 420 }],
      createdAt: '2026-12-12T10:00:00Z',
    });

    const summary = getMonthlySummary(state, '2026-12');
    const friends = getFriendLedgers(state, '2026-12-14');

    expect(summary.myMonthlySpend).toBe(0);
    expect(summary.outOfPocketCash).toBe(420);
    expect(friends.totalToCollect).toBe(420);
  });

  it('never double-counts settlements in monthly expenses and preserves cross-month IOU integrity', () => {
    const state: TabAppState = createEmptyState();
    state.friends.push({
      id: 'fr_rahul',
      name: 'Rahul',
      colorToken: 'sage',
      createdAt: '2026-11-01T10:00:00Z',
    });

    // November: I owe Rahul ₹200
    state.expenses.push({
      id: 'exp_nov',
      type: 'friend_paid',
      title: 'November lunch',
      category: 'food',
      dateISO: '2026-11-25',
      totalAmount: 400,
      myShare: 200,
      paidByFriendId: 'fr_rahul',
      splits: [],
      createdAt: '2026-11-25T13:00:00Z',
    });

    // Partial settlement in December: ₹120
    const partial = buildSettlementRecord('fr_rahul', -200, 120, '2026-12-03', 'UPI part');
    expect(partial).not.toBeNull();
    state.settlements.push(partial!);

    let novSummary = getMonthlySummary(state, '2026-11');
    let decSummary = getMonthlySummary(state, '2026-12');
    let friends = getFriendLedgers(state, '2026-12-14');

    expect(novSummary.myMonthlySpend).toBe(200);
    expect(decSummary.myMonthlySpend).toBe(0);
    expect(friends.totalToPay).toBe(80);
    expect(friends.toPayList[0].netBalance).toBe(-80);

    // Remaining settlement in December: ₹80
    const fullRemaining = buildSettlementRecord('fr_rahul', -80, undefined, '2026-12-10');
    state.settlements.push(fullRemaining!);

    novSummary = getMonthlySummary(state, '2026-11');
    decSummary = getMonthlySummary(state, '2026-12');
    friends = getFriendLedgers(state, '2026-12-14');

    expect(novSummary.myMonthlySpend).toBe(200);
    expect(decSummary.myMonthlySpend).toBe(0);
    expect(friends.totalToPay).toBe(0);
    expect(friends.ledgers[0].status).toBe('settled');
  });

  it('auto-nets mutual IOUs per friend while preserving itemized timeline', () => {
    const state = createEmptyState();
    state.friends.push({
      id: 'fr_rahul',
      name: 'Rahul',
      colorToken: 'sage',
      createdAt: '2026-12-01T10:00:00Z',
    });
    state.expenses.push(
      {
        id: 'e1',
        type: 'friend_paid',
        title: 'Lunch',
        category: 'food',
        dateISO: '2026-12-10',
        totalAmount: 400,
        myShare: 200,
        paidByFriendId: 'fr_rahul',
        splits: [],
        createdAt: '2026-12-10T12:00:00Z',
      },
      {
        id: 'e2',
        type: 'i_paid',
        title: 'Movie ticket',
        category: 'entertainment',
        dateISO: '2026-12-11',
        totalAmount: 350,
        myShare: 0,
        splits: [{ friendId: 'fr_rahul', amount: 350 }],
        createdAt: '2026-12-11T19:00:00Z',
      },
    );

    const friends = getFriendLedgers(state, '2026-12-14');
    const rahul = friends.ledgers[0];
    expect(rahul.netBalance).toBe(150);
    expect(rahul.status).toBe('to_collect');
    expect(rahul.timeline).toHaveLength(2);
    expect(rahul.timeline[0].runningBalanceAfter).toBe(150);
    expect(rahul.timeline[1].runningBalanceAfter).toBe(-200);
  });

  it('computes accurate demo state summary & WhatsApp note', () => {
    const demo = createDemoState('2026-12-14');
    const summary = getMonthlySummary(demo, '2026-12');
    const friends = getFriendLedgers(demo, '2026-12-14');

    expect(summary.myMonthlySpend).toBe(1140);
    expect(summary.outOfPocketCash).toBe(1560);
    expect(friends.totalToPay).toBe(340);
    expect(friends.totalToCollect).toBe(460);

    const rahul = friends.ledgers.find((l) => l.friend.id === 'fr_rahul')!;
    const note = buildWhatsAppSummaryNote(rahul, '₹');
    expect(note).toContain('Rahul');
    expect(note).toContain('₹340');

    // Dev has bidirectional items (+₹300 Pizza night, -₹140 Turf booking => net +₹160)
    const dev = friends.ledgers.find((l) => l.friend.id === 'fr_dev')!;
    expect(dev.simplification.grossOwedToMe).toBe(300);
    expect(dev.simplification.grossIOwe).toBe(140);
    expect(dev.simplification.mutualOffset).toBe(140);
    expect(dev.netBalance).toBe(160);

    const devNote = buildWhatsAppSummaryNote(dev, '₹');
    expect(devNote).toContain('Owed to you: +₹300');
    expect(devNote).toContain('You owe: −₹140');
    expect(devNote).toContain('Dev owes you ₹160');
  });

  it('computes greedy smart offsets & preserves monthly spend invariants when applied', () => {
    const demo = createDemoState('2026-12-14');
    const beforeSummary = getMonthlySummary(demo, '2026-12');
    const beforeFriends = getFriendLedgers(demo, '2026-12-14');
    const plan = computeSmartOffsets(beforeFriends.toPayList, beforeFriends.toCollectList);

    // Rahul (-340), Aman (+300), Dev (+160) => net standing +120, 3 tabs -> 1 remaining
    expect(plan.netStanding).toBe(120);
    expect(plan.maxOffsettable).toBe(340);
    expect(plan.transfersBefore).toBe(3);
    expect(plan.transfersAfterAll).toBe(1);
    expect(plan.paymentsSaved).toBe(2);
    expect(plan.suggestions[0].collectFrom.friend.id).toBe('fr_aman');
    expect(plan.suggestions[0].payTo.friend.id).toBe('fr_rahul');
    expect(plan.suggestions[0].amount).toBe(300);

    const firstSwap = plan.suggestions[0];
    const pair = buildSmartOffsetSettlements(
      firstSwap.collectFrom.friend.id,
      firstSwap.collectFrom.friend.name,
      firstSwap.payTo.friend.id,
      firstSwap.payTo.friend.name,
      firstSwap.amount,
      '2026-12-14',
    );
    expect(pair).not.toBeNull();
    demo.settlements.push(...pair!);

    const afterSummary = getMonthlySummary(demo, '2026-12');
    const afterFriends = getFriendLedgers(demo, '2026-12-14');
    expect(afterSummary.myMonthlySpend).toBe(beforeSummary.myMonthlySpend);
    expect(afterFriends.totalToPay).toBe(40);
    expect(afterFriends.totalToCollect).toBe(160);
    expect(afterFriends.ledgers.find((l) => l.friend.id === 'fr_aman')?.status).toBe('settled');
  });

  it('tracks multi-party friend_paid splits cleanly without altering personal spend or 1-on-1 balances', () => {
    const state = createEmptyState();
    state.friends.push(
      { id: 'fr_rahul', name: 'Rahul', colorToken: 'sage', createdAt: '2026-12-01T10:00:00Z' },
      { id: 'fr_aman', name: 'Aman', colorToken: 'lavender', createdAt: '2026-12-01T10:00:00Z' },
      { id: 'fr_dev', name: 'Dev', colorToken: 'tangerine', createdAt: '2026-12-01T10:00:00Z' },
    );

    // Rahul paid ₹1,200 dinner for 4 (Me + Rahul + Aman + Dev = ₹300 each)
    state.expenses.push({
      id: 'exp_multi_fp',
      type: 'friend_paid',
      title: 'Team dinner',
      category: 'food',
      dateISO: '2026-12-12',
      totalAmount: 1200,
      myShare: 300,
      paidByFriendId: 'fr_rahul',
      splits: [
        { friendId: 'fr_aman', amount: 300 },
        { friendId: 'fr_dev', amount: 300 },
      ],
      createdAt: '2026-12-12T20:00:00Z',
    });

    const summary = getMonthlySummary(state, '2026-12');
    const friends = getFriendLedgers(state, '2026-12-14');
    const circle = computeCircleSimplification(state);

    expect(summary.myMonthlySpend).toBe(300);
    expect(summary.outOfPocketCash).toBe(0);
    expect(friends.totalToPay).toBe(300);
    expect(friends.totalToCollect).toBe(0);

    expect(circle.hasPeerDebts).toBe(true);
    expect(circle.peerEdgeCount).toBe(2);
    expect(circle.peerBalancesByFriendId.fr_rahul).toHaveLength(2);
    expect(circle.peerBalancesByFriendId.fr_aman[0].netBalance).toBe(-300);
    expect(circle.peerBalancesByFriendId.fr_dev[0].netBalance).toBe(-300);
  });

  it('collapses 3-way multi-party chain (Aman->Me, Me->Rahul, Aman->Rahul) into 1 reversible payment', () => {
    const state = createEmptyState();
    state.friends.push(
      { id: 'fr_rahul', name: 'Rahul', colorToken: 'sage', createdAt: '2026-12-01T10:00:00Z' },
      { id: 'fr_aman', name: 'Aman', colorToken: 'lavender', createdAt: '2026-12-01T10:00:00Z' },
    );
    state.expenses.push(
      {
        id: 'exp_a',
        type: 'i_paid',
        title: 'Coffee',
        category: 'snacks',
        dateISO: '2026-12-11',
        totalAmount: 600,
        myShare: 300,
        splits: [{ friendId: 'fr_aman', amount: 300 }],
        createdAt: '2026-12-11T10:00:00Z',
      },
      {
        id: 'exp_b',
        type: 'friend_paid',
        title: 'Dinner',
        category: 'food',
        dateISO: '2026-12-12',
        totalAmount: 900,
        myShare: 300,
        paidByFriendId: 'fr_rahul',
        splits: [{ friendId: 'fr_aman', amount: 300 }],
        createdAt: '2026-12-12T20:00:00Z',
      },
    );

    const beforeCircle = computeCircleSimplification(state);
    expect(beforeCircle.transfersBefore).toBe(3);
    expect(beforeCircle.transfersAfter).toBe(1);
    expect(beforeCircle.paymentsSaved).toBe(2);
    expect(beforeCircle.simplifiedTransfers[0]).toMatchObject({
      fromId: 'fr_aman',
      toId: 'fr_rahul',
      amount: 600,
    });

    const rewrites = buildCircleRewriteSettlements(
      beforeCircle.rawEdges,
      beforeCircle.simplifiedTransfers,
      '2026-12-14',
    );
    expect(rewrites.length).toBeGreaterThanOrEqual(3);
    const groupIds = new Set(rewrites.map((r) => r.offsetGroupId));
    expect(groupIds.size).toBe(1);
    state.settlements.push(...rewrites);

    // Spend stays untouched, Me has 0 tabs, and Aman owes Rahul ₹600 pending!
    const afterSummary = getMonthlySummary(state, '2026-12');
    const afterFriends = getFriendLedgers(state, '2026-12-14');
    const afterCircle = computeCircleSimplification(state);
    expect(afterSummary.myMonthlySpend).toBe(600);
    expect(afterFriends.totalToPay).toBe(0);
    expect(afterFriends.totalToCollect).toBe(0);
    expect(afterCircle.rawEdges).toHaveLength(1);
    expect(afterCircle.rawEdges[0]).toMatchObject({
      fromId: 'fr_aman',
      toId: 'fr_rahul',
      amount: 600,
    });

    // Settling peer payment Aman -> Rahul ₹600 clears everything cleanly
    const peerPay = buildTransferSettlementRecord('fr_aman', 'fr_rahul', 600, '2026-12-14');
    expect(peerPay?.direction).toBe('peer_to_peer');
    state.settlements.push(peerPay!);

    const settledCircle = computeCircleSimplification(state);
    expect(settledCircle.rawEdges).toHaveLength(0);
    expect(settledCircle.simplifiedTransfers).toHaveLength(0);
    expect(getMonthlySummary(state, '2026-12').myMonthlySpend).toBe(600);
  });

  it('simplifies pure peer-to-peer chains (Dev->Aman->Rahul) even with Exclude Me expenses', () => {
    const state = createEmptyState();
    state.friends.push(
      { id: 'fr_rahul', name: 'Rahul', colorToken: 'sage', createdAt: '2026-12-01T10:00:00Z' },
      { id: 'fr_aman', name: 'Aman', colorToken: 'lavender', createdAt: '2026-12-01T10:00:00Z' },
      { id: 'fr_dev', name: 'Dev', colorToken: 'tangerine', createdAt: '2026-12-01T10:00:00Z' },
    );
    state.expenses.push(
      {
        id: 'exp_p1',
        type: 'friend_paid',
        title: 'Cab',
        category: 'travel',
        dateISO: '2026-12-12',
        totalAmount: 400,
        myShare: 0, // I wasn't there
        paidByFriendId: 'fr_rahul',
        splits: [{ friendId: 'fr_aman', amount: 200 }],
        createdAt: '2026-12-12T12:00:00Z',
      },
      {
        id: 'exp_p2',
        type: 'friend_paid',
        title: 'Snacks',
        category: 'snacks',
        dateISO: '2026-12-13',
        totalAmount: 400,
        myShare: 0,
        paidByFriendId: 'fr_aman',
        splits: [{ friendId: 'fr_dev', amount: 200 }],
        createdAt: '2026-12-13T12:00:00Z',
      },
    );

    expect(getMonthlySummary(state, '2026-12').myMonthlySpend).toBe(0);
    const circle = computeCircleSimplification(state);
    expect(circle.transfersBefore).toBe(2);
    expect(circle.transfersAfter).toBe(1);
    expect(circle.simplifiedTransfers[0]).toMatchObject({
      fromId: 'fr_dev',
      toId: 'fr_rahul',
      amount: 200,
      involvesMe: false,
    });
    expect(buildCirclePlanShareText(circle, '₹')).toContain('Dev → Rahul: ₹200');
  });
});
