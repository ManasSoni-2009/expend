import { describe, expect, it } from 'vitest';
import { buildRhythmSeries } from '../src/engine/ledger';
import { countActiveFilters, EMPTY_FILTERS } from '../src/components/FilterSheet';
import type { Expense } from '../src/types/ledger';

function makeExpense(overrides: Partial<Expense> & Pick<Expense, 'id' | 'dateISO' | 'myShare'>): Expense {
  return {
    title: overrides.title ?? 'Item',
    category: overrides.category ?? 'food',
    type: overrides.type ?? 'solo',
    totalAmount: overrides.totalAmount ?? overrides.myShare,
    splits: overrides.splits ?? [],
    createdAt: overrides.createdAt ?? `${overrides.dateISO}T10:00:00.000Z`,
    ...overrides,
  };
}

describe('buildRhythmSeries (v2.3.0)', () => {
  it('crosses the month boundary for trailing 7D in the current month', () => {
    const expenses = [
      makeExpense({ id: 'e1', dateISO: '2026-12-28', myShare: 120.5 }),
      makeExpense({ id: 'e2', dateISO: '2026-12-26', myShare: 999 }), // outside trailing 7D
      makeExpense({ id: 'e3', dateISO: '2027-01-01', myShare: 200.25 }),
      makeExpense({ id: 'e4', dateISO: '2027-01-02', myShare: 79.25 }),
      makeExpense({ id: 'e5', dateISO: '2027-01-02', myShare: 500, deletedAt: '2027-01-02T12:00:00Z' }),
    ];

    const res = buildRhythmSeries({
      expenses,
      selectedMonth: '2027-01',
      rhythmWindow: '7d',
      todayISO: '2027-01-02',
    });

    expect(res.bucketedWeekly).toBe(false);
    expect(res.points).toHaveLength(7);
    expect(res.points[0]?.dateISO).toBe('2026-12-27');
    expect(res.points[6]?.dateISO).toBe('2027-01-02');
    expect(res.expenseCount).toBe(3);
    expect(res.totalSpend).toBe(400);
    expect(res.avgPerDay).toBeCloseTo(400 / 7, 2);
    expect(res.rangeLabel).toContain('Dec 27');
    expect(res.rangeLabel).toContain('Jan 2');
  });

  it('anchors past-month 7D to the latest spend day and clamps to the month bounds', () => {
    const expenses = [
      makeExpense({ id: 'p1', dateISO: '2026-12-03', myShare: 150 }),
      makeExpense({ id: 'p2', dateISO: '2026-12-02', myShare: 50 }),
    ];

    const clamped = buildRhythmSeries({
      expenses,
      selectedMonth: '2026-12',
      rhythmWindow: '7d',
      todayISO: '2027-01-02',
    });
    expect(clamped.points[0]?.dateISO).toBe('2026-12-01');
    expect(clamped.points[6]?.dateISO).toBe('2026-12-07');
    expect(clamped.totalSpend).toBe(200);
    expect(clamped.expenseCount).toBe(2);

    const empty = buildRhythmSeries({
      expenses: [],
      selectedMonth: '2026-10',
      rhythmWindow: '7d',
      todayISO: '2027-01-02',
    });
    expect(empty.points[0]?.dateISO).toBe('2026-10-01');
    expect(empty.points[6]?.dateISO).toBe('2026-10-07');
    expect(empty.totalSpend).toBe(0);
    expect(empty.expenseCount).toBe(0);
  });

  it('handles leap-year and non-leap-year Month windows accurately', () => {
    const leap = buildRhythmSeries({
      expenses: [makeExpense({ id: 'l1', dateISO: '2024-02-29', myShare: 420 })],
      selectedMonth: '2024-02',
      rhythmWindow: 'month',
      todayISO: '2027-01-02',
    });
    expect(leap.points).toHaveLength(29);
    expect(leap.points[28]?.dateISO).toBe('2024-02-29');
    expect(leap.totalSpend).toBe(420);
    expect(leap.rangeLabel).toBe('February 2024');

    const nonLeap = buildRhythmSeries({
      expenses: [],
      selectedMonth: '2027-02',
      rhythmWindow: 'month',
      todayISO: '2027-01-02',
    });
    expect(nonLeap.points).toHaveLength(28);
  });

  it('supports custom date ranges, auto-swaps inverted dates, and buckets weekly over 62 days', () => {
    const expenses = [
      makeExpense({ id: 'c1', dateISO: '2026-12-10', myShare: 100 }),
      makeExpense({ id: 'c2', dateISO: '2026-12-15', myShare: 250 }),
      makeExpense({ id: 'c3', dateISO: '2026-11-01', myShare: 500 }),
    ];

    const swapped = buildRhythmSeries({
      expenses,
      selectedMonth: '2027-01',
      rhythmWindow: '7d',
      dateFrom: '2026-12-16',
      dateTo: '2026-12-10',
      todayISO: '2027-01-02',
    });
    expect(swapped.bucketedWeekly).toBe(false);
    expect(swapped.points).toHaveLength(7);
    expect(swapped.points[0]?.dateISO).toBe('2026-12-10');
    expect(swapped.points[6]?.dateISO).toBe('2026-12-16');
    expect(swapped.totalSpend).toBe(350);
    expect(swapped.expenseCount).toBe(2);

    const longSpan = buildRhythmSeries({
      expenses,
      selectedMonth: '2027-01',
      rhythmWindow: 'month',
      dateFrom: '2026-10-01',
      dateTo: '2026-12-31',
      todayISO: '2027-01-02',
    });
    expect(longSpan.bucketedWeekly).toBe(true);
    expect(longSpan.points.length).toBeGreaterThan(10);
    expect(longSpan.totalSpend).toBe(850);
    expect(longSpan.expenseCount).toBe(3);
  });
});

describe('countActiveFilters (v2.3.0)', () => {
  it('counts categoryFilter alongside all ledger filter facets', () => {
    expect(countActiveFilters(EMPTY_FILTERS, 'all')).toBe(0);
    expect(countActiveFilters(EMPTY_FILTERS, 'food')).toBe(1);
    expect(
      countActiveFilters(
        {
          friendId: 'f1',
          groupId: 'direct',
          type: 'i_paid',
          dateFrom: '2026-12-01',
          dateTo: '',
          sortBy: 'highest',
        },
        'travel',
      ),
    ).toBe(6);
  });
});
