import { describe, expect, it } from 'vitest';
import { solveSplit, buildAutoBalancedInputs } from '../src/engine/splitEngine';
import { expandExpenseToPairwiseCredits } from '../src/engine/multiPayer';
import { convertAmountWithFx, makeManualFx } from '../src/engine/fxService';
import { getCurrencyMeta, toMinorUnits, fromMinorUnits } from '../src/engine/currencies';
import { getCrossGroupBreakdownForFriend, getGroupSummaries } from '../src/engine/groups';
import {
  buildCircleInviteUrl,
  parseCircleInviteUrl,
  toFirestoreFields,
  fromFirestoreFields,
  mergeRemoteCircleRecords,
} from '../src/engine/circleSync';
import { assertLedgerInvariants } from '../src/engine/mathInvariants';
import { getFriendLedgers, computeCircleSimplification, getMonthlySummary } from '../src/engine/ledger';
import type { Expense, TabAppState } from '../src/types/ledger';

describe('v2.1–v2.3 Split Modes, Multi-Payer, FX, Groups & Firestore Codec', () => {
  it('solves all 5 split modes in exact integer minor units with zero lost paise', () => {
    const ids = ['me', 'a', 'b'];

    const eq = solveSplit(100, ids, 'equal');
    expect(eq.valid).toBe(true);
    expect(eq.sharesPaise.me + eq.sharesPaise.a + eq.sharesPaise.b).toBe(10000);

    const pct = solveSplit(1000, ids, 'percent', [
      { participantId: 'me', value: 33.33 },
      { participantId: 'a', value: 33.33 },
      { participantId: 'b', value: 33.34 },
    ]);
    expect(pct.valid).toBe(true);
    expect(pct.sharesPaise.me + pct.sharesPaise.a + pct.sharesPaise.b).toBe(100000);

    const shares = solveSplit(1000, ids, 'shares', [
      { participantId: 'me', value: 2 },
      { participantId: 'a', value: 1 },
      { participantId: 'b', value: 1 },
    ]);
    expect(shares.valid).toBe(true);
    expect(shares.shares.me).toBe(500);
    expect(shares.shares.a).toBe(250);
    expect(shares.shares.b).toBe(250);

    const adj = solveSplit(1000, ids, 'adjustment', [
      { participantId: 'me', value: -100 },
      { participantId: 'a', value: 100 },
      { participantId: 'b', value: 0 },
    ]);
    expect(adj.valid).toBe(true);
    expect(adj.sharesPaise.me + adj.sharesPaise.a + adj.sharesPaise.b).toBe(100000);

    const balanced = buildAutoBalancedInputs(500, ids, 'percent', [
      { participantId: 'me', value: 40 },
      { participantId: 'a', value: 35 },
      { participantId: 'b', value: 10 },
    ]);
    expect(balanced.reduce((acc, i) => acc + i.value, 0)).toBe(100);
  });

  it('handles multi-payer expenses with zero circular edges and 1-on-1 <-> Circle parity', () => {
    const exp: Expense = {
      id: 'mp1',
      type: 'i_paid',
      title: 'Team Dinner',
      category: 'food',
      dateISO: '2026-12-20',
      totalAmount: 6000,
      myShare: 1500,
      payers: [
        { participantId: 'me', amount: 4000 },
        { participantId: 'r', amount: 2000 },
      ],
      splits: [
        { friendId: 'r', amount: 1500 },
        { friendId: 'a', amount: 3000 },
      ],
      createdAt: '2026-12-20T21:00:00Z',
    };
    const valid = new Set(['r', 'a']);
    const credits = expandExpenseToPairwiseCredits(exp, valid);
    // Me net +2500, Rahul net +500, Aman net -3000 -> Aman owes Me 2500 & Rahul 500
    expect(credits).toHaveLength(2);
    expect(credits.find((c) => c.creditorId === 'me' && c.debtorId === 'a')?.amountPaise).toBe(250000);
    expect(credits.find((c) => c.creditorId === 'r' && c.debtorId === 'a')?.amountPaise).toBe(50000);

    const state: TabAppState = {
      schemaVersion: 2,
      friends: [
        { id: 'r', name: 'Rahul', colorToken: 'sage', createdAt: '2026-12-01T00:00:00Z' },
        { id: 'a', name: 'Aman', colorToken: 'cobalt', createdAt: '2026-12-01T00:00:00Z' },
      ],
      expenses: [exp],
      settlements: [],
      groups: [],
      settings: { themeId: 'monochrome-ink', mode: 'dark', currency: '₹', baseCurrencyCode: 'INR', monthlyBudget: null },
      isSampleData: false,
      sampleBannerDismissed: true,
    };
    const summary = getMonthlySummary(state, '2026-12');
    expect(summary.myMonthlySpend).toBe(1500);
    expect(summary.outOfPocketCash).toBe(4000);
    expect(getFriendLedgers(state).ledgers.find((l) => l.friend.id === 'a')?.netBalance).toBe(2500);
    expect(computeCircleSimplification(state).rawEdges).toHaveLength(2);
    assertLedgerInvariants(state, ['2026-12']);
  });

  it('converts 0-decimal (JPY), 2-decimal (INR/EUR), and 3-decimal (KWD) currencies accurately', () => {
    expect(getCurrencyMeta('JPY').decimals).toBe(0);
    expect(getCurrencyMeta('KWD').decimals).toBe(3);
    expect(fromMinorUnits(toMinorUnits(1234.567, 3), 3)).toBe(1234.567);

    const fxEurInr = makeManualFx('EUR', 'INR', 91.4);
    expect(convertAmountWithFx(60, fxEurInr)).toBe(5484);

    const fxJpyInr = makeManualFx('JPY', 'INR', 0.56);
    expect(convertAmountWithFx(1000, fxJpyInr)).toBe(560);
  });

  it('maintains exact cross-group rollup parity (Invariant #17)', () => {
    const state: TabAppState = {
      schemaVersion: 2,
      friends: [
        { id: 'r', name: 'Rahul', colorToken: 'sage', createdAt: '2026-12-01T00:00:00Z' },
        { id: 'a', name: 'Aman', colorToken: 'cobalt', createdAt: '2026-12-01T00:00:00Z' },
      ],
      groups: [
        {
          id: 'g_goa',
          name: 'Goa Trip',
          kind: 'trip',
          colorToken: 'tangerine',
          memberIds: ['r', 'a'],
          simplifyDebts: true,
          createdAt: '2026-12-01T00:00:00Z',
        },
        {
          id: 'g_flat',
          name: 'Flatmates',
          kind: 'home',
          colorToken: 'cobalt',
          memberIds: ['r'],
          simplifyDebts: true,
          createdAt: '2026-12-01T00:00:00Z',
        },
      ],
      expenses: [
        {
          id: 'e1',
          type: 'friend_paid',
          title: 'Hotel',
          category: 'travel',
          dateISO: '2026-12-05',
          totalAmount: 4000,
          myShare: 2000,
          paidByFriendId: 'r',
          splits: [],
          groupId: 'g_goa',
          createdAt: '2026-12-05T10:00:00Z',
        },
        {
          id: 'e2',
          type: 'i_paid',
          title: 'Wi-Fi',
          category: 'bills',
          dateISO: '2026-12-06',
          totalAmount: 1600,
          myShare: 800,
          splits: [{ friendId: 'r', amount: 800 }],
          groupId: 'g_flat',
          createdAt: '2026-12-06T10:00:00Z',
        },
        {
          id: 'e3',
          type: 'i_paid',
          title: 'Chai',
          category: 'snacks',
          dateISO: '2026-12-07',
          totalAmount: 1000,
          myShare: 500,
          splits: [{ friendId: 'r', amount: 500 }],
          groupId: null,
          createdAt: '2026-12-07T10:00:00Z',
        },
      ],
      settlements: [],
      settings: { themeId: 'monochrome-ink', mode: 'dark', currency: '₹', baseCurrencyCode: 'INR', monthlyBudget: null },
      isSampleData: false,
      sampleBannerDismissed: true,
    };

    const summaries = getGroupSummaries(state);
    expect(summaries).toHaveLength(2);
    const rollup = getCrossGroupBreakdownForFriend(state, 'r');
    expect(rollup).toHaveLength(3);
    const sum = rollup.reduce((acc, e) => acc + e.netBalance, 0);
    expect(sum).toBe(-700); // -2000 + 800 + 500
    assertLedgerInvariants(state, ['2026-12']);
  });

  it('roundtrips Firestore REST codec values and merges newer remote revisions safely', () => {
    const sample = { title: 'Cab', amount: 245.5, count: 3, active: true, tags: ['goa', 2], note: null };
    const decoded = fromFirestoreFields(toFirestoreFields(sample));
    expect(decoded).toEqual(sample);

    const local: TabAppState = {
      schemaVersion: 2,
      friends: [],
      groups: [],
      settlements: [],
      expenses: [
        {
          id: 'e1',
          type: 'solo',
          title: 'Old Cab',
          category: 'travel',
          dateISO: '2026-12-10',
          totalAmount: 200,
          myShare: 200,
          splits: [],
          revision: 1,
          updatedAt: '2026-12-10T10:00:00Z',
          createdAt: '2026-12-10T10:00:00Z',
        },
      ],
      settings: { themeId: 'monochrome-ink', mode: 'dark', currency: '₹', baseCurrencyCode: 'INR', monthlyBudget: null },
      isSampleData: false,
      sampleBannerDismissed: true,
    };
    const merged = mergeRemoteCircleRecords(
      local,
      'g1',
      [{ ...local.expenses[0], title: 'New Cab', totalAmount: 260, myShare: 260, revision: 2, updatedAt: '2026-12-10T12:00:00Z' }],
      [],
      [],
    );
    expect(merged.expenses[0].title).toBe('New Cab');
    expect(merged.expenses[0].revision).toBe(2);
    expect(merged.expenses[0].groupId).toBe('g1');
  });

  it('roundtrips live circle invite URLs with metadata slots and hash secret safely', () => {
    const url = buildCircleInviteUrl('cir_goa_1', 'deadbeef0123456789abcdef01234567', {
      groupName: 'Goa Trip 2026',
      slots: [
        { id: 'fr_rahul', name: 'Rahul' },
        { id: 'fr_aman', name: 'Aman' },
      ],
    });
    expect(url).toContain('https://expend-ef2a8.web.app/j.html?c=cir_goa_1#');
    const parsed = parseCircleInviteUrl(url);
    expect(parsed).not.toBeNull();
    expect(parsed?.circleId).toBe('cir_goa_1');
    expect(parsed?.inviteCode).toBe('deadbeef0123456789abcdef01234567');
    expect(parsed?.groupName).toBe('Goa Trip 2026');
    expect(parsed?.slots).toEqual([
      { id: 'fr_rahul', name: 'Rahul' },
      { id: 'fr_aman', name: 'Aman' },
    ]);
  });
});
