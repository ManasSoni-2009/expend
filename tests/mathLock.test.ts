import { describe, expect, it } from 'vitest';
import { createEmptyState } from '../src/engine/defaults';
import { fromPaise, roundCurrency, splitEqually, toPaise } from '../src/engine/currency';
import {
  buildCircleRewriteSettlements,
  buildSettlementRecord,
  buildSimplifiedTransferSettlements,
  buildSmartOffsetSettlements,
  buildTransferSettlementRecord,
  buildWhatsAppSummaryNote,
  computeCircleSimplification,
  computeSmartOffsets,
  getFriendLedgers,
  getMonthlySummary,
} from '../src/engine/ledger';
import { assertLedgerInvariants, checkLedgerInvariants } from '../src/engine/mathInvariants';
import { convertAmountWithFx } from '../src/engine/fxService';
import { parseImportedJSON } from '../src/engine/storage';
import type { Expense, ExpenseCategory, TabAppState } from '../src/types/ledger';

const CATEGORIES: ExpenseCategory[] = [
  'food',
  'snacks',
  'outing',
  'travel',
  'shopping',
  'entertainment',
  'bills',
  'other',
];

function createSeededRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function randomInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function pickOne<T>(rng: () => number, list: readonly T[]): T {
  return list[Math.floor(rng() * list.length)];
}

describe('Locked Math Engine — Exact Shreyansh & Ayush Repros', () => {
  it('reconciles Shreyansh & Ayush post-settlement balances honestly with explicit prior math', () => {
    const state = createEmptyState();
    state.friends.push(
      { id: 'fr_shrey', name: 'Shreyansh', colorToken: 'cobalt', createdAt: '2026-12-01T10:00:00Z' },
      { id: 'fr_ayush', name: 'Ayush', colorToken: 'lavender', createdAt: '2026-12-01T10:01:00Z' },
    );

    // Ayush: +9.50 before full settle -44.50 -> carried -35.00; then Smoodh +10, Cab -18.75 -> -43.75
    state.expenses.push(
      {
        id: 'e_ayush_old',
        type: 'i_paid',
        title: 'Old lunch',
        category: 'food',
        dateISO: '2026-12-18',
        totalAmount: 19,
        myShare: 9.5,
        splits: [{ friendId: 'fr_ayush', amount: 9.5 }],
        createdAt: '2026-12-18T12:00:00Z',
      },
      {
        id: 'e_ayush_smoodh',
        type: 'i_paid',
        title: 'Smoodh',
        category: 'snacks',
        dateISO: '2026-12-20',
        totalAmount: 20,
        myShare: 10,
        splits: [{ friendId: 'fr_ayush', amount: 10 }],
        createdAt: '2026-12-20T12:00:00Z',
      },
      {
        id: 'e_ayush_cab',
        type: 'friend_paid',
        title: 'Cab',
        category: 'travel',
        dateISO: '2026-12-20',
        totalAmount: 37.5,
        myShare: 18.75,
        paidByFriendId: 'fr_ayush',
        splits: [],
        createdAt: '2026-12-20T18:00:00Z',
      },
    );
    state.settlements.push({
      id: 's_ayush_prev',
      friendId: 'fr_ayush',
      direction: 'friend_paid_me',
      amount: 44.5,
      dateISO: '2026-12-19',
      createdAt: '2026-12-19T12:00:00Z',
    });

    // Shreyansh: +9.50 before -44.50 settle -> -35.00; then Smoodh +10, Juice -20, Juice +20, Cap +18 -> -7
    state.expenses.push(
      {
        id: 'e_shrey_old',
        type: 'i_paid',
        title: 'Old lunch',
        category: 'food',
        dateISO: '2026-12-18',
        totalAmount: 19,
        myShare: 9.5,
        splits: [{ friendId: 'fr_shrey', amount: 9.5 }],
        createdAt: '2026-12-18T12:00:00Z',
      },
      {
        id: 'e_shrey_smoodh',
        type: 'i_paid',
        title: 'Smoodh',
        category: 'snacks',
        dateISO: '2026-12-20',
        totalAmount: 20,
        myShare: 10,
        splits: [{ friendId: 'fr_shrey', amount: 10 }],
        createdAt: '2026-12-20T10:00:00Z',
      },
      {
        id: 'e_shrey_j1',
        type: 'friend_paid',
        title: 'Juice',
        category: 'snacks',
        dateISO: '2026-12-20',
        totalAmount: 40,
        myShare: 20,
        paidByFriendId: 'fr_shrey',
        splits: [],
        createdAt: '2026-12-20T12:00:00Z',
      },
      {
        id: 'e_shrey_j2',
        type: 'i_paid',
        title: 'Juice',
        category: 'snacks',
        dateISO: '2026-12-20',
        totalAmount: 40,
        myShare: 20,
        splits: [{ friendId: 'fr_shrey', amount: 20 }],
        createdAt: '2026-12-20T14:00:00Z',
      },
      {
        id: 'e_shrey_cap',
        type: 'i_paid',
        title: 'Cap',
        category: 'shopping',
        dateISO: '2026-12-22',
        totalAmount: 36,
        myShare: 18,
        splits: [{ friendId: 'fr_shrey', amount: 18 }],
        createdAt: '2026-12-22T09:00:00Z',
      },
    );
    state.settlements.push({
      id: 's_shrey_prev',
      friendId: 'fr_shrey',
      direction: 'friend_paid_me',
      amount: 44.5,
      dateISO: '2026-12-19',
      createdAt: '2026-12-19T12:00:00Z',
    });

    assertLedgerInvariants(state, ['2026-12'], '2026-12-22');
    const ledgers = getFriendLedgers(state, '2026-12-22').ledgers;
    const ayush = ledgers.find((l) => l.friend.id === 'fr_ayush')!;
    const shrey = ledgers.find((l) => l.friend.id === 'fr_shrey')!;

    expect(ayush.netBalance).toBe(-43.75);
    expect(ayush.simplification.carriedFromPrevSettlement).toBe(-35);
    expect(ayush.simplification.priorBeforeLastSettlement).toBe(9.5);
    expect(ayush.simplification.lastSettlementDelta).toBe(-44.5);
    expect(ayush.simplification.grossOwedToMe).toBe(10);
    expect(ayush.simplification.grossIOwe).toBe(18.75);
    expect(ayush.simplification.mutualOffset).toBe(10);

    const ayushWa = buildWhatsAppSummaryNote(ayush, '₹');
    expect(ayushWa).toContain('Prior balance carried: −₹35');
    expect(ayushWa).toContain('(+₹9.50 before −₹44.50 settled)');
    expect(ayushWa).toContain('Total: +₹10 vs −₹53.75');
    expect(ayushWa).toContain('*Net: You owe Ayush ₹43.75*');

    expect(shrey.netBalance).toBe(-7);
    expect(shrey.simplification.carriedFromPrevSettlement).toBe(-35);
    expect(shrey.simplification.grossOwedToMe).toBe(48);
    expect(shrey.simplification.grossIOwe).toBe(20);
    expect(shrey.simplification.mutualOffset).toBe(48); // min(48, 35+20=55)

    const shreyWa = buildWhatsAppSummaryNote(shrey, '₹');
    expect(shreyWa).toContain('Prior balance carried: −₹35');
    expect(shreyWa).toContain('Total: +₹48 vs −₹55');
    expect(shreyWa).toContain('*Net: You owe Shreyansh ₹7*');
  });

  it('atomically settles a simplified relay transfer (Ayush->You ₹44.50 via Shreyansh) without corrupting 1-on-1 ledgers', () => {
    const state = createEmptyState();
    state.friends.push(
      { id: 'fr_ayush', name: 'Ayush', colorToken: 'lavender', createdAt: '2026-12-01T10:00:00Z' },
      { id: 'fr_shrey', name: 'Shreyansh', colorToken: 'cobalt', createdAt: '2026-12-01T10:05:00Z' },
    );
    // Ayush owes You ₹9.50, You owe Shreyansh ₹35, Ayush owes Shreyansh ₹35
    state.expenses.push(
      {
        id: 'e1',
        type: 'i_paid',
        title: 'Snacks',
        category: 'snacks',
        dateISO: '2026-12-18',
        totalAmount: 19,
        myShare: 9.5,
        splits: [{ friendId: 'fr_ayush', amount: 9.5 }],
        createdAt: '2026-12-18T10:00:00Z',
      },
      {
        id: 'e2',
        type: 'friend_paid',
        title: 'Dinner',
        category: 'food',
        dateISO: '2026-12-18',
        totalAmount: 105,
        myShare: 35,
        paidByFriendId: 'fr_shrey',
        splits: [{ friendId: 'fr_ayush', amount: 35 }],
        createdAt: '2026-12-18T20:00:00Z',
      },
    );

    const beforeMonthly = getMonthlySummary(state, '2026-12').myMonthlySpend;
    const beforePlan = computeCircleSimplification(state);
    // Net positions: Ayush -44.50, Me -25.50, Shreyansh +70.00 -> Ayush->Shreyansh 44.50, Me->Shreyansh 25.50
    expect(beforePlan.transfersAfter).toBe(2);
    assertLedgerInvariants(state, ['2026-12'], '2026-12-22');

    // Now flip so Ayush owes You +44.50 via relay: add I paid Shreyansh 70 -> Ayush->You 44.50!
    state.expenses.push({
      id: 'e3',
      type: 'i_paid',
      title: 'Tickets',
      category: 'entertainment',
      dateISO: '2026-12-19',
      totalAmount: 70,
      myShare: 0,
      splits: [{ friendId: 'fr_shrey', amount: 70 }],
      createdAt: '2026-12-19T12:00:00Z',
    });

    const relayPlan = computeCircleSimplification(state);
    expect(relayPlan.simplifiedTransfers).toHaveLength(1);
    expect(relayPlan.simplifiedTransfers[0]).toMatchObject({
      fromId: 'fr_ayush',
      toId: 'me',
      amount: 44.5,
    });

    const atomicRecords = buildSimplifiedTransferSettlements(
      state,
      'fr_ayush',
      'me',
      44.5,
      '2026-12-20',
    );
    expect(atomicRecords.length).toBeGreaterThanOrEqual(2);
    const groupIds = new Set(atomicRecords.map((r) => r.offsetGroupId));
    expect(groupIds.size).toBe(1);
    state.settlements.push(...atomicRecords);

    // Every single 1-on-1 ledger AND circle edge AND peer edge hits EXACTLY 0!
    const afterMonthly = getMonthlySummary(state, '2026-12').myMonthlySpend;
    expect(afterMonthly).toBe(beforeMonthly);
    const afterFriends = getFriendLedgers(state, '2026-12-22');
    expect(afterFriends.totalToPay).toBe(0);
    expect(afterFriends.totalToCollect).toBe(0);
    expect(computeCircleSimplification(state).rawEdges).toHaveLength(0);
    assertLedgerInvariants(state, ['2026-12'], '2026-12-22');

    // Removing the shared offsetGroupId restores exact pre-settlement state
    const gid = atomicRecords[0].offsetGroupId!;
    state.settlements = state.settlements.filter((s) => s.offsetGroupId !== gid);
    expect(computeCircleSimplification(state).simplifiedTransfers[0]?.amount).toBe(44.5);
    assertLedgerInvariants(state, ['2026-12'], '2026-12-22');
  });

  it('normalizes malformed numeric strings and missing splits on JSON import', () => {
    const raw = JSON.stringify({
      friends: [{ id: 'fr_1', name: '  Alex ', colorToken: 'sage' }],
      expenses: [
        {
          id: 'e_bad',
          type: 'solo',
          title: 'Tea',
          category: 'snacks',
          dateISO: '2026-12-20',
          totalAmount: '45.50',
          myShare: '45.50',
        },
        {
          id: 'e_nan',
          type: 'solo',
          title: 'Corrupt',
          category: 'other',
          dateISO: '2026-12-20',
          totalAmount: 'oops',
          myShare: -10,
        },
      ],
      settlements: [{ id: 's_1', friendId: 'fr_1', direction: 'i_paid_friend', amount: '-5', dateISO: '2026-12-21' }],
      settings: { themeId: 'monochrome-ink', mode: 'dark', currency: '₹', monthlyBudget: null },
      isSampleData: false,
      sampleBannerDismissed: true,
    });
    const imported = parseImportedJSON(raw);
    expect(imported).not.toBeNull();
    expect(imported!.friends[0].name).toBe('Alex');
    expect(imported!.expenses[0].totalAmount).toBe(45.5);
    expect(imported!.expenses[0].splits).toEqual([]);
    expect(imported!.expenses[1].totalAmount).toBe(0);
    expect(imported!.expenses[1].myShare).toBe(0);
    expect(imported!.settlements[0].amount).toBe(0);
    assertLedgerInvariants(imported!, ['2026-12'], '2026-12-22');
  });

  it('solves exact minimum zero-sum subset partition (Pass 2.5): [-5,-3,-2,+5,+5] -> 3 transfers', () => {
    const state = createEmptyState();
    // 5 non-zero participants: A owes 5, B owes 3, C owes 2, D gets 5, E gets 5
    // Subsets {A, D} -> 1 transfer, {B, C, E} -> 2 transfers = 3 total (not greedy 4!)
    state.friends.push(
      { id: 'f_b', name: 'B', colorToken: 'sage', createdAt: '2026-12-01T00:00:00Z' },
      { id: 'f_c', name: 'C', colorToken: 'cobalt', createdAt: '2026-12-01T00:00:00Z' },
      { id: 'f_d', name: 'D', colorToken: 'lavender', createdAt: '2026-12-01T00:00:00Z' },
      { id: 'f_e', name: 'E', colorToken: 'tangerine', createdAt: '2026-12-01T00:00:00Z' },
    );
    // Construct debts so A(me)=-5, B=-3, C=-2, D=+5, E=+5 in ONE connected component:
    state.expenses.push(
      {
        id: 'p1',
        type: 'friend_paid',
        title: 'Stay',
        category: 'travel',
        dateISO: '2026-12-10',
        totalAmount: 10,
        myShare: 5,
        paidByFriendId: 'f_d',
        splits: [{ friendId: 'f_b', amount: 1 }],
        createdAt: '2026-12-10T10:00:00Z',
      },
      {
        id: 'p2',
        type: 'friend_paid',
        title: 'Food',
        category: 'food',
        dateISO: '2026-12-10',
        totalAmount: 5,
        myShare: 0,
        paidByFriendId: 'f_e',
        splits: [
          { friendId: 'f_b', amount: 2 },
          { friendId: 'f_c', amount: 2 },
          { friendId: 'f_d', amount: 1 },
        ],
        createdAt: '2026-12-10T12:00:00Z',
      },
    );
    const plan = computeCircleSimplification(state);
    expect(plan.transfersAfter).toBe(3);
    assertLedgerInvariants(state, ['2026-12'], '2026-12-22');
  });

  it('holds ALL 17 math invariants across 1,500 seeded complex v2 multi-party mutations (fuzz lock)', () => {
    const rng = createSeededRng(20261226);
    const state: TabAppState = createEmptyState();
    const groupIds = ['g_goa', 'g_flat'];
    state.groups = [
      {
        id: 'g_goa',
        name: 'Goa',
        kind: 'trip',
        colorToken: 'tangerine',
        memberIds: ['fr_0', 'fr_1', 'fr_2'],
        simplifyDebts: true,
        createdAt: '2026-10-01T00:00:00Z',
      },
      {
        id: 'g_flat',
        name: 'Flat',
        kind: 'home',
        colorToken: 'cobalt',
        memberIds: ['fr_2', 'fr_3', 'fr_4'],
        simplifyDebts: true,
        createdAt: '2026-10-01T00:00:00Z',
      },
    ];
    const names = ['Shreyansh', 'Ayush', 'Rahul', 'Aman', 'Dev', 'Karan'];
    const friendIds = names.map((name, idx) => {
      const id = `fr_${idx}`;
      state.friends.push({
        id,
        name,
        colorToken: 'sage',
        createdAt: `2026-10-01T0${idx}:00:00Z`,
      });
      return id;
    });

    const months = ['2026-10', '2026-11', '2026-12'];
    const tzOffsets = ['Z', '+05:30', '-08:00', '+02:00'];
    const randomDate = () => {
      const m = pickOne(rng, months);
      const d = String(randomInt(rng, 1, 28)).padStart(2, '0');
      return `${m}-${d}`;
    };
    const randomCreatedAt = (dateISO: string) => {
      const hh = String(randomInt(rng, 0, 23)).padStart(2, '0');
      const mm = String(randomInt(rng, 0, 59)).padStart(2, '0');
      const ss = String(randomInt(rng, 0, 59)).padStart(2, '0');
      return `${dateISO}T${hh}:${mm}:${ss}${pickOne(rng, tzOffsets)}`;
    };
    const trickyAmounts = [0.01, 0.99, 1, 10, 33.33, 100, 140, 266.67, 500, 999.99, 1234.56];

    for (let step = 0; step < 1500; step += 1) {
      const op = rng();
      const dateISO = randomDate();
      const pickGroupId = () => (rng() < 0.4 ? null : pickOne(rng, groupIds));

      if (op < 0.14) {
        // Solo expense (with optional FX snapshot & group)
        const hasFx = rng() < 0.25;
        const origUsd = roundCurrency(randomInt(rng, 100, 50000) / 100);
        const fx = {
          fromCurrency: 'USD',
          toCurrency: 'INR',
          rateMicro: 84_000_000,
          capturedAt: `${dateISO}T10:00:00Z`,
          source: 'manual' as const,
        };
        const amt = hasFx
          ? convertAmountWithFx(origUsd, fx)
          : rng() < 0.35
            ? pickOne(rng, trickyAmounts)
            : roundCurrency(randomInt(rng, 1, 150000) / 100);
        state.expenses.push({
          id: `exp_${step}`,
          type: 'solo',
          title: `Solo ${step}`,
          category: pickOne(rng, CATEGORIES),
          dateISO,
          totalAmount: amt,
          myShare: amt,
          splits: [],
          groupId: pickGroupId(),
          ...(hasFx
            ? {
                originalCurrency: 'USD',
                originalTotalAmount: origUsd,
                fxRate: fx,
              }
            : {}),
          createdAt: randomCreatedAt(dateISO),
        });
      } else if (op < 0.24) {
        // Multi-payer expense (2 payers, exact integer minor-unit splits)
        const picked = [...friendIds].sort(() => rng() - 0.5).slice(0, randomInt(rng, 2, 4));
        const totalPaise = randomInt(rng, 500, 180000);
        const p1Paise = randomInt(rng, 100, totalPaise - 100);
        const p2Paise = totalPaise - p1Paise;
        const shares = splitEqually(fromPaise(totalPaise), picked.length + 1);
        state.expenses.push({
          id: `exp_${step}`,
          type: 'i_paid',
          title: `MP ${step}`,
          category: pickOne(rng, CATEGORIES),
          dateISO,
          totalAmount: fromPaise(totalPaise),
          myShare: shares[0],
          payers: [
            { participantId: 'me', amount: fromPaise(p1Paise) },
            { participantId: picked[0], amount: fromPaise(p2Paise) },
          ],
          splits: picked.map((fid, idx) => ({ friendId: fid, amount: shares[idx + 1] })),
          groupId: pickGroupId(),
          createdAt: randomCreatedAt(dateISO),
        });
      } else if (op < 0.38) {
        // i_paid (equal or custom, with/without me, occasional orphan friendId)
        const count = randomInt(rng, 1, 4);
        const picked = [...friendIds].sort(() => rng() - 0.5).slice(0, count);
        const includeMe = rng() > 0.2;
        const total =
          rng() < 0.35 ? pickOne(rng, trickyAmounts) : roundCurrency(randomInt(rng, 50, 200000) / 100);
        const shares = splitEqually(total, picked.length + (includeMe ? 1 : 0));
        const myShare = includeMe ? shares[0] : 0;
        const start = includeMe ? 1 : 0;
        const splits = picked.map((fid, idx) => ({
          friendId: fid,
          amount: shares[start + idx],
        }));
        if (rng() < 0.05) {
          splits.push({ friendId: 'fr_deleted_ghost', amount: 12.34 });
        }
        state.expenses.push({
          id: `exp_${step}`,
          type: 'i_paid',
          title: `IPaid ${step}`,
          category: pickOne(rng, CATEGORIES),
          dateISO,
          totalAmount: total,
          myShare,
          splits,
          createdAt: randomCreatedAt(dateISO),
        });
      } else if (op < 0.6) {
        // friend_paid (exact or multi-party with peer debts)
        const payer = pickOne(rng, friendIds);
        const others = friendIds.filter((f) => f !== payer).sort(() => rng() - 0.5);
        const coCount = rng() < 0.45 ? 0 : randomInt(rng, 1, 3);
        const coFriends = others.slice(0, coCount);
        const includeMe = coCount === 0 ? true : rng() > 0.2;
        const total =
          rng() < 0.35 ? pickOne(rng, trickyAmounts) : roundCurrency(randomInt(rng, 50, 200000) / 100);
        const shares = splitEqually(total, 1 + coFriends.length + (includeMe ? 1 : 0));
        const myShare = includeMe ? (coFriends.length === 0 ? shares[1] : shares[1]) : 0;
        const coStart = includeMe ? 2 : 1;
        const splits = coFriends.map((fid, idx) => ({
          friendId: fid,
          amount: shares[coStart + idx],
        }));
        state.expenses.push({
          id: `exp_${step}`,
          type: 'friend_paid',
          title: `FP ${step}`,
          category: pickOne(rng, CATEGORIES),
          dateISO,
          totalAmount: total,
          myShare,
          paidByFriendId: payer,
          splits,
          createdAt: randomCreatedAt(dateISO),
        });
      } else if (op < 0.72) {
        // Full or partial settlement on a live friend
        const friendData = getFriendLedgers(state, '2026-12-22');
        const active = friendData.pendingList;
        if (active.length > 0) {
          const target = pickOne(rng, active);
          const absP = toPaise(Math.abs(target.netBalance));
          const isPartial = rng() < 0.5 && absP > 1;
          const partialAmt = isPartial ? fromPaise(randomInt(rng, 1, absP - 1)) : undefined;
          const rec = buildSettlementRecord(
            target.friend.id,
            target.netBalance,
            partialAmt,
            dateISO,
            isPartial ? 'Partial settlement' : undefined,
          );
          if (rec) state.settlements.push(rec);
        }
      } else if (op < 0.78) {
        // Smart offset relay
        const beforeSpend = months.map((m) => getMonthlySummary(state, m).myMonthlySpend);
        const fd = getFriendLedgers(state, '2026-12-22');
        const plan = computeSmartOffsets(fd.toPayList, fd.toCollectList);
        if (plan.suggestions.length > 0) {
          const sw = pickOne(rng, plan.suggestions);
          const pair = buildSmartOffsetSettlements(
            sw.collectFrom.friend.id,
            sw.collectFrom.friend.name,
            sw.payTo.friend.id,
            sw.payTo.friend.name,
            sw.amount,
            dateISO,
          );
          if (pair) {
            state.settlements.push(...pair);
            const afterSpend = months.map((m) => getMonthlySummary(state, m).myMonthlySpend);
            expect(afterSpend).toEqual(beforeSpend);
          }
        }
      } else if (op < 0.85) {
        // Circle rewrite or atomic simplified transfer settlement
        const beforeSpend = months.map((m) => getMonthlySummary(state, m).myMonthlySpend);
        const plan = computeCircleSimplification(state);
        if (plan.simplifiedTransfers.length > 0) {
          if (rng() < 0.5 && plan.paymentsSaved > 0) {
            const rewrites = buildCircleRewriteSettlements(
              plan.rawEdges,
              plan.simplifiedTransfers,
              dateISO,
            );
            state.settlements.push(...rewrites);
          } else {
            const tr = pickOne(rng, plan.simplifiedTransfers);
            const recs = buildSimplifiedTransferSettlements(
              state,
              tr.fromId,
              tr.toId,
              tr.amount,
              dateISO,
            );
            state.settlements.push(...recs);
          }
          const afterSpend = months.map((m) => getMonthlySummary(state, m).myMonthlySpend);
          expect(afterSpend).toEqual(beforeSpend);
        }
      } else if (op < 0.9) {
        // Direct peer settlement
        const plan = computeCircleSimplification(state);
        if (plan.rawEdges.length > 0) {
          const edge = pickOne(rng, plan.rawEdges);
          const amt = fromPaise(randomInt(rng, 1, toPaise(edge.amount)));
          const rec = buildTransferSettlementRecord(edge.fromId, edge.toId, amt, dateISO);
          if (rec) state.settlements.push(rec);
        }
      } else if (op < 0.95 && state.expenses.length > 0) {
        // Soft-delete, restore, or backdate an earlier expense
        const idx = randomInt(rng, 0, state.expenses.length - 1);
        const exp: Expense = state.expenses[idx];
        const roll = rng();
        if (roll < 0.35) {
          state.expenses[idx] = { ...exp, deletedAt: exp.deletedAt ? null : `${dateISO}T23:59:00Z` };
        } else if (roll < 0.65) {
          state.expenses.splice(idx, 1);
        } else {
          state.expenses[idx] = { ...exp, dateISO: randomDate() };
        }
      } else if (state.settlements.length > 0) {
        // Undo/delete a settlement (including linked offsetGroupId groups)
        const target = pickOne(rng, state.settlements);
        state.settlements = state.settlements.filter(
          (s) =>
            s.id !== target.id && (!target.offsetGroupId || s.offsetGroupId !== target.offsetGroupId),
        );
      }

      const violations = checkLedgerInvariants(state, months, '2026-12-22');
      if (violations.length > 0) {
        throw new Error(
          `Invariant failed at fuzz step ${step} (op=${op.toFixed(3)}):\n${violations
            .map((v) => `- [${v.code}] ${v.message}`)
            .join('\n')}`,
        );
      }
    }
  }, 45000);
});
