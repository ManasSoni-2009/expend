import React, { memo, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  Check,
  Edit3,
  History,
  MessageSquare,
  Send,
  X,
} from 'lucide-react';
import type { CurrencySymbol, Expense, Friend } from '../types/ledger';
import { formatCurrency } from '../engine/currency';
import { formatRelativeDateLabel } from '../engine/ledger';
import { formatFxCaption } from '../engine/fxService';
import { formatWithCurrencyCode } from '../engine/currencies';
import { loadReceiptPhotoUrl } from '../engine/receiptStore';
import { SPRING_SNAPPY } from '../design/motion';
import { triggerHaptic } from '../design/haptics';
import { keepInputVisible } from '../hooks/useViewportKeyboard';
import { CategoryBadge } from './CategoryBadge';
import { MotionSheet } from './MotionSheet';

interface ExpenseDetailSheetProps {
  expense: Expense | null;
  friends: Friend[];
  currency: CurrencySymbol;
  groupName?: string | null;
  onClose: () => void;
  onEdit: (expense: Expense) => void;
  onAddComment: (expenseId: string, body: string, disputeFlag: boolean) => void;
  onResolveDispute: (expenseId: string) => void;
}

export const ExpenseDetailSheet: React.FC<ExpenseDetailSheetProps> = memo(({
  expense,
  friends,
  currency,
  groupName,
  onClose,
  onEdit,
  onAddComment,
  onResolveDispute,
}) => {
  const [commentText, setCommentText] = useState('');
  const [flagMismatch, setFlagMismatch] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);

  useEffect(() => {
    setCommentText('');
    setFlagMismatch(false);
    setShowHistory(false);
    let active = true;
    let createdUrl: string | null = null;
    if (expense?.receipt?.storageKey) {
      void loadReceiptPhotoUrl(expense.receipt.storageKey).then((url) => {
        if (!active) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setReceiptUrl(url);
      });
    } else {
      setReceiptUrl(null);
    }
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [expense?.id, expense?.receipt?.storageKey]);

  const friendName = (id: string) =>
    id === 'me' ? 'You' : friends.find((f) => f.id === id)?.name ?? 'Friend';

  const handlePost = (e: React.FormEvent) => {
    e.preventDefault();
    if (!expense || !commentText.trim()) return;
    onAddComment(expense.id, commentText, flagMismatch);
    setCommentText('');
    setFlagMismatch(false);
  };

  return (
    <AnimatePresence>
      {expense && (
        <MotionSheet
          onClose={onClose}
          ariaLabelledBy="expense-detail-title"
          maxHeightClass="max-h-[89dvh]"
        >
          {(dragControls) => (
            <>
              <div
                onPointerDown={(e) => dragControls.start(e)}
                className="px-5 pt-3 pb-3 shrink-0 touch-none select-none cursor-grab active:cursor-grabbing"
              >
                <div className="w-10 h-1 rounded-full matte-handle mx-auto mb-3.5" aria-hidden="true" />
                <div className="flex items-center justify-between gap-2 min-h-[36px]">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    transition={SPRING_SNAPPY}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      triggerHaptic('tick');
                      onClose();
                      onEdit(expense);
                    }}
                    className="min-h-[36px] px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold matte-pill cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </motion.button>

                  <h2
                    id="expense-detail-title"
                    className="font-display font-bold text-[17px] tracking-[-0.02em] text-[var(--md-on-surface)] m-0 truncate"
                  >
                    Details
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
                    aria-label="Close expense details"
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
                {/* Hero Header */}
                <div className="matte-well rounded-[24px] p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <CategoryBadge category={expense.category} size="md" />
                      <div className="min-w-0">
                        <div className="font-display font-bold text-[18px] text-[var(--md-on-surface)] truncate">
                          {expense.title}
                        </div>
                        <div className="text-[12px] text-[var(--md-on-surface-variant)] mt-0.5 truncate">
                          {formatRelativeDateLabel(expense.dateISO)}
                          {groupName ? ` · ${groupName}` : ''}
                          {expense.revision && expense.revision > 1 ? ` · Rev ${expense.revision}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-display font-extrabold text-[22px] tabular-nums text-[var(--md-on-surface)]">
                        {formatCurrency(expense.totalAmount, currency)}
                      </div>
                      <div className="text-[11px] text-[var(--md-on-surface-variant)] tabular-nums">
                        Your share {formatCurrency(expense.myShare, currency)}
                      </div>
                    </div>
                  </div>

                  {expense.originalCurrency && expense.originalTotalAmount !== undefined && expense.fxRate && (
                    <div className="text-[12px] text-[var(--md-on-surface-variant)] pt-2 border-t border-[color-mix(in_srgb,var(--md-on-surface)_8%,transparent)] tabular-nums">
                      Original receipt: <strong className="text-[var(--md-on-surface)]">{formatWithCurrencyCode(expense.originalTotalAmount, expense.originalCurrency)}</strong> · {formatFxCaption(expense.fxRate)}
                    </div>
                  )}

                  {expense.payers && expense.payers.length > 0 && (
                    <div className="pt-2 border-t border-[color-mix(in_srgb,var(--md-on-surface)_8%,transparent)] space-y-1">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--md-on-surface-variant)]">
                        Paid by
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {expense.payers.map((p) => (
                          <span
                            key={p.participantId}
                            className="px-2.5 py-1 rounded-full text-xs font-medium card-surface text-[var(--md-on-surface)] tabular-nums"
                          >
                            {friendName(p.participantId)} · {formatCurrency(p.amount, currency)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {expense.notes && (
                    <p className="text-[13px] text-[var(--md-on-surface-variant)] m-0 pt-2 border-t border-[color-mix(in_srgb,var(--md-on-surface)_8%,transparent)]">
                      {expense.notes}
                    </p>
                  )}

                  {expense.hasOpenDispute && (
                    <div
                      className="rounded-[14px] px-3 py-2 flex items-center justify-between gap-2"
                      style={{ background: 'var(--md-owe-bg)', color: 'var(--md-owe-fg)' }}
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>Mismatch flagged</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onResolveDispute(expense.id)}
                        className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[var(--md-surface-container)] text-[var(--md-on-surface)] cursor-pointer inline-flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" />
                        Resolve
                      </button>
                    </div>
                  )}
                </div>

                {/* Optional Local Bill Photo Preview */}
                {receiptUrl && (
                  <div className="matte-well rounded-[22px] p-2 overflow-hidden">
                    <img
                      src={receiptUrl}
                      alt="Attached receipt"
                      className="w-full max-h-[260px] object-contain rounded-[16px]"
                    />
                  </div>
                )}

                {/* Edit History Accordion */}
                {expense.history && expense.history.length > 0 && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('tick');
                        setShowHistory((v) => !v);
                      }}
                      className="w-full px-1 flex items-center justify-between text-[12.5px] font-medium text-[var(--md-on-surface-variant)] cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <History className="w-3.5 h-3.5" />
                        <span>Edit history ({expense.history.length})</span>
                      </span>
                      <span className="text-[11px] text-[var(--md-primary)] font-semibold">
                        {showHistory ? 'Hide' : 'Show'}
                      </span>
                    </button>

                    {showHistory && (
                      <div className="matte-well rounded-[20px] p-3.5 space-y-2.5">
                        {[...expense.history].reverse().map((rev) => (
                          <div key={rev.id} className="text-[12px] space-y-0.5">
                            <div className="font-semibold text-[var(--md-on-surface)]">
                              {rev.actorName} · {rev.summary}
                            </div>
                            <div className="text-[11px] text-[var(--md-on-surface-variant)] tabular-nums">
                              {new Date(rev.at).toLocaleString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                hour: 'numeric',
                                minute: '2-digit',
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Bilateral Discussion / Comments */}
                <div className="space-y-2.5">
                  <div className="px-1 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--md-on-surface-variant)]">
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Notes &amp; comments ({expense.comments?.length ?? 0})</span>
                  </div>

                  {expense.comments && expense.comments.length > 0 && (
                    <div className="space-y-2">
                      {expense.comments.map((c) => (
                        <div
                          key={c.id}
                          className="matte-well rounded-[18px] px-3.5 py-2.5 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-[var(--md-on-surface)]">
                              {c.authorName}
                            </span>
                            <span className="text-[var(--md-on-surface-variant)] tabular-nums">
                              {c.disputeFlag && !c.resolvedAt ? 'Flagged · ' : ''}
                              {new Date(c.createdAt).toLocaleTimeString('en-US', {
                                hour: 'numeric',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <p className="text-[13px] text-[var(--md-on-surface)] m-0 leading-snug">
                            {c.body}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  <form onSubmit={handlePost} className="space-y-2">
                    <div className="focus-ring-field matte-well rounded-[20px] pl-3.5 pr-1.5 py-1 flex items-center gap-2">
                      <input
                        type="text"
                        value={commentText}
                        onFocus={(e) => keepInputVisible(e.currentTarget)}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="Add a note or question…"
                        className="flex-1 min-w-0 min-h-[40px] bg-transparent text-[13.5px] text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)] border-0 outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!commentText.trim()}
                        aria-label="Send comment"
                        className="w-9 h-9 rounded-full primary-solid-btn flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('tick');
                        setFlagMismatch((v) => !v);
                      }}
                      className="min-h-[30px] px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      style={{
                        backgroundColor: flagMismatch
                          ? 'var(--md-owe-bg)'
                          : 'var(--md-surface-container-high)',
                        color: flagMismatch ? 'var(--md-owe-fg)' : 'var(--md-on-surface-variant)',
                      }}
                    >
                      <AlertCircle className="w-3 h-3" />
                      <span>Flag mismatch</span>
                    </button>
                  </form>
                </div>
              </div>
            </>
          )}
        </MotionSheet>
      )}
    </AnimatePresence>
  );
});

ExpenseDetailSheet.displayName = 'ExpenseDetailSheet';
