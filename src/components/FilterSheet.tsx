import React, { memo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeftRight, X } from 'lucide-react';
import type { ExpenseCategory, ExpenseGroup, ExpenseType, Friend } from '../types/ledger';
import { EXPENSE_CATEGORIES, getMonthKey, getTodayISO } from '../engine/ledger';
import { SPRING_SNAPPY } from '../design/motion';
import { triggerHaptic } from '../design/haptics';
import { MotionSheet } from './MotionSheet';
import { SegmentedPill } from './SegmentedPill';

export interface LedgerFilters {
  friendId: string | 'all';
  groupId: string | 'all' | 'direct';
  type: ExpenseType | 'all';
  dateFrom: string;
  dateTo: string;
  sortBy: 'newest' | 'highest' | 'oldest';
}

export const EMPTY_FILTERS: LedgerFilters = {
  friendId: 'all',
  groupId: 'all',
  type: 'all',
  dateFrom: '',
  dateTo: '',
  sortBy: 'newest',
};

export function countActiveFilters(
  f: LedgerFilters,
  categoryFilter: ExpenseCategory | 'all' = 'all',
): number {
  let n = 0;
  if (f.friendId !== 'all') n += 1;
  if (f.groupId !== 'all') n += 1;
  if (f.type !== 'all') n += 1;
  if (f.dateFrom || f.dateTo) n += 1;
  if (f.sortBy !== 'newest') n += 1;
  if (categoryFilter !== 'all') n += 1;
  return n;
}

function shiftDaysISO(baseISO: string, deltaDays: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

interface FilterSheetProps {
  open: boolean;
  filters: LedgerFilters;
  selectedMonth: string;
  searchScope: 'month' | 'all';
  categoryFilter: ExpenseCategory | 'all';
  includeSettlements: boolean;
  resultCount: number;
  friends: Friend[];
  groups: ExpenseGroup[];
  onChange: (next: LedgerFilters) => void;
  onSearchScopeChange: (next: 'month' | 'all') => void;
  onCategoryFilterChange: (next: ExpenseCategory | 'all') => void;
  onIncludeSettlementsChange: (next: boolean) => void;
  onReset: () => void;
  onClose: () => void;
}

export const FilterSheet: React.FC<FilterSheetProps> = memo(({
  open,
  filters,
  selectedMonth,
  searchScope,
  categoryFilter,
  includeSettlements,
  resultCount,
  friends,
  groups,
  onChange,
  onSearchScopeChange,
  onCategoryFilterChange,
  onIncludeSettlementsChange,
  onReset,
  onClose,
}) => {
  const activeFriends = friends.filter((f) => !f.deletedAt);
  const activeGroups = groups.filter((g) => !g.deletedAt);
  const hasAnyActive =
    countActiveFilters(filters, categoryFilter) > 0 ||
    searchScope === 'all' ||
    includeSettlements;
  const invertedRange = Boolean(
    filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo,
  );

  const applyPresetRange = (preset: 'month' | '7d' | '30d' | 'year') => {
    triggerHaptic('tick');
    const todayISO = getTodayISO();
    if (preset === 'month') {
      const [yStr, mStr] = selectedMonth.split('-');
      const y = Number(yStr);
      const m = Number(mStr);
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      onChange({
        ...filters,
        dateFrom: `${selectedMonth}-01`,
        dateTo: `${selectedMonth}-${String(lastDay).padStart(2, '0')}`,
      });
    } else if (preset === '7d') {
      onChange({
        ...filters,
        dateFrom: shiftDaysISO(todayISO, -6),
        dateTo: todayISO,
      });
    } else if (preset === '30d') {
      onChange({
        ...filters,
        dateFrom: shiftDaysISO(todayISO, -29),
        dateTo: todayISO,
      });
    } else {
      const year = getMonthKey(todayISO).slice(0, 4);
      onChange({
        ...filters,
        dateFrom: `${year}-01-01`,
        dateTo: `${year}-12-31`,
      });
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <MotionSheet
          onClose={onClose}
          ariaLabelledBy="filter-sheet-title"
          maxHeightClass="max-h-[86dvh]"
        >
          {(dragControls) => (
            <>
              {/* Pinned Header */}
              <div
                onPointerDown={(e) => dragControls.start(e)}
                className="px-5 pt-3 pb-3 shrink-0 touch-none select-none cursor-grab active:cursor-grabbing border-b border-[color-mix(in_srgb,var(--md-on-surface)_8%,transparent)]"
              >
                <div className="w-10 h-1 rounded-full matte-handle mx-auto mb-3.5" aria-hidden="true" />
                <div className="flex items-center justify-between gap-2 min-h-[36px]">
                  <button
                    type="button"
                    disabled={!hasAnyActive}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      triggerHaptic('tick');
                      onReset();
                    }}
                    className="min-h-[36px] px-2 text-xs font-semibold cursor-pointer transition-opacity disabled:opacity-35 disabled:cursor-default"
                    style={{ color: hasAnyActive ? 'var(--md-primary)' : 'var(--md-on-surface-variant)' }}
                  >
                    Reset
                  </button>
                  <h2
                    id="filter-sheet-title"
                    className="font-display font-bold text-[17px] tracking-[-0.02em] text-[var(--md-on-surface)] m-0"
                  >
                    Filter ledger
                  </h2>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    transition={SPRING_SNAPPY}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      triggerHaptic('tick');
                      onClose();
                    }}
                    aria-label="Close filters"
                    className="w-9 h-9 rounded-full flex items-center justify-center matte-pill cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </motion.button>
                </div>
              </div>

              {/* Scrollable Filter Body */}
              <div
                className="flex-1 min-h-0 overflow-y-auto no-scrollbar app-scroll px-5 py-4 space-y-5"
                style={{ overscrollBehavior: 'contain' }}
              >
                {/* Scope */}
                <div className="space-y-2">
                  <div className="lucent-meta text-[12px] font-medium text-[var(--md-on-surface-variant)]">
                    Scope
                  </div>
                  <SegmentedPill
                    layoutId="filterScope"
                    size="compact"
                    value={searchScope}
                    onChange={(next) => {
                      triggerHaptic('tick');
                      onSearchScopeChange(next);
                    }}
                    options={[
                      { id: 'month', label: 'Selected month' },
                      { id: 'all', label: 'All history' },
                    ]}
                  />
                </div>

                {/* Sort */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="lucent-meta text-[12px] font-medium text-[var(--md-on-surface-variant)]">
                      Sort by
                    </span>
                    {filters.sortBy === 'highest' && (
                      <span className="text-[11px] text-[var(--md-on-surface-variant)]">
                        By your share
                      </span>
                    )}
                  </div>
                  <SegmentedPill
                    layoutId="filterSort"
                    size="compact"
                    value={filters.sortBy}
                    onChange={(sortBy) => {
                      triggerHaptic('tick');
                      onChange({ ...filters, sortBy });
                    }}
                    options={[
                      { id: 'newest', label: 'Newest' },
                      { id: 'highest', label: 'Highest' },
                      { id: 'oldest', label: 'Oldest' },
                    ]}
                  />
                </div>

                {/* Entry Type */}
                <div className="space-y-2">
                  <div className="lucent-meta text-[12px] font-medium text-[var(--md-on-surface-variant)]">
                    Entry type
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'solo', label: 'Solo' },
                        { id: 'i_paid', label: 'I paid' },
                        { id: 'friend_paid', label: 'Friend paid' },
                      ] as const
                    ).map((opt) => {
                      const active = filters.type === opt.id;
                      return (
                        <motion.button
                          key={opt.id}
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          transition={SPRING_SNAPPY}
                          aria-pressed={active}
                          onClick={() => {
                            triggerHaptic('tick');
                            onChange({ ...filters, type: opt.id });
                          }}
                          className="min-h-[36px] px-3.5 rounded-full text-xs font-semibold cursor-pointer transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--md-primary)' : 'var(--md-surface-container-high)',
                            color: active ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                          }}
                        >
                          {opt.label}
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {/* Category */}
                <div className="space-y-2">
                  <div className="lucent-meta text-[12px] font-medium text-[var(--md-on-surface-variant)]">
                    Category
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      transition={SPRING_SNAPPY}
                      aria-pressed={categoryFilter === 'all'}
                      onClick={() => {
                        triggerHaptic('tick');
                        onCategoryFilterChange('all');
                      }}
                      className="min-h-[36px] px-3.5 rounded-full text-xs font-semibold cursor-pointer transition-colors"
                      style={{
                        backgroundColor:
                          categoryFilter === 'all' ? 'var(--md-primary)' : 'var(--md-surface-container-high)',
                        color:
                          categoryFilter === 'all' ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                      }}
                    >
                      All
                    </motion.button>
                    {EXPENSE_CATEGORIES.map((cat) => {
                      const active = categoryFilter === cat.id;
                      return (
                        <motion.button
                          key={cat.id}
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          transition={SPRING_SNAPPY}
                          aria-pressed={active}
                          onClick={() => {
                            triggerHaptic('tick');
                            onCategoryFilterChange(cat.id);
                          }}
                          className="min-h-[36px] px-3.5 rounded-full text-xs font-semibold cursor-pointer transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--md-primary)' : 'var(--md-surface-container-high)',
                            color: active ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                          }}
                        >
                          {cat.shortLabel}
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {/* Friend */}
                {activeFriends.length > 0 && (
                  <div className="space-y-2">
                    <div className="lucent-meta text-[12px] font-medium text-[var(--md-on-surface-variant)]">
                      Friend
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        transition={SPRING_SNAPPY}
                        aria-pressed={filters.friendId === 'all'}
                        onClick={() => {
                          triggerHaptic('tick');
                          onChange({ ...filters, friendId: 'all' });
                        }}
                        className="min-h-[36px] px-3.5 rounded-full text-xs font-semibold cursor-pointer transition-colors"
                        style={{
                          backgroundColor:
                            filters.friendId === 'all' ? 'var(--md-primary)' : 'var(--md-surface-container-high)',
                          color:
                            filters.friendId === 'all' ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                        }}
                      >
                        Anyone
                      </motion.button>
                      {activeFriends.map((f) => {
                        const active = filters.friendId === f.id;
                        return (
                          <motion.button
                            key={f.id}
                            type="button"
                            whileTap={{ scale: 0.94 }}
                            transition={SPRING_SNAPPY}
                            aria-pressed={active}
                            onClick={() => {
                              triggerHaptic('tick');
                              onChange({ ...filters, friendId: f.id });
                            }}
                            className="min-h-[36px] px-3.5 rounded-full text-xs font-semibold cursor-pointer transition-colors"
                            style={{
                              backgroundColor: active ? 'var(--md-primary)' : 'var(--md-surface-container-high)',
                              color: active ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                            }}
                          >
                            {f.name}
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Group */}
                {activeGroups.length > 0 && (
                  <div className="space-y-2">
                    <div className="lucent-meta text-[12px] font-medium text-[var(--md-on-surface-variant)]">
                      Group
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: 'all', label: 'All' },
                        { id: 'direct', label: 'Direct tabs' },
                        ...activeGroups.map((g) => ({ id: g.id, label: g.name })),
                      ].map((g) => {
                        const active = filters.groupId === g.id;
                        return (
                          <motion.button
                            key={g.id}
                            type="button"
                            whileTap={{ scale: 0.94 }}
                            transition={SPRING_SNAPPY}
                            aria-pressed={active}
                            onClick={() => {
                              triggerHaptic('tick');
                              onChange({ ...filters, groupId: g.id });
                            }}
                            className="min-h-[36px] px-3.5 rounded-full text-xs font-semibold cursor-pointer transition-colors"
                            style={{
                              backgroundColor: active ? 'var(--md-primary)' : 'var(--md-surface-container-high)',
                              color: active ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                            }}
                          >
                            {g.label}
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Date Range */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="lucent-meta text-[12px] font-medium text-[var(--md-on-surface-variant)]">
                      Date range
                    </span>
                    {(filters.dateFrom || filters.dateTo) && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          onChange({ ...filters, dateFrom: '', dateTo: '' });
                        }}
                        className="text-[11px] font-semibold text-[var(--md-primary)] cursor-pointer"
                      >
                        Clear dates
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'month', label: 'This month' },
                        { id: '7d', label: 'Last 7d' },
                        { id: '30d', label: 'Last 30d' },
                        { id: 'year', label: 'This year' },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyPresetRange(p.id)}
                        className="h-7 px-2.5 rounded-full text-[11px] font-semibold matte-well text-[var(--md-on-surface-variant)] cursor-pointer"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label htmlFor="flt-from" className="text-[11.5px] font-medium text-[var(--md-on-surface-variant)]">
                        From
                      </label>
                      <div className="relative flex items-center">
                        <input
                          id="flt-from"
                          type="date"
                          value={filters.dateFrom}
                          onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })}
                          className="w-full min-h-[42px] px-3 rounded-[14px] matte-well text-xs font-medium text-[var(--md-on-surface)] border-0 outline-none tabular-nums"
                        />
                        {filters.dateFrom && (
                          <button
                            type="button"
                            onClick={() => onChange({ ...filters, dateFrom: '' })}
                            aria-label="Clear from date"
                            className="absolute right-1.5 w-6 h-6 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="flt-to" className="text-[11.5px] font-medium text-[var(--md-on-surface-variant)]">
                        To
                      </label>
                      <div className="relative flex items-center">
                        <input
                          id="flt-to"
                          type="date"
                          value={filters.dateTo}
                          onChange={(e) => onChange({ ...filters, dateTo: e.target.value })}
                          className="w-full min-h-[42px] px-3 rounded-[14px] matte-well text-xs font-medium text-[var(--md-on-surface)] border-0 outline-none tabular-nums"
                        />
                        {filters.dateTo && (
                          <button
                            type="button"
                            onClick={() => onChange({ ...filters, dateTo: '' })}
                            aria-label="Clear to date"
                            className="absolute right-1.5 w-6 h-6 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {invertedRange && (
                    <div
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] text-[11.5px]"
                      style={{
                        backgroundColor: 'var(--md-error-container)',
                        color: 'var(--md-on-error-container)',
                      }}
                    >
                      <span>Start date is after end date.</span>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          onChange({
                            ...filters,
                            dateFrom: filters.dateTo,
                            dateTo: filters.dateFrom,
                          });
                        }}
                        className="inline-flex items-center gap-1 font-bold underline cursor-pointer shrink-0"
                      >
                        <ArrowLeftRight className="w-3 h-3" />
                        <span>Swap</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Settlements Toggle */}
                <div className="flex items-center justify-between gap-3 pt-1">
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[var(--md-on-surface)]">
                      Include settlements
                    </div>
                    <div className="text-[11px] text-[var(--md-on-surface-variant)]">
                      Shown when Category &amp; Entry type are All.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={includeSettlements}
                    onClick={() => {
                      triggerHaptic('tick');
                      onIncludeSettlementsChange(!includeSettlements);
                    }}
                    className="min-h-[34px] px-3.5 rounded-full text-xs font-semibold cursor-pointer transition-colors shrink-0"
                    style={{
                      backgroundColor: includeSettlements
                        ? 'var(--md-primary)'
                        : 'var(--md-surface-container-high)',
                      color: includeSettlements
                        ? 'var(--md-on-primary)'
                        : 'var(--md-on-surface-variant)',
                    }}
                  >
                    {includeSettlements ? 'On' : 'Off'}
                  </button>
                </div>
              </div>

              {/* Pinned Safe-Area Footer CTA (never scrolled off-screen or under FloatingDock) */}
              <div
                className="px-5 pt-3 shrink-0 border-t border-[color-mix(in_srgb,var(--md-on-surface)_8%,transparent)]"
                style={{ paddingBottom: 'max(1rem, var(--safe-bottom))' }}
              >
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => {
                    triggerHaptic('confirm');
                    onClose();
                  }}
                  className="primary-solid-btn w-full h-[50px] rounded-full font-display font-bold text-[15px] tabular-nums cursor-pointer"
                >
                  Show {resultCount} {resultCount === 1 ? 'result' : 'results'}
                </motion.button>
              </div>
            </>
          )}
        </MotionSheet>
      )}
    </AnimatePresence>
  );
});

FilterSheet.displayName = 'FilterSheet';
