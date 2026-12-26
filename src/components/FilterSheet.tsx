import React, { memo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import type { ExpenseGroup, ExpenseType, Friend } from '../types/ledger';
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

export function countActiveFilters(f: LedgerFilters): number {
  let n = 0;
  if (f.friendId !== 'all') n += 1;
  if (f.groupId !== 'all') n += 1;
  if (f.type !== 'all') n += 1;
  if (f.dateFrom || f.dateTo) n += 1;
  if (f.sortBy !== 'newest') n += 1;
  return n;
}

interface FilterSheetProps {
  open: boolean;
  filters: LedgerFilters;
  friends: Friend[];
  groups: ExpenseGroup[];
  onChange: (next: LedgerFilters) => void;
  onReset: () => void;
  onClose: () => void;
}

export const FilterSheet: React.FC<FilterSheetProps> = memo(({
  open,
  filters,
  friends,
  groups,
  onChange,
  onReset,
  onClose,
}) => {
  const activeFriends = friends.filter((f) => !f.deletedAt);
  const activeGroups = groups.filter((g) => !g.deletedAt);

  return (
    <AnimatePresence>
      {open && (
        <MotionSheet onClose={onClose} ariaLabelledBy="filter-sheet-title" maxHeightClass="max-h-[82dvh]">
          {(dragControls) => (
            <>
              <div
                onPointerDown={(e) => dragControls.start(e)}
                className="px-5 pt-3 pb-3 shrink-0 touch-none select-none cursor-grab active:cursor-grabbing"
              >
                <div className="w-10 h-1 rounded-full matte-handle mx-auto mb-3.5" aria-hidden="true" />
                <div className="flex items-center justify-between gap-2 min-h-[36px]">
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      triggerHaptic('tick');
                      onReset();
                    }}
                    className="min-h-[36px] px-2 text-xs font-semibold text-[var(--md-primary)] cursor-pointer"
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

              <div
                className="flex-1 overflow-y-auto no-scrollbar app-scroll px-5 space-y-5"
                style={{ paddingBottom: 'max(1.5rem, var(--safe-bottom))' }}
              >
                <div className="space-y-2">
                  <div className="text-[12.5px] font-medium text-[var(--md-on-surface-variant)]">Sort by</div>
                  <SegmentedPill
                    layoutId="filterSort"
                    value={filters.sortBy}
                    onChange={(sortBy) => onChange({ ...filters, sortBy })}
                    options={[
                      { id: 'newest', label: 'Newest' },
                      { id: 'highest', label: 'Highest' },
                      { id: 'oldest', label: 'Oldest' },
                    ]}
                  />
                </div>

                <div className="space-y-2">
                  <div className="text-[12.5px] font-medium text-[var(--md-on-surface-variant)]">Entry type</div>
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
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            triggerHaptic('tick');
                            onChange({ ...filters, type: opt.id });
                          }}
                          className="min-h-[36px] px-3.5 rounded-full text-xs font-semibold cursor-pointer"
                          style={{
                            backgroundColor: active ? 'var(--md-primary)' : 'var(--md-surface-container-high)',
                            color: active ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {activeFriends.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[12.5px] font-medium text-[var(--md-on-surface-variant)]">Friend</div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => onChange({ ...filters, friendId: 'all' })}
                        className="min-h-[36px] px-3.5 rounded-full text-xs font-semibold cursor-pointer"
                        style={{
                          backgroundColor:
                            filters.friendId === 'all' ? 'var(--md-primary)' : 'var(--md-surface-container-high)',
                          color:
                            filters.friendId === 'all' ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                        }}
                      >
                        Anyone
                      </button>
                      {activeFriends.map((f) => {
                        const active = filters.friendId === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => onChange({ ...filters, friendId: f.id })}
                            className="min-h-[36px] px-3.5 rounded-full text-xs font-semibold cursor-pointer"
                            style={{
                              backgroundColor: active ? 'var(--md-primary)' : 'var(--md-surface-container-high)',
                              color: active ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                            }}
                          >
                            {f.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {activeGroups.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[12.5px] font-medium text-[var(--md-on-surface-variant)]">Group</div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: 'all', label: 'All' },
                        { id: 'direct', label: 'Direct tabs' },
                        ...activeGroups.map((g) => ({ id: g.id, label: g.name })),
                      ].map((g) => {
                        const active = filters.groupId === g.id;
                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => onChange({ ...filters, groupId: g.id })}
                            className="min-h-[36px] px-3.5 rounded-full text-xs font-semibold cursor-pointer"
                            style={{
                              backgroundColor: active ? 'var(--md-primary)' : 'var(--md-surface-container-high)',
                              color: active ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                            }}
                          >
                            {g.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1.5">
                    <label htmlFor="flt-from" className="text-[12px] font-medium text-[var(--md-on-surface-variant)]">
                      From date
                    </label>
                    <input
                      id="flt-from"
                      type="date"
                      value={filters.dateFrom}
                      onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })}
                      className="w-full min-h-[42px] px-3 rounded-[14px] matte-well text-xs font-medium text-[var(--md-on-surface)] border-0 outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="flt-to" className="text-[12px] font-medium text-[var(--md-on-surface-variant)]">
                      To date
                    </label>
                    <input
                      id="flt-to"
                      type="date"
                      value={filters.dateTo}
                      onChange={(e) => onChange({ ...filters, dateTo: e.target.value })}
                      className="w-full min-h-[42px] px-3 rounded-[14px] matte-well text-xs font-medium text-[var(--md-on-surface)] border-0 outline-none"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('confirm');
                    onClose();
                  }}
                  className="primary-solid-btn w-full h-[50px] rounded-full font-display font-bold text-[15px] cursor-pointer"
                >
                  Show results
                </button>
              </div>
            </>
          )}
        </MotionSheet>
      )}
    </AnimatePresence>
  );
});

FilterSheet.displayName = 'FilterSheet';
