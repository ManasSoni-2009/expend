import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeftRight, Receipt, Search, SlidersHorizontal, X } from 'lucide-react';
import type {
  CurrencySymbol,
  Expense,
  ExpenseCategory,
  ExpenseGroup,
  Friend,
  MonthlySummary,
  Settlement,
  SettlementDirection,
} from '../types/ledger';
import {
  countActiveFilters,
  EMPTY_FILTERS,
  FilterSheet,
  type LedgerFilters,
} from './FilterSheet';
import {
  SECTION_STAGGER_CONTAINER,
  SECTION_STAGGER_ITEM,
  SPRING_EXPRESSIVE,
  SPRING_SNAPPY,
} from '../design/motion';
import { getGroupedCardRadiusClass } from '../design/tokens';
import {
  buildRhythmSeries,
  compareEventsNewestFirst,
  formatMonthLabel,
  formatRelativeDateLabel,
} from '../engine/ledger';
import { formatCurrency } from '../engine/currency';
import { CategoryBadge, getCategoryMeta } from './CategoryBadge';
import { AnimatedAmount } from './AnimatedAmount';
import { SegmentedPill } from './SegmentedPill';
import { triggerHaptic } from '../design/haptics';

interface InsightsViewProps {
  selectedMonth: string;
  monthlySummary: MonthlySummary;
  allExpenses: Expense[];
  allSettlements: Settlement[];
  groups: ExpenseGroup[];
  currency: CurrencySymbol;
  friends: Friend[];
  onEditExpense: (expense: Expense) => void;
}

function getShortWeekday(dateISO: string): string {
  const dt = new Date(`${dateISO}T00:00:00Z`);
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(dt);
}

export const InsightsView: React.FC<InsightsViewProps> = memo(({
  selectedMonth,
  monthlySummary,
  allExpenses,
  allSettlements,
  groups,
  currency,
  friends,
  onEditExpense,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<'month' | 'all'>('month');
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<LedgerFilters>(EMPTY_FILTERS);
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | 'all'>('all');
  const [includeSettlements, setIncludeSettlements] = useState(false);
  const [rhythmWindow, setRhythmWindow] = useState<'7d' | 'month'>('7d');
  const [activeDayISO, setActiveDayISO] = useState<string | null>(null);
  const ledgerSectionRef = useRef<HTMLElement | null>(null);
  const chartPlotRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);
  const lastScrubIsoRef = useRef<string | null>(null);

  const monthNameOnly = useMemo(
    () => formatMonthLabel(selectedMonth, 'long').split(' ')[0] ?? 'this month',
    [selectedMonth],
  );

  const friendNameMap = useMemo(
    () => new Map(friends.map((f) => [f.id, f.name])),
    [friends],
  );

  const activeCategoryMeta = categoryFilter !== 'all' ? getCategoryMeta(categoryFilter) : null;
  const activeFilterCount = countActiveFilters(filters, categoryFilter);
  const hasExplicitDateRange = Boolean(filters.dateFrom || filters.dateTo);
  // Strictly respect user's scope toggle or explicit date range (never silently expand on Sort/Type)
  const useAllScope = searchScope === 'all' || hasExplicitDateRange;
  const effectiveDateFrom =
    filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo
      ? filters.dateTo
      : filters.dateFrom;
  const effectiveDateTo =
    filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo
      ? filters.dateFrom
      : filters.dateTo;

  const groupNameMap = useMemo(
    () => new Map(groups.map((g) => [g.id, g.name])),
    [groups],
  );

  // Reset scrubbed bar selection whenever month, date range, or window changes
  useEffect(() => {
    setActiveDayISO(null);
    lastScrubIsoRef.current = null;
  }, [selectedMonth, filters.dateFrom, filters.dateTo, rhythmWindow]);

  const matchesExpenseAttributes = (exp: Expense, q: string) => {
    if (categoryFilter !== 'all' && exp.category !== categoryFilter) return false;
    if (filters.type !== 'all' && exp.type !== filters.type) return false;
    if (filters.friendId !== 'all') {
      const involvesFriend =
        exp.paidByFriendId === filters.friendId ||
        exp.splits.some((s) => s.friendId === filters.friendId) ||
        (exp.payers?.some((p) => p.participantId === filters.friendId) ?? false);
      if (!involvesFriend) return false;
    }
    if (filters.groupId === 'direct' && exp.groupId) return false;
    if (filters.groupId !== 'all' && filters.groupId !== 'direct' && exp.groupId !== filters.groupId) {
      return false;
    }
    if (q) {
      const payer = exp.paidByFriendId ? friendNameMap.get(exp.paidByFriendId) ?? '' : '';
      const splitNames = exp.splits.map((s) => friendNameMap.get(s.friendId) ?? '').join(' ');
      const gName = exp.groupId ? groupNameMap.get(exp.groupId) ?? '' : '';
      const catLabel = getCategoryMeta(exp.category).label;
      const haystack = `${exp.title} ${catLabel} ${exp.category} ${payer} ${splitNames} ${gName} ${exp.notes ?? ''}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  };

  // Attribute-filtered expenses across all dates so cross-month 7D & custom date ranges stay exact
  const chartMatchingExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allExpenses.filter((exp) => !exp.deletedAt && matchesExpenseAttributes(exp, q));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    allExpenses,
    categoryFilter,
    filters.type,
    filters.friendId,
    filters.groupId,
    searchQuery,
    friendNameMap,
    groupNameMap,
  ]);

  const rhythm = useMemo(
    () =>
      buildRhythmSeries({
        expenses: chartMatchingExpenses,
        selectedMonth,
        rhythmWindow,
        dateFrom: filters.dateFrom,
        dateTo: filters.dateTo,
      }),
    [chartMatchingExpenses, selectedMonth, rhythmWindow, filters.dateFrom, filters.dateTo],
  );

  const rhythmPoints = rhythm.points;

  const maxDaySpend = useMemo(
    () => Math.max(1, ...rhythmPoints.map((p) => p.amount)),
    [rhythmPoints],
  );

  const avgDaySpend = Math.round(rhythm.avgPerDay);

  const avgLineBottomPct = useMemo(() => {
    if (avgDaySpend <= 0) return null;
    return Math.min(92, Math.max(12, Math.round((avgDaySpend / maxDaySpend) * 100)));
  }, [avgDaySpend, maxDaySpend]);

  const selectedDayPoint = useMemo(() => {
    if (activeDayISO) {
      const found = rhythmPoints.find((p) => p.dateISO === activeDayISO);
      if (found) return found;
    }
    const peak = [...rhythmPoints].sort((a, b) => b.amount - a.amount)[0];
    return peak ?? null;
  }, [activeDayISO, rhythmPoints]);

  const handleScrubAtClientX = (clientX: number) => {
    const rect = chartPlotRef.current?.getBoundingClientRect();
    if (!rect || rhythmPoints.length === 0) return;
    const ratio = Math.max(0, Math.min(0.9999, (clientX - rect.left) / Math.max(1, rect.width)));
    const idx = Math.floor(ratio * rhythmPoints.length);
    const target = rhythmPoints[idx];
    if (target && lastScrubIsoRef.current !== target.dateISO) {
      lastScrubIsoRef.current = target.dateISO;
      triggerHaptic('tick');
      setActiveDayISO(target.dateISO);
    }
  };

  const scopedSettlements = useMemo(() => {
    const base = useAllScope
      ? allSettlements.filter((s) => !s.deletedAt)
      : monthlySummary.settlements;
    return base.filter((stl) => {
      if (effectiveDateFrom && stl.dateISO < effectiveDateFrom) return false;
      if (effectiveDateTo && stl.dateISO > effectiveDateTo) return false;
      if (filters.friendId !== 'all' && stl.friendId !== filters.friendId && stl.toFriendId !== filters.friendId) {
        return false;
      }
      if (filters.groupId === 'direct' && stl.groupId) return false;
      if (filters.groupId !== 'all' && filters.groupId !== 'direct' && stl.groupId !== filters.groupId) {
        return false;
      }
      return true;
    });
  }, [
    useAllScope,
    allSettlements,
    monthlySummary.settlements,
    effectiveDateFrom,
    effectiveDateTo,
    filters.friendId,
    filters.groupId,
  ]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sourceExpenses = useAllScope
      ? allExpenses.filter((e) => !e.deletedAt)
      : monthlySummary.expenses;

    type LedgerRow =
      | { kind: 'expense'; dateISO: string; createdAt: string; expense: Expense; sortAmt: number }
      | {
          kind: 'settlement';
          dateISO: string;
          createdAt: string;
          id: string;
          title: string;
          friendName: string;
          amount: number;
          direction: SettlementDirection;
          sortAmt: number;
        };

    const list: LedgerRow[] = [];

    for (const exp of sourceExpenses) {
      if (effectiveDateFrom && exp.dateISO < effectiveDateFrom) continue;
      if (effectiveDateTo && exp.dateISO > effectiveDateTo) continue;
      if (!matchesExpenseAttributes(exp, q)) continue;
      list.push({
        kind: 'expense',
        dateISO: exp.dateISO,
        createdAt: exp.createdAt,
        expense: exp,
        sortAmt: exp.myShare,
      });
    }

    if (includeSettlements && categoryFilter === 'all' && filters.type === 'all') {
      for (const stl of scopedSettlements) {
        const fName = friendNameMap.get(stl.friendId) ?? 'Friend';
        const toName = stl.toFriendId ? friendNameMap.get(stl.toFriendId) ?? 'Friend' : '';
        const title =
          stl.note ||
          (stl.direction === 'peer_to_peer' && toName
            ? `${fName} paid ${toName}`
            : stl.direction === 'i_paid_friend'
              ? `Settled with ${fName}`
              : `${fName} settled up`);
        if (q && !`${title} ${fName} ${toName} settlement`.toLowerCase().includes(q)) continue;
        list.push({
          kind: 'settlement',
          dateISO: stl.dateISO,
          createdAt: stl.createdAt,
          id: stl.id,
          title,
          friendName: fName,
          amount: stl.amount,
          direction: stl.direction,
          sortAmt: stl.amount,
        });
      }
    }

    return list.sort((a, b) => {
      if (filters.sortBy === 'highest') return b.sortAmt - a.sortAmt;
      const cmp = compareEventsNewestFirst(
        {
          id: a.kind === 'expense' ? a.expense.id : a.id,
          dateISO: a.dateISO,
          createdAt: a.createdAt,
          kind: a.kind,
        },
        {
          id: b.kind === 'expense' ? b.expense.id : b.id,
          dateISO: b.dateISO,
          createdAt: b.createdAt,
          kind: b.kind,
        },
      );
      return filters.sortBy === 'oldest' ? -cmp : cmp;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    monthlySummary.expenses,
    scopedSettlements,
    allExpenses,
    useAllScope,
    effectiveDateFrom,
    effectiveDateTo,
    filters,
    categoryFilter,
    searchQuery,
    includeSettlements,
    friendNameMap,
    groupNameMap,
  ]);

  return (
    <motion.div
      variants={SECTION_STAGGER_CONTAINER}
      initial="hidden"
      animate="visible"
      className="px-5 pt-2 pb-[136px] space-y-7"
    >
      {/* 1. CLEAN FLAT MATTE HERO ANALYTICS CARD */}
      <motion.section
        variants={SECTION_STAGGER_ITEM}
        className="card-surface rounded-[32px] p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="lucent-meta text-[12.5px] font-medium text-[var(--md-on-surface-variant)] whitespace-nowrap">
              {rhythm.rangeLabel}
            </div>
            <div className="font-display font-extrabold text-[34px] leading-tight tracking-[-0.035em] text-[var(--md-on-surface)] mt-0.5">
              <AnimatedAmount value={rhythm.totalSpend} currency={currency} />
            </div>
          </div>

          <SegmentedPill
            size="compact"
            fullWidth={false}
            layoutId="rhythmRange"
            value={rhythmWindow}
            onChange={(w) => {
              setRhythmWindow(w);
              setActiveDayISO(null);
              lastScrubIsoRef.current = null;
            }}
            options={[
              { id: '7d', label: '7D' },
              { id: 'month', label: 'Month' },
            ]}
          />
        </div>

        {/* Interactive Scrub Readout & Average Reference */}
        <div className="flex items-center justify-between gap-2 text-[12px]">
          {selectedDayPoint ? (
            <div className="rounded-full px-3 py-1 inline-flex items-center gap-1.5 matte-pill tabular-nums">
              <span className="text-[var(--md-on-surface-variant)]">
                {rhythmWindow === '7d'
                  ? getShortWeekday(selectedDayPoint.dateISO)
                  : formatRelativeDateLabel(selectedDayPoint.dateISO)}
              </span>
              <span className="opacity-40">·</span>
              <span className="font-display font-bold text-[var(--md-primary)]">
                {formatCurrency(selectedDayPoint.amount, currency)}
              </span>
            </div>
          ) : (
            <span />
          )}

          <span className="text-[11.5px] text-[var(--md-on-surface-variant)] tabular-nums whitespace-nowrap">
            {rhythm.expenseCount} {rhythm.expenseCount === 1 ? 'log' : 'logs'}
            {avgDaySpend > 0 ? ` · Avg ${formatCurrency(avgDaySpend, currency)}/d` : ''}
          </span>
        </div>

        {/* Touch-to-Scrub Flat Matte Capsule Bars (GPU scaleY, zero gradients) */}
        <div
          ref={chartPlotRef}
          data-rhythm-points={rhythmPoints.length}
          onPointerDown={(e) => {
            scrubbingRef.current = true;
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Ignore synthetic unsupported capture
            }
            handleScrubAtClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (!scrubbingRef.current) return;
            handleScrubAtClientX(e.clientX);
          }}
          onPointerUp={() => {
            scrubbingRef.current = false;
          }}
          onPointerCancel={() => {
            scrubbingRef.current = false;
          }}
          className="relative touch-none select-none cursor-ew-resize pt-2"
        >
          {avgLineBottomPct !== null && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 right-0 bottom-[22px] h-[112px]"
            >
              <div
                className="absolute inset-x-0 border-t border-dashed border-[color-mix(in_srgb,var(--md-on-surface)_16%,transparent)]"
                style={{ bottom: `${avgLineBottomPct}%` }}
              />
            </div>
          )}

          <div
            className={`relative z-10 h-[134px] flex items-end ${
              rhythmWindow === '7d' ? 'gap-2.5' : 'gap-[3px]'
            }`}
          >
            {rhythmPoints.map((pt, idx) => {
              const scaleYRatio =
                pt.amount > 0 ? Math.max(0.14, pt.amount / maxDaySpend) : 0;
              const isSelected = selectedDayPoint?.dateISO === pt.dateISO;
            const label = rhythm.bucketedWeekly
              ? idx % Math.max(1, Math.floor(rhythmPoints.length / 5)) === 0
                ? formatRelativeDateLabel(pt.dateISO)
                : ''
              : rhythmWindow === '7d' && !hasExplicitDateRange
                ? getShortWeekday(pt.dateISO)
                : rhythmPoints.length <= 7
                  ? getShortWeekday(pt.dateISO)
                  : pt.day === 1 || pt.day % Math.max(4, Math.floor(rhythmPoints.length / 6)) === 0
                    ? String(pt.day)
                    : '';

              return (
                <div
                  key={pt.dateISO}
                  className="flex-1 h-full flex flex-col items-center justify-end gap-2"
                >
                  <div className="w-full h-[112px] flex items-end justify-center">
                    {pt.amount === 0 ? (
                      <span
                        className={`rounded-full transition-colors ${
                          rhythmWindow === '7d' ? 'w-[6px] h-[6px]' : 'w-[4px] h-[4px]'
                        }`}
                        style={{
                          backgroundColor: isSelected
                            ? 'var(--md-primary)'
                            : 'color-mix(in srgb, var(--md-on-surface) 22%, transparent)',
                        }}
                      />
                    ) : (
                      <motion.div
                        initial={false}
                        animate={{ scaleY: scaleYRatio }}
                        transition={SPRING_EXPRESSIVE}
                        style={{
                          transformOrigin: 'bottom',
                          backgroundColor: isSelected
                            ? 'var(--md-primary)'
                            : 'var(--md-surface-container-highest)',
                        }}
                        className="lucent-chart-bar w-full h-full rounded-full will-change-transform"
                      />
                    )}
                  </div>
                  {label ? (
                    <span
                      className={`lucent-chart-label text-[10.5px] tabular-nums leading-none whitespace-nowrap ${
                        isSelected
                          ? 'text-[var(--md-on-surface)] font-semibold'
                          : 'text-[var(--md-on-surface-variant)]'
                      }`}
                    >
                      {label}
                    </span>
                  ) : (
                    <span className="text-[10.5px] leading-none opacity-0 select-none">0</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </motion.section>

      {/* 2. UNIFIED CATEGORY BREAKDOWN (Single Source of Truth & Filter) */}
      <motion.section variants={SECTION_STAGGER_ITEM} className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-bold text-[18px] tracking-[-0.02em] text-[var(--md-on-surface)] m-0">
            Categories
          </h2>
          {categoryFilter !== 'all' && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tick');
                setCategoryFilter('all');
              }}
              className="text-xs font-semibold text-[var(--md-primary)] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Clear</span>
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {monthlySummary.categoryBreakdown.length === 0 ? (
          <div className="card-surface rounded-[24px] p-5 text-center">
            <p className="text-xs text-[var(--md-on-surface-variant)] m-0">
              Log an expense this month to reveal category mix.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-[3px]">
            {monthlySummary.categoryBreakdown.map((item, idx) => {
              const meta = getCategoryMeta(item.category);
              const Icon = meta.Icon;
              const isSelectedCat = categoryFilter === item.category;
              const radiusClass = getGroupedCardRadiusClass(
                idx,
                monthlySummary.categoryBreakdown.length,
              );

              return (
                <motion.button
                  key={item.category}
                  type="button"
                  whileTap={{ scale: 0.985 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => {
                    triggerHaptic('tick');
                    const next = isSelectedCat ? 'all' : item.category;
                    setCategoryFilter(next);
                    if (next !== 'all') {
                      ledgerSectionRef.current?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'start',
                      });
                    }
                  }}
                  aria-pressed={isSelectedCat}
                  className={`card-surface w-full px-4 py-3.5 ${radiusClass} text-left space-y-2.5 cursor-pointer transition-colors`}
                  style={
                    isSelectedCat
                      ? {
                          backgroundColor: 'var(--md-primary-container)',
                          color: 'var(--md-on-primary-container)',
                        }
                      : undefined
                  }
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span
                        className="w-9 h-9 rounded-[12px] flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: isSelectedCat
                            ? 'color-mix(in srgb, var(--md-on-primary-container) 12%, transparent)'
                            : 'var(--md-surface-container-high)',
                          color: isSelectedCat ? 'var(--md-on-primary-container)' : meta.tintFg,
                        }}
                      >
                        <Icon className="w-[17px] h-[17px]" strokeWidth={1.85} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-[15px] truncate">{meta.label}</div>
                        <div className="text-[11.5px] opacity-65 tabular-nums">
                          {item.percent}% of spend
                        </div>
                      </div>
                    </div>

                    <div className="font-display font-bold text-[16px] tabular-nums shrink-0">
                      {formatCurrency(item.amount, currency)}
                    </div>
                  </div>

                  {/* Single flat horizontal progress bar along row base */}
                  <div
                    className="h-[3px] w-full rounded-full overflow-hidden"
                    style={{
                      backgroundColor: isSelectedCat
                        ? 'color-mix(in srgb, var(--md-on-primary-container) 18%, transparent)'
                        : 'var(--md-surface-container-high)',
                    }}
                  >
                    <motion.div
                      initial={false}
                      animate={{ scaleX: Math.max(0.06, item.percent / 100) }}
                      transition={SPRING_EXPRESSIVE}
                      className="h-full w-full rounded-full will-change-transform"
                      style={{
                        transformOrigin: 'left',
                        backgroundColor: isSelectedCat ? 'var(--md-primary)' : meta.barColor,
                      }}
                    />
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
      </motion.section>

      {/* 3. TRANSACTIONS TIMELINE (Zero Redundant Category Chip Strip) */}
      <motion.section
        variants={SECTION_STAGGER_ITEM}
        ref={ledgerSectionRef}
        className="space-y-3.5 scroll-mt-16"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="font-display font-bold text-[18px] tracking-[-0.02em] text-[var(--md-on-surface)] m-0">
              Transactions
            </h2>
            {activeCategoryMeta && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tick');
                  setCategoryFilter('all');
                }}
                className="min-h-[26px] px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                style={{
                  backgroundColor: 'var(--md-primary-container)',
                  color: 'var(--md-on-primary-container)',
                }}
              >
                <span>{activeCategoryMeta.label}</span>
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('tick');
              setIncludeSettlements((v) => !v);
            }}
            className="min-h-[34px] px-3 rounded-full text-[11.5px] font-semibold cursor-pointer transition-colors shrink-0"
            style={{
              backgroundColor: includeSettlements
                ? 'var(--md-primary)'
                : 'var(--md-surface-container-high)',
              color: includeSettlements ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
            }}
          >
            Settlements ({scopedSettlements.length})
          </button>
        </div>

        {/* Flat Matte Search Input with Inline Month | All Scope + Filter Button */}
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0 card-surface focus-ring-field rounded-full pl-3.5 pr-1.5 py-1 flex items-center gap-2">
            <Search className="w-4 h-4 text-[var(--md-on-surface-variant)] shrink-0" />
            <input
              id="ledger-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={searchScope === 'all' ? 'Search all history…' : 'Search momos, Rahul…'}
              aria-label="Search ledger"
              className="flex-1 min-w-0 min-h-[40px] bg-transparent text-sm text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)] border-0 outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tick');
                setSearchScope((s) => (s === 'month' ? 'all' : 'month'));
              }}
              className="h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer shrink-0 transition-colors"
              style={{
                backgroundColor:
                  searchScope === 'all' ? 'var(--md-primary-container)' : 'var(--md-surface-container-high)',
                color:
                  searchScope === 'all' ? 'var(--md-on-primary-container)' : 'var(--md-on-surface-variant)',
              }}
            >
              {searchScope === 'all' ? 'All' : 'Month'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('tick');
              setFilterOpen(true);
            }}
            aria-label="Open ledger filters"
            className="relative w-12 h-12 rounded-full card-surface flex items-center justify-center text-[var(--md-on-surface)] cursor-pointer shrink-0"
          >
            <SlidersHorizontal className="w-4 h-4" />
            {activeFilterCount > 0 && (
              <span
                className="absolute top-2 right-2 w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center"
                style={{ backgroundColor: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
              >
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Active Removable Filter Chips */}
        {activeFilterCount > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {filters.friendId !== 'all' && (
              <button
                type="button"
                onClick={() => setFilters((f) => ({ ...f, friendId: 'all' }))}
                className="h-7 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                style={{ backgroundColor: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
              >
                <span>{friendNameMap.get(filters.friendId) ?? 'Friend'}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {filters.groupId !== 'all' && (
              <button
                type="button"
                onClick={() => setFilters((f) => ({ ...f, groupId: 'all' }))}
                className="h-7 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                style={{ backgroundColor: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
              >
                <span>{filters.groupId === 'direct' ? 'Direct tabs' : groupNameMap.get(filters.groupId) ?? 'Group'}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {filters.type !== 'all' && (
              <button
                type="button"
                onClick={() => setFilters((f) => ({ ...f, type: 'all' }))}
                className="h-7 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                style={{ backgroundColor: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
              >
                <span>{filters.type === 'solo' ? 'Solo' : filters.type === 'i_paid' ? 'I paid' : 'Friend paid'}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {(filters.dateFrom || filters.dateTo) && (
              <button
                type="button"
                onClick={() => setFilters((f) => ({ ...f, dateFrom: '', dateTo: '' }))}
                className="h-7 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer tabular-nums"
                style={{ backgroundColor: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
              >
                <span>{filters.dateFrom || '…'} → {filters.dateTo || '…'}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {filters.sortBy !== 'newest' && (
              <button
                type="button"
                onClick={() => setFilters((f) => ({ ...f, sortBy: 'newest' }))}
                className="h-7 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                style={{ backgroundColor: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
              >
                <span>Sort: {filters.sortBy}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setFilters(EMPTY_FILTERS)}
              className="h-7 px-2.5 rounded-full text-[11px] font-semibold matte-well text-[var(--md-on-surface-variant)] shrink-0 cursor-pointer"
            >
              Clear all
            </button>
          </div>
        )}

        {/* M3E Contiguous Grouped Transaction Rows (content-visibility optimized for All time) */}
        {filteredRows.length === 0 ? (
          <div className="card-surface rounded-[24px] p-6 text-center space-y-2.5">
            <p className="text-sm font-medium text-[var(--md-on-surface)] m-0">
              {hasExplicitDateRange
                ? 'No matching entries for selected dates'
                : searchScope === 'all'
                  ? 'No matching entries in all history'
                  : `No matching entries in ${monthNameOnly}`}
            </p>
            <p className="text-xs text-[var(--md-on-surface-variant)] m-0">
              Try clearing your filter or switching scope.
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              {(activeFilterCount > 0 || searchQuery || includeSettlements) && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('tick');
                    setFilters(EMPTY_FILTERS);
                    setCategoryFilter('all');
                    setIncludeSettlements(false);
                    setSearchQuery('');
                  }}
                  className="h-8 px-3 rounded-full text-xs font-semibold matte-pill cursor-pointer"
                >
                  Clear filters
                </button>
              )}
              {!useAllScope && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('tick');
                    setSearchScope('all');
                  }}
                  className="h-8 px-3 rounded-full text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--md-primary-container)',
                    color: 'var(--md-on-primary-container)',
                  }}
                >
                  Search all history
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-[3px]">
            {filteredRows.map((row, idx) => {
              const radiusClass = getGroupedCardRadiusClass(idx, filteredRows.length);

              if (row.kind === 'settlement') {
                const isOffset = row.title.startsWith('Offset') || row.direction === 'peer_to_peer';
                return (
                  <div
                    key={row.id}
                    className={`card-surface w-full min-h-[64px] px-4 py-3 ${radiusClass} flex items-center justify-between gap-3`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-[14px] matte-well flex items-center justify-center shrink-0 text-[var(--md-primary)]">
                        {isOffset ? (
                          <ArrowLeftRight className="w-4 h-4" />
                        ) : (
                          <Receipt className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-[15px] text-[var(--md-on-surface)] truncate">
                          {row.title}
                        </div>
                        <div className="text-[12.5px] text-[var(--md-on-surface-variant)] truncate mt-0.5">
                          {formatRelativeDateLabel(row.dateISO)} · Non-expense settlement
                        </div>
                      </div>
                    </div>
                    <div className="font-display font-semibold text-[15px] tabular-nums text-[var(--md-primary)] shrink-0">
                      {formatCurrency(row.amount, currency)}
                    </div>
                  </div>
                );
              }

              const exp = row.expense;
              let sub = 'Solo';
              if (exp.type === 'friend_paid') {
                const payer = exp.paidByFriendId
                  ? friendNameMap.get(exp.paidByFriendId) ?? 'Friend'
                  : 'Friend';
                sub = `Paid by ${payer}`;
              } else if (exp.type === 'i_paid') {
                const peopleCount = exp.splits.length + (exp.myShare > 0 ? 1 : 0);
                sub =
                  peopleCount > 1
                    ? `Split ×${peopleCount}`
                    : `For ${exp.splits
                        .map((s) => friendNameMap.get(s.friendId) ?? 'Friend')
                        .join(', ')}`;
              }
              const isSplit = exp.myShare !== exp.totalAmount;

              return (
                <motion.button
                  key={exp.id}
                  type="button"
                  whileTap={{ scale: 0.985 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => {
                    triggerHaptic('tick');
                    onEditExpense(exp);
                  }}
                  className={`card-surface ledger-row-cv w-full min-h-[64px] px-4 py-3 ${radiusClass} flex items-center justify-between gap-3 text-left cursor-pointer`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <CategoryBadge category={exp.category} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-[15px] text-[var(--md-on-surface)] truncate">
                        {exp.title}
                      </div>
                      <div className="text-[12.5px] text-[var(--md-on-surface-variant)] mt-0.5 truncate">
                        {formatRelativeDateLabel(exp.dateISO)} · {sub}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-display font-semibold text-[15.5px] tabular-nums text-[var(--md-on-surface)]">
                      {formatCurrency(exp.myShare, currency)}
                    </div>
                    {isSplit && (
                      <div className="text-[11px] text-[var(--md-on-surface-variant)]">
                        your share
                      </div>
                    )}
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
      </motion.section>

      <FilterSheet
        open={filterOpen}
        filters={filters}
        selectedMonth={selectedMonth}
        searchScope={searchScope}
        categoryFilter={categoryFilter}
        includeSettlements={includeSettlements}
        resultCount={filteredRows.length}
        friends={friends}
        groups={groups}
        onChange={setFilters}
        onSearchScopeChange={setSearchScope}
        onCategoryFilterChange={setCategoryFilter}
        onIncludeSettlementsChange={setIncludeSettlements}
        onReset={() => {
          setFilters(EMPTY_FILTERS);
          setCategoryFilter('all');
          setIncludeSettlements(false);
          setSearchScope('month');
        }}
        onClose={() => setFilterOpen(false)}
      />
    </motion.div>
  );
});

InsightsView.displayName = 'InsightsView';
