import React, { memo, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Check, ChevronDown, Copy, Share2, X } from 'lucide-react';
import type {
  CircleSimplificationPlan,
  CurrencySymbol,
  SmartOffsetPlan,
  ThemeId,
  ThemeMode,
} from '../types/ledger';
import { SPRING_SNAPPY } from '../design/motion';
import { getGroupedCardRadiusClass } from '../design/tokens';
import { formatCurrency } from '../engine/currency';
import { buildCirclePlanShareText } from '../engine/ledger';
import {
  ensureReceiptFonts,
  renderCircleReceiptPngBase64,
  shareReceiptWithImage,
} from '../engine/receiptImage';
import { MotionSheet } from './MotionSheet';
import { SegmentedPill } from './SegmentedPill';
import { triggerHaptic } from '../design/haptics';

interface CircleSimplifySheetProps {
  open: boolean;
  circlePlan: CircleSimplificationPlan;
  smartOffsetPlan: SmartOffsetPlan;
  currency: CurrencySymbol;
  themeId?: ThemeId;
  mode?: ThemeMode;
  onClose: () => void;
  onApplyCircleRewrite: () => void;
  onSettleTransfer: (
    fromId: string,
    toId: string,
    amount: number,
    note?: string,
    mode?: 'direct' | 'simplified',
  ) => void;
  onApplyUserOffset: (collectFriendId: string, payFriendId: string, amount: number) => void;
  onShowInfo: (msg: string) => void;
}

type SimplifyScope = 'group' | 'mine';

export const CircleSimplifySheet: React.FC<CircleSimplifySheetProps> = memo(({
  open,
  circlePlan,
  smartOffsetPlan,
  currency,
  themeId = 'monochrome-ink',
  mode = 'dark',
  onClose,
  onApplyCircleRewrite,
  onSettleTransfer,
  onApplyUserOffset,
  onShowInfo,
}) => {
  const [scope, setScope] = useState<SimplifyScope>('group');
  const [directExpanded, setDirectExpanded] = useState(false);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!open) return;
    setScope(circlePlan.hasPeerDebts || circlePlan.paymentsSaved > 0 ? 'group' : 'mine');
    setDirectExpanded(false);
  }, [open, circlePlan.hasPeerDebts, circlePlan.paymentsSaved]);

  const showScopeToggle = circlePlan.hasPeerDebts || smartOffsetPlan.suggestions.length > 0;
  const effectiveScope: SimplifyScope = !showScopeToggle ? 'group' : scope;

  const handleCopyPlan = async () => {
    const text = buildCirclePlanShareText(circlePlan, currency);
    try {
      await navigator.clipboard.writeText(text);
      triggerHaptic('confirm');
      onShowInfo('Group settle-up copied');
    } catch {
      onShowInfo(text);
    }
  };

  const handleSharePlan = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      await ensureReceiptFonts();
      const text = buildCirclePlanShareText(circlePlan, currency);
      const pngBase64 = renderCircleReceiptPngBase64(circlePlan, currency, { themeId, mode });
      if (!pngBase64) {
        triggerHaptic('reject');
        onShowInfo('Unable to render group receipt image');
        return;
      }
      const result = await shareReceiptWithImage({
        title: 'expend · Group settle-up',
        text,
        pngBase64,
        filename: 'expend-group-settle-up.png',
      });
      if (result === 'shared') {
        triggerHaptic('confirm');
      } else if (result === 'downloaded') {
        triggerHaptic('confirm');
        onShowInfo('Group receipt image saved');
      }
    } catch {
      triggerHaptic('reject');
      onShowInfo('Unable to open share sheet for receipt');
    } finally {
      setSharing(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <MotionSheet
          onClose={onClose}
          ariaLabelledBy="circle-simplify-title"
          maxHeightClass="max-h-[90dvh]"
        >
          {(dragControls) => (
            <>
              {/* Symmetrical Opaque Drag Header */}
              <div
                onPointerDown={(e) => dragControls.start(e)}
                className="px-5 pt-3 pb-3 shrink-0 touch-none select-none cursor-grab active:cursor-grabbing"
              >
                <div className="w-10 h-1 rounded-full matte-handle mx-auto mb-3.5" aria-hidden="true" />
                <div className="flex items-center justify-between gap-2 min-h-[36px]">
                  {circlePlan.simplifiedTransfers.length > 0 ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.92 }}
                        transition={SPRING_SNAPPY}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => void handleSharePlan()}
                        aria-label="Share group settle-up receipt"
                        className="w-10 h-10 rounded-full flex items-center justify-center matte-pill cursor-pointer shrink-0"
                      >
                        <Share2 className="w-4 h-4" />
                      </motion.button>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.92 }}
                        transition={SPRING_SNAPPY}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => void handleCopyPlan()}
                        aria-label="Copy group settle-up summary"
                        className="w-10 h-10 rounded-full flex items-center justify-center matte-pill cursor-pointer shrink-0"
                      >
                        <Copy className="w-4 h-4" />
                      </motion.button>
                    </div>
                  ) : (
                    <div className="w-9 shrink-0" aria-hidden="true" />
                  )}

                  <h2
                    id="circle-simplify-title"
                    className="font-display font-bold text-[17px] tracking-[-0.02em] text-[var(--md-on-surface)] m-0"
                  >
                    Simplify tabs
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
                    aria-label="Close simplify sheet"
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
                {showScopeToggle && (
                  <SegmentedPill
                    layoutId="circleSimplifyScope"
                    value={effectiveScope}
                    onChange={setScope}
                    options={[
                      { id: 'group', label: 'Group plan' },
                      { id: 'mine', label: 'Only mine' },
                    ]}
                  />
                )}

                {effectiveScope === 'group' ? (
                  circlePlan.simplifiedTransfers.length === 0 ? (
                    <div className="matte-well rounded-[24px] p-6 text-center space-y-1">
                      <p className="font-display font-semibold text-[15px] text-[var(--md-on-surface)] m-0">
                        All group tabs are square
                      </p>
                      <p className="text-xs text-[var(--md-on-surface-variant)] m-0">
                        Nothing left to simplify across you or friends.
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Impact Summary & Preserved Net Positions */}
                      <div className="matte-well rounded-[22px] p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="text-[12px] font-medium text-[var(--md-on-surface-variant)]">
                              Minimum transfers
                            </div>
                            <div className="font-display font-bold text-[18px] tracking-[-0.02em] text-[var(--md-on-surface)] tabular-nums mt-0.5">
                              {circlePlan.transfersBefore}{' '}
                              {circlePlan.transfersBefore === 1 ? 'tab' : 'tabs'} →{' '}
                              {circlePlan.transfersAfter}{' '}
                              {circlePlan.transfersAfter === 1 ? 'payment' : 'payments'}
                            </div>
                          </div>

                          {circlePlan.paymentsSaved > 0 && (
                            <span
                              className="px-2.5 py-1 rounded-full text-[11.5px] font-semibold tabular-nums shrink-0"
                              style={{
                                backgroundColor: 'var(--md-primary-container)',
                                color: 'var(--md-on-primary-container)',
                              }}
                            >
                              Saves {circlePlan.paymentsSaved}
                            </span>
                          )}
                        </div>

                        {circlePlan.netPositions.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {circlePlan.netPositions.map((pos) => (
                              <span
                                key={pos.id}
                                className="shrink-0 px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-[var(--md-surface-container)] tabular-nums"
                              >
                                <span className="text-[var(--md-on-surface-variant)]">
                                  {pos.name}{' '}
                                </span>
                                <span
                                  className="font-semibold"
                                  style={{
                                    color:
                                      pos.netBalance > 0
                                        ? 'var(--md-collect-fg)'
                                        : pos.netBalance < 0
                                          ? 'var(--md-owe-fg)'
                                          : 'var(--md-on-surface-variant)',
                                  }}
                                >
                                  {pos.netBalance > 0
                                    ? `+${formatCurrency(pos.netBalance, currency)}`
                                    : pos.netBalance < 0
                                      ? `−${formatCurrency(Math.abs(pos.netBalance), currency)}`
                                      : formatCurrency(0, currency)}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Simplified Payments List */}
                      <div className="flex flex-col gap-[3px]">
                        {circlePlan.simplifiedTransfers.map((tr, idx) => {
                          const radiusClass = getGroupedCardRadiusClass(
                            idx,
                            circlePlan.simplifiedTransfers.length,
                          );
                          return (
                            <div
                              key={tr.id}
                              className={`matte-well px-4 py-3.5 ${radiusClass} flex items-center justify-between gap-3`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="font-display font-semibold text-[15px] text-[var(--md-on-surface)] flex items-center gap-1.5 flex-wrap">
                                  <span
                                    style={{
                                      color:
                                        tr.fromId === 'me'
                                          ? 'var(--md-owe-fg)'
                                          : 'var(--md-on-surface)',
                                    }}
                                  >
                                    {tr.fromName}
                                  </span>
                                  <ArrowRight className="w-3.5 h-3.5 opacity-45 shrink-0" />
                                  <span
                                    style={{
                                      color:
                                        tr.toId === 'me'
                                          ? 'var(--md-collect-fg)'
                                          : 'var(--md-on-surface)',
                                    }}
                                  >
                                    {tr.toName}
                                  </span>
                                </div>
                                <div className="text-[12px] text-[var(--md-on-surface-variant)] mt-0.5 truncate">
                                  {tr.explanation}
                                </div>
                              </div>

                              <div className="flex items-center gap-2.5 shrink-0">
                                <span className="font-display font-bold text-[15.5px] tabular-nums text-[var(--md-on-surface)]">
                                  {formatCurrency(tr.amount, currency)}
                                </span>

                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.9 }}
                                  transition={SPRING_SNAPPY}
                                  onClick={() => {
                                    onSettleTransfer(
                                      tr.fromId,
                                      tr.toId,
                                      tr.amount,
                                      undefined,
                                      'simplified',
                                    );
                                  }}
                                  aria-label={`Mark ${tr.fromName} to ${tr.toName} ${formatCurrency(tr.amount, currency)} paid`}
                                  className="w-9 h-9 rounded-full bg-[var(--md-surface-container)] flex items-center justify-center cursor-pointer"
                                  style={{ color: 'var(--md-collect-fg)' }}
                                >
                                  <Check className="w-4 h-4" strokeWidth={2.5} />
                                </motion.button>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Primary Action: Rewrite Graph In-App Without False Cash Settlement */}
                      {circlePlan.paymentsSaved > 0 && (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97, borderRadius: '18px' }}
                          transition={SPRING_SNAPPY}
                          onClick={() => {
                            onApplyCircleRewrite();
                            onClose();
                          }}
                          className="primary-solid-btn w-full h-[52px] px-5 rounded-full font-display font-bold text-[15px] flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <span>
                            Simplify in app ({circlePlan.transfersBefore} →{' '}
                            {circlePlan.transfersAfter})
                          </span>
                        </motion.button>
                      )}

                      {/* Collapsible Raw Pairwise Debts Inspector */}
                      {circlePlan.rawEdges.length > 0 && (
                        <div className="pt-1 space-y-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('tick');
                              setDirectExpanded((v) => !v);
                            }}
                            aria-expanded={directExpanded}
                            className="w-full min-h-[38px] px-1 flex items-center justify-between text-[12.5px] font-medium text-[var(--md-on-surface-variant)] cursor-pointer"
                          >
                            <span>Direct balances ({circlePlan.rawEdges.length})</span>
                            <ChevronDown
                              className={`w-4 h-4 transition-transform duration-200 ${
                                directExpanded ? 'rotate-180' : ''
                              }`}
                            />
                          </button>

                          <AnimatePresence>
                            {directExpanded && (
                              <motion.div
                                initial={{ opacity: 0, y: -4, scaleY: 0.95 }}
                                animate={{ opacity: 1, y: 0, scaleY: 1 }}
                                exit={{ opacity: 0, y: -4, scaleY: 0.96 }}
                                transition={SPRING_SNAPPY}
                                style={{ transformOrigin: 'top center' }}
                                className="flex flex-col gap-[3px]"
                              >
                                {circlePlan.rawEdges.map((edge, idx) => {
                                  const radiusClass = getGroupedCardRadiusClass(
                                    idx,
                                    circlePlan.rawEdges.length,
                                  );
                                  return (
                                    <div
                                      key={`${edge.fromId}->${edge.toId}`}
                                      className={`matte-well px-4 py-3 ${radiusClass} flex items-center justify-between gap-3`}
                                    >
                                      <div className="text-[13.5px] font-medium text-[var(--md-on-surface)] flex items-center gap-1.5 min-w-0 truncate">
                                        <span>{edge.fromName}</span>
                                        <span className="text-[var(--md-on-surface-variant)] text-xs">
                                          owes
                                        </span>
                                        <span>{edge.toName}</span>
                                      </div>

                                      <div className="flex items-center gap-2 shrink-0">
                                        <span className="font-display font-semibold text-[14px] tabular-nums text-[var(--md-on-surface-variant)]">
                                          {formatCurrency(edge.amount, currency)}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onSettleTransfer(
                                              edge.fromId,
                                              edge.toId,
                                              edge.amount,
                                              undefined,
                                              'direct',
                                            )
                                          }
                                          aria-label={`Settle ${edge.fromName} owes ${edge.toName} ${formatCurrency(edge.amount, currency)}`}
                                          className="w-8 h-8 rounded-full bg-[var(--md-surface-container)] flex items-center justify-center cursor-pointer text-[var(--md-on-surface-variant)] hover:text-[var(--md-collect-fg)]"
                                        >
                                          <Check className="w-3.5 h-3.5" strokeWidth={2.4} />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      )}
                    </>
                  )
                ) : smartOffsetPlan.suggestions.length === 0 ? (
                  <div className="matte-well rounded-[24px] p-6 text-center space-y-1">
                    <p className="font-display font-semibold text-[15px] text-[var(--md-on-surface)] m-0">
                      No direct user offsets right now
                    </p>
                    <p className="text-xs text-[var(--md-on-surface-variant)] m-0">
                      You need both open To Pay and To Collect tabs for a direct relay. Switch to
                      Group plan for full circle math.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-[3px]">
                    {smartOffsetPlan.suggestions.map((swap, idx) => {
                      const radiusClass = getGroupedCardRadiusClass(
                        idx,
                        smartOffsetPlan.suggestions.length,
                      );
                      const outcomeText =
                        swap.collectAfter === 0 && swap.payAfter === 0
                          ? 'to settle both tabs'
                          : swap.collectAfter === 0
                            ? `to clear ${swap.collectFrom.friend.name}'s tab`
                            : `to reduce ${swap.payTo.friend.name}'s balance`;
                      return (
                        <div
                          key={swap.id}
                          className={`matte-well p-4 ${radiusClass} flex items-center justify-between gap-3`}
                        >
                          <p className="text-[13px] leading-snug text-[var(--md-on-surface-variant)] m-0 min-w-0 flex-1">
                            Have{' '}
                            <strong className="text-[var(--md-on-surface)] font-semibold">
                              {swap.collectFrom.friend.name}
                            </strong>{' '}
                            pay{' '}
                            <strong className="text-[var(--md-on-surface)] font-semibold">
                              {swap.payTo.friend.name}{' '}
                              <span className="tabular-nums">
                                {formatCurrency(swap.amount, currency)}
                              </span>
                            </strong>{' '}
                            directly {outcomeText}.
                          </p>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.95 }}
                            transition={SPRING_SNAPPY}
                            onClick={() => {
                              onApplyUserOffset(
                                swap.collectFrom.friend.id,
                                swap.payTo.friend.id,
                                swap.amount,
                              );
                            }}
                            className="primary-solid-btn min-h-[36px] px-3.5 rounded-full text-xs font-semibold cursor-pointer shrink-0"
                          >
                            Apply
                          </motion.button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </MotionSheet>
      )}
    </AnimatePresence>
  );
});

CircleSimplifySheet.displayName = 'CircleSimplifySheet';
