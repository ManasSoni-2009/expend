import React, { memo, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { RotateCcw, Trash2, X } from 'lucide-react';
import type { CurrencySymbol } from '../types/ledger';
import { getDaysRemainingInTrash, type TrashCounts } from '../engine/auditTrail';
import { formatCurrency } from '../engine/currency';
import { formatRelativeDateLabel } from '../engine/ledger';
import { getGroupedCardRadiusClass } from '../design/tokens';
import { SPRING_SNAPPY } from '../design/motion';
import { triggerHaptic } from '../design/haptics';
import { MotionSheet } from './MotionSheet';

interface TrashSheetProps {
  open: boolean;
  trash: TrashCounts;
  currency: CurrencySymbol;
  onClose: () => void;
  onRestoreExpense: (id: string) => void;
  onRestoreSettlement: (id: string) => void;
  onRestoreGroup: (id: string) => void;
  onDeleteForever: (kind: 'expense' | 'settlement' | 'group', id: string) => void;
  onEmptyTrash: () => void;
}

export const TrashSheet: React.FC<TrashSheetProps> = memo(({
  open,
  trash,
  currency,
  onClose,
  onRestoreExpense,
  onRestoreSettlement,
  onRestoreGroup,
  onDeleteForever,
  onEmptyTrash,
}) => {
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  useEffect(() => {
    if (!open) setConfirmEmpty(false);
  }, [open]);

  useEffect(() => {
    if (!confirmEmpty) return;
    const t = window.setTimeout(() => setConfirmEmpty(false), 4000);
    return () => window.clearTimeout(t);
  }, [confirmEmpty]);

  const rows: Array<{
    kind: 'expense' | 'settlement' | 'group';
    id: string;
    title: string;
    subtitle: string;
    amountLabel?: string;
    daysLeft: number;
  }> = [
    ...trash.groups.map((g) => ({
      kind: 'group' as const,
      id: g.id,
      title: g.name,
      subtitle: 'Group',
      daysLeft: getDaysRemainingInTrash(g.deletedAt),
    })),
    ...trash.expenses.map((e) => ({
      kind: 'expense' as const,
      id: e.id,
      title: e.title,
      subtitle: formatRelativeDateLabel(e.dateISO),
      amountLabel: formatCurrency(e.totalAmount, currency),
      daysLeft: getDaysRemainingInTrash(e.deletedAt),
    })),
    ...trash.settlements.map((s) => ({
      kind: 'settlement' as const,
      id: s.id,
      title: s.note || 'Settlement',
      subtitle: formatRelativeDateLabel(s.dateISO),
      amountLabel: formatCurrency(s.amount, currency),
      daysLeft: getDaysRemainingInTrash(s.deletedAt),
    })),
  ];

  return (
    <AnimatePresence>
      {open && (
        <MotionSheet
          onClose={onClose}
          ariaLabelledBy="trash-sheet-title"
          maxHeightClass="max-h-[84dvh]"
        >
          {(dragControls) => (
            <>
              <div
                onPointerDown={(e) => dragControls.start(e)}
                className="px-5 pt-3 pb-3 shrink-0 touch-none select-none cursor-grab active:cursor-grabbing"
              >
                <div className="w-10 h-1 rounded-full matte-handle mx-auto mb-3.5" aria-hidden="true" />
                <div className="flex items-center justify-between gap-2 min-h-[36px]">
                  <div className="w-9 shrink-0" aria-hidden="true" />
                  <h2
                    id="trash-sheet-title"
                    className="font-display font-bold text-[17px] tracking-[-0.02em] text-[var(--md-on-surface)] m-0"
                  >
                    Recently deleted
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
                    aria-label="Close recently deleted"
                    className="w-9 h-9 rounded-full flex items-center justify-center matte-pill cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </motion.button>
                </div>
              </div>

              <div
                className="flex-1 overflow-y-auto no-scrollbar app-scroll px-5 space-y-4"
                style={{ paddingBottom: 'max(1.5rem, var(--safe-bottom))' }}
              >
                {rows.length === 0 ? (
                  <div className="matte-well rounded-[24px] p-6 text-center space-y-1">
                    <p className="font-display font-semibold text-[15px] text-[var(--md-on-surface)] m-0">
                      Trash is empty
                    </p>
                    <p className="text-xs text-[var(--md-on-surface-variant)] m-0">
                      Deleted items stay here for 30 days so you can restore anytime.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <span className="text-[12.5px] text-[var(--md-on-surface-variant)]">
                        Auto-removed after 30 days
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (!confirmEmpty) {
                            triggerHaptic('tick');
                            setConfirmEmpty(true);
                            return;
                          }
                          onEmptyTrash();
                          setConfirmEmpty(false);
                        }}
                        className="min-h-[34px] px-3 rounded-full text-xs font-semibold cursor-pointer transition-colors"
                        style={{
                          backgroundColor: confirmEmpty
                            ? 'var(--md-owe-bg)'
                            : 'var(--md-surface-container-high)',
                          color: confirmEmpty ? 'var(--md-owe-fg)' : 'var(--md-on-surface-variant)',
                        }}
                      >
                        {confirmEmpty ? 'Tap again to empty' : 'Empty trash'}
                      </button>
                    </div>

                    <div className="flex flex-col gap-[3px]">
                      {rows.map((row, idx) => (
                        <div
                          key={`${row.kind}_${row.id}`}
                          className={`matte-well px-4 py-3 ${getGroupedCardRadiusClass(idx, rows.length)} flex items-center justify-between gap-3`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-[14.5px] text-[var(--md-on-surface)] truncate">
                              {row.title}
                            </div>
                            <div className="text-[12px] text-[var(--md-on-surface-variant)] tabular-nums mt-0.5 truncate">
                              {row.subtitle}
                              {row.amountLabel ? ` · ${row.amountLabel}` : ''}
                              {` · ${row.daysLeft}d left`}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.92 }}
                              transition={SPRING_SNAPPY}
                              onClick={() => {
                                if (row.kind === 'expense') onRestoreExpense(row.id);
                                else if (row.kind === 'settlement') onRestoreSettlement(row.id);
                                else onRestoreGroup(row.id);
                              }}
                              aria-label={`Restore ${row.title}`}
                              className="h-9 px-3 rounded-full bg-[var(--md-surface-container)] inline-flex items-center gap-1 text-xs font-semibold text-[var(--md-primary)] cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Restore</span>
                            </motion.button>
                            <button
                              type="button"
                              onClick={() => onDeleteForever(row.kind, row.id)}
                              aria-label={`Delete ${row.title} forever`}
                              className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] hover:text-[var(--md-owe-fg)] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </MotionSheet>
      )}
    </AnimatePresence>
  );
});

TrashSheet.displayName = 'TrashSheet';
