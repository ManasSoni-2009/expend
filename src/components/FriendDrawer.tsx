import React, { memo, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  HandCoins,
  Link2,
  Share2,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CrossGroupFriendEntry,
  CurrencySymbol,
  FriendLedger,
  PeerFriendBalance,
  ThemeId,
  ThemeMode,
} from '../types/ledger';
import { SPRING_SNAPPY } from '../design/motion';
import { getFriendAvatarStyle, getGroupedCardRadiusClass } from '../design/tokens';
import { formatCurrency, toPaise } from '../engine/currency';
import { buildWhatsAppSummaryNote, formatRelativeDateLabel } from '../engine/ledger';
import { buildUpiPayUri, isValidUpiId, openUpiPaymentUri } from '../engine/upi';
import { buildFriendSnapshotPayload, createShareSnapshotUrl } from '../engine/shareSnapshot';
import {
  ensureReceiptFonts,
  renderFriendReceiptPngBase64,
  shareReceiptWithImage,
} from '../engine/receiptImage';
import { AnimatedAmount } from './AnimatedAmount';
import { MotionSheet } from './MotionSheet';
import { triggerHaptic } from '../design/haptics';
import { keepInputVisible } from '../hooks/useViewportKeyboard';

interface FriendDrawerProps {
  ledger: FriendLedger | null;
  peerBalances?: PeerFriendBalance[];
  crossGroupEntries?: CrossGroupFriendEntry[];
  currency: CurrencySymbol;
  themeId?: ThemeId;
  mode: ThemeMode;
  myUpiId?: string;
  myDisplayName?: string;
  onClose: () => void;
  onSettle: (friendId: string, netBalance: number, partialAmount?: number, note?: string) => void;
  onSettlePeer?: (fromId: string, toId: string, amount: number, note?: string) => void;
  onDeleteSettlement: (settlementId: string) => void;
  onEditExpense?: (expenseId: string) => void;
  onUpdateFriendUpi?: (friendId: string, upiId: string) => void;
  onUpdateFriendSplitRatio?: (friendId: string, ratio: number | undefined) => void;
  onBeginUpiConfirm?: (info: { friendId: string; friendName: string; amount: number; upiId: string }) => void;
  onExportFriendCsv?: (friendId: string) => void;
  onShowInfo: (msg: string) => void;
}

export const FriendDrawer: React.FC<FriendDrawerProps> = memo(({
  ledger,
  peerBalances = [],
  crossGroupEntries = [],
  currency,
  themeId = 'monochrome-ink',
  mode,
  myUpiId,
  myDisplayName,
  onClose,
  onSettle,
  onSettlePeer,
  onDeleteSettlement,
  onEditExpense,
  onUpdateFriendUpi,
  onUpdateFriendSplitRatio,
  onBeginUpiConfirm,
  onExportFriendCsv,
  onShowInfo,
}) => {
  const [partialOpen, setPartialOpen] = useState(false);
  const [partialInput, setPartialInput] = useState('');
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [upiEditOpen, setUpiEditOpen] = useState(false);
  const [upiDraft, setUpiDraft] = useState('');
  const [ratioDraft, setRatioDraft] = useState('');
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [breakdownExpanded, setBreakdownExpanded] = useState(false);
  const settleLockRef = useRef(false);

  useEffect(() => {
    setPartialOpen(false);
    setPartialInput('');
    setShareMenuOpen(false);
    setUpiEditOpen(false);
    setUpiDraft(ledger?.friend.upiId ?? '');
    setRatioDraft(
      ledger?.friend.defaultSplitRatioWithMe ? String(ledger.friend.defaultSplitRatioWithMe) : '',
    );
    setCopied(false);
    setBreakdownExpanded(false);
    settleLockRef.current = false;
  }, [ledger?.friend.id, ledger?.netBalance, ledger?.friend.upiId, ledger?.friend.defaultSplitRatioWithMe]);

  const handleFullSettleClick = () => {
    if (!ledger || settleLockRef.current) return;
    settleLockRef.current = true;
    onSettle(ledger.friend.id, ledger.netBalance);
    window.setTimeout(() => {
      settleLockRef.current = false;
    }, 500);
  };

  const handlePayViaUpi = () => {
    if (!ledger || ledger.status !== 'to_pay' || !ledger.friend.upiId || !isValidUpiId(ledger.friend.upiId)) {
      setUpiEditOpen(true);
      return;
    }
    const amt = Math.abs(ledger.netBalance);
    const uri = buildUpiPayUri({
      pa: ledger.friend.upiId,
      pn: ledger.friend.name,
      am: amt,
      tn: `expend settlement`,
    });
    const launched = openUpiPaymentUri(uri);
    if (launched) {
      onBeginUpiConfirm?.({
        friendId: ledger.friend.id,
        friendName: ledger.friend.name,
        amount: amt,
        upiId: ledger.friend.upiId,
      });
    } else {
      onShowInfo('No UPI app available');
    }
  };

  const handleShareSnapshotLink = async () => {
    if (!ledger) return;
    setShareMenuOpen(false);
    const payload = buildFriendSnapshotPayload(ledger, currency, { myUpiId, myDisplayName });
    const url = await createShareSnapshotUrl(payload);
    try {
      await navigator.clipboard.writeText(url);
      triggerHaptic('confirm');
      onShowInfo('Read-only receipt link copied');
    } catch {
      onShowInfo('Unable to copy link');
    }
  };

  const handleCopyNote = async () => {
    if (!ledger) return;
    setShareMenuOpen(false);
    const upiUri =
      currency === '₹' && toPaise(ledger.netBalance) > 0 && myUpiId && isValidUpiId(myUpiId)
        ? buildUpiPayUri({
            pa: myUpiId,
            pn: myDisplayName || 'expend',
            am: ledger.netBalance,
            tn: `expend ${ledger.friend.name}`,
          })
        : null;
    const text = buildWhatsAppSummaryNote(ledger, currency, { upiUri });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      triggerHaptic('confirm');
      onShowInfo('Summary copied for WhatsApp / UPI');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onShowInfo(text);
    }
  };

  const handleNativeShare = async () => {
    if (!ledger || sharing) return;
    setShareMenuOpen(false);
    setSharing(true);
    try {
      await ensureReceiptFonts();
      const upiUri =
        currency === '₹' && toPaise(ledger.netBalance) > 0 && myUpiId && isValidUpiId(myUpiId)
          ? buildUpiPayUri({
              pa: myUpiId,
              pn: myDisplayName || 'expend',
              am: ledger.netBalance,
              tn: `expend ${ledger.friend.name}`,
            })
          : null;
      const text = buildWhatsAppSummaryNote(ledger, currency, { upiUri });
      const pngBase64 = renderFriendReceiptPngBase64(ledger, currency, {
        themeId,
        mode,
        myUpiId,
        myDisplayName,
      });
      if (!pngBase64) {
        triggerHaptic('reject');
        onShowInfo('Unable to render receipt image');
        return;
      }
      const slug = ledger.friend.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const result = await shareReceiptWithImage({
        title: `expend · ${ledger.friend.name}`,
        text,
        pngBase64,
        filename: `expend-${slug || 'friend'}-breakdown.png`,
      });
      if (result === 'shared') {
        triggerHaptic('confirm');
      } else if (result === 'downloaded') {
        triggerHaptic('confirm');
        onShowInfo('Receipt image saved');
      }
    } catch {
      triggerHaptic('reject');
      onShowInfo('Unable to open share sheet for receipt');
    } finally {
      setSharing(false);
    }
  };

  const handlePartialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ledger || settleLockRef.current) return;
    const amt = parseFloat(partialInput);
    const maxAmt = Math.abs(ledger.netBalance);
    if (!Number.isFinite(amt) || toPaise(amt) <= 0) return;
    settleLockRef.current = true;
    onSettle(ledger.friend.id, ledger.netBalance, Math.min(amt, maxAmt), 'Partial settlement');
    setPartialOpen(false);
    setPartialInput('');
    window.setTimeout(() => {
      settleLockRef.current = false;
    }, 500);
  };

  return (
    <AnimatePresence>
      {ledger && (
        <MotionSheet
          onClose={onClose}
          ariaLabelledBy="friend-drawer-title"
          maxHeightClass="max-h-[89dvh]"
        >
          {(dragControls) => (
            <>
              {/* Draggable Centered Hero Header (buttons below sit outside drag capture) */}
              <div className="relative px-5 pt-3 pb-4 shrink-0">
                <div
                  onPointerDown={(e) => dragControls.start(e)}
                  className="touch-none select-none cursor-grab active:cursor-grabbing"
                >
                  <div className="w-10 h-1 rounded-full matte-handle mx-auto mb-5" aria-hidden="true" />

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    transition={SPRING_SNAPPY}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      triggerHaptic('tick');
                      onClose();
                    }}
                    aria-label="Close friend details"
                    className="absolute top-4 right-5 w-9 h-9 rounded-full flex items-center justify-center matte-pill cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </motion.button>

                  {/* Header Avatar (Circular flat tone) */}
                  <div className="flex flex-col items-center text-center">
                    <div
                      className="w-14 h-14 rounded-full flex items-center justify-center font-display font-bold text-[22px]"
                      style={getFriendAvatarStyle(ledger.friend.colorToken, mode)}
                    >
                      {ledger.friend.name.charAt(0).toUpperCase()}
                    </div>

                    <h2
                      id="friend-drawer-title"
                      className="font-display font-bold text-[22px] tracking-[-0.02em] leading-tight text-[var(--md-on-surface)] mt-3 mb-0"
                    >
                      {ledger.friend.name}
                    </h2>

                    <div className="mt-1.5 text-[14.5px] font-semibold">
                      {ledger.status === 'to_pay' ? (
                        <span style={{ color: 'var(--md-owe-fg)' }}>
                          You owe {ledger.friend.name}{' '}
                          <AnimatedAmount value={Math.abs(ledger.netBalance)} currency={currency} />
                        </span>
                      ) : ledger.status === 'to_collect' ? (
                        <span style={{ color: 'var(--md-collect-fg)' }}>
                          {ledger.friend.name} owes you{' '}
                          <AnimatedAmount value={ledger.netBalance} currency={currency} />
                        </span>
                      ) : (
                        <span style={{ color: 'var(--md-collect-fg)' }}>
                          Square · No open balance
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Clean Expressive Action Bar (Never intercepts tap for sheet drag) */}
                <div className="mt-5 flex flex-col gap-2.5">
                  {ledger.status !== 'settled' && (
                    <div className="flex items-center gap-2">
                      {ledger.status === 'to_pay' && currency === '₹' && ledger.friend.upiId && isValidUpiId(ledger.friend.upiId) ? (
                        <>
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.96, borderRadius: '18px' }}
                            transition={SPRING_SNAPPY}
                            onClick={handlePayViaUpi}
                            className="primary-solid-btn flex-1 min-h-[48px] px-4 rounded-full font-display font-bold text-[14px] whitespace-nowrap flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Smartphone className="w-4 h-4 shrink-0" />
                            <span>Pay {formatCurrency(Math.abs(ledger.netBalance), currency)} via UPI</span>
                          </motion.button>
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.95 }}
                            transition={SPRING_SNAPPY}
                            onClick={handleFullSettleClick}
                            aria-label="Mark settled"
                            className="w-12 h-12 rounded-full matte-pill flex items-center justify-center cursor-pointer shrink-0"
                          >
                            <Check className="w-4 h-4" strokeWidth={2.5} />
                          </motion.button>
                        </>
                      ) : (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96, borderRadius: '18px' }}
                          transition={SPRING_SNAPPY}
                          onClick={handleFullSettleClick}
                          className="primary-solid-btn flex-1 min-h-[48px] px-4 rounded-full font-display font-bold text-[14px] whitespace-nowrap flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-4 h-4 shrink-0" strokeWidth={2.5} />
                          <span>Settle {formatCurrency(Math.abs(ledger.netBalance), currency)}</span>
                        </motion.button>
                      )}

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => {
                          triggerHaptic('tick');
                          setPartialOpen((v) => !v);
                        }}
                        className="min-h-[48px] px-3.5 rounded-full font-semibold text-[13.5px] whitespace-nowrap flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0"
                        style={{
                          backgroundColor: partialOpen
                            ? 'var(--md-primary-container)'
                            : 'var(--md-surface-container-high)',
                          color: partialOpen
                            ? 'var(--md-on-primary-container)'
                            : 'var(--md-on-surface)',
                        }}
                      >
                        <HandCoins className="w-4 h-4 shrink-0" />
                        <span>Partial</span>
                      </motion.button>
                    </div>
                  )}

                  <div className="relative flex items-center gap-2">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.97 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => {
                        triggerHaptic('tick');
                        setShareMenuOpen((v) => !v);
                      }}
                      aria-expanded={shareMenuOpen}
                      aria-label="Share breakdown options"
                      className="flex-1 min-h-[46px] px-4 rounded-full font-semibold text-[13.5px] flex items-center justify-center gap-2 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--md-primary-container)',
                        color: 'var(--md-on-primary-container)',
                      }}
                    >
                      <Share2 className="w-4 h-4 shrink-0" />
                      <span>{copied ? 'Copied!' : 'Share receipt'}</span>
                    </motion.button>

                    {currency === '₹' && onUpdateFriendUpi && (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => {
                          triggerHaptic('tick');
                          setUpiEditOpen((v) => !v);
                        }}
                        className="min-h-[46px] px-3.5 rounded-full font-semibold text-[13px] matte-pill flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        <span>{ledger.friend.upiId ? 'UPI' : 'Add UPI'}</span>
                      </motion.button>
                    )}

                    <AnimatePresence>
                      {shareMenuOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: -6, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -4, scale: 0.96 }}
                          transition={SPRING_SNAPPY}
                          className="opaque-popover absolute left-0 right-0 top-[52px] z-30 rounded-[22px] p-1.5 space-y-0.5"
                        >
                          <button
                            type="button"
                            onClick={() => void handleNativeShare()}
                            className="w-full min-h-[44px] px-3.5 rounded-[16px] flex items-center gap-3 text-left text-[13.5px] font-medium text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)] cursor-pointer"
                          >
                            <Share2 className="w-4 h-4 text-[var(--md-primary)] shrink-0" />
                            <span>Receipt image{currency === '₹' && myUpiId ? ' with UPI QR' : ''}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleShareSnapshotLink()}
                            className="w-full min-h-[44px] px-3.5 rounded-[16px] flex items-center gap-3 text-left text-[13.5px] font-medium text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)] cursor-pointer"
                          >
                            <Link2 className="w-4 h-4 text-[var(--md-primary)] shrink-0" />
                            <span>Read-only web link</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopyNote()}
                            className="w-full min-h-[44px] px-3.5 rounded-[16px] flex items-center gap-3 text-left text-[13.5px] font-medium text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)] cursor-pointer"
                          >
                            <Copy className="w-4 h-4 text-[var(--md-on-surface-variant)] shrink-0" />
                            <span>Copy WhatsApp / UPI text</span>
                          </button>
                          {onExportFriendCsv && (
                            <button
                              type="button"
                              onClick={() => {
                                setShareMenuOpen(false);
                                onExportFriendCsv(ledger.friend.id);
                              }}
                              className="w-full min-h-[44px] px-3.5 rounded-[16px] flex items-center gap-3 text-left text-[13.5px] font-medium text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)] cursor-pointer"
                            >
                              <Download className="w-4 h-4 text-[var(--md-on-surface-variant)] shrink-0" />
                              <span>Export CSV</span>
                            </button>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  <AnimatePresence>
                    {upiEditOpen && onUpdateFriendUpi && (
                      <motion.form
                        initial={{ opacity: 0, y: -4, scaleY: 0.94 }}
                        animate={{ opacity: 1, y: 0, scaleY: 1 }}
                        exit={{ opacity: 0, y: -4, scaleY: 0.96 }}
                        transition={SPRING_SNAPPY}
                        style={{ transformOrigin: 'top center' }}
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!ledger || !onUpdateFriendUpi) return;
                          const trimmed = upiDraft.trim().toLowerCase();
                          if (trimmed && !isValidUpiId(trimmed)) {
                            triggerHaptic('reject');
                            onShowInfo('Enter a valid UPI ID (e.g. name@okaxis)');
                            return;
                          }
                          const upiChanged = trimmed !== (ledger.friend.upiId ?? '');
                          if (upiChanged) {
                            onUpdateFriendUpi(ledger.friend.id, trimmed);
                          }
                          let ratioSaved = false;
                          if (onUpdateFriendSplitRatio) {
                            const r = parseFloat(ratioDraft);
                            const nextRatio =
                              ratioDraft.trim() && Number.isFinite(r) && r > 0 && r < 100
                                ? Math.round(r)
                                : undefined;
                            if (nextRatio !== ledger.friend.defaultSplitRatioWithMe) {
                              onUpdateFriendSplitRatio(ledger.friend.id, nextRatio);
                              ratioSaved = true;
                            }
                          }
                          setUpiEditOpen(false);
                          if (upiChanged && ratioSaved) onShowInfo('UPI & default ratio saved');
                          else if (upiChanged) onShowInfo(trimmed ? 'UPI ID saved' : 'UPI ID removed');
                          else if (ratioSaved) onShowInfo('Default split ratio saved');
                        }}
                        className="rounded-[18px] p-2 matte-well space-y-2"
                      >
                        <div className="focus-ring-field rounded-[12px] card-surface flex items-center gap-2 pr-1.5">
                          <input
                            type="text"
                            autoFocus
                            value={upiDraft}
                            onFocus={(e) => keepInputVisible(e.currentTarget)}
                            onChange={(e) => setUpiDraft(e.target.value)}
                            placeholder={`${ledger.friend.name.toLowerCase()}@okaxis`}
                            aria-label={`${ledger.friend.name} UPI ID`}
                            className="flex-1 min-w-0 min-h-[38px] px-3 bg-transparent text-[13.5px] text-[var(--md-on-surface)] border-0 outline-none"
                          />
                          <button
                            type="submit"
                            className="min-h-[32px] px-3 rounded-[10px] text-xs font-bold primary-solid-btn cursor-pointer shrink-0"
                          >
                            Save
                          </button>
                        </div>
                        {onUpdateFriendSplitRatio && (
                          <div className="flex items-center justify-between gap-2 px-1 text-[11.5px] text-[var(--md-on-surface-variant)]">
                            <span>Default 1-on-1 split (Your %)</span>
                            <input
                              type="number"
                              min={1}
                              max={99}
                              inputMode="numeric"
                              value={ratioDraft}
                              onChange={(e) => setRatioDraft(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
                              placeholder="50"
                              aria-label="Default split ratio percentage"
                              className="w-16 min-h-[30px] px-2 rounded-[10px] card-surface text-right font-display font-bold text-xs tabular-nums text-[var(--md-on-surface)] border-0 outline-none"
                            />
                          </div>
                        )}
                      </motion.form>
                    )}
                  </AnimatePresence>
                </div>

              {/* Partial Settlement Inline Input (GPU transform expansion) */}
              <AnimatePresence>
                {partialOpen && ledger.status !== 'settled' && (
                  <motion.form
                    initial={{ opacity: 0, y: -6, scaleY: 0.94 }}
                    animate={{ opacity: 1, y: 0, scaleY: 1 }}
                    exit={{ opacity: 0, y: -4, scaleY: 0.96 }}
                    transition={SPRING_SNAPPY}
                    style={{ transformOrigin: 'top center' }}
                    onSubmit={handlePartialSubmit}
                    className="mt-3"
                  >
                    <div className="focus-ring-field rounded-[20px] p-2 matte-well flex items-center gap-2">
                      <span className="pl-2 font-display font-bold text-lg text-[var(--md-on-surface-variant)]">
                        {currency}
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0.01"
                        max={Math.abs(ledger.netBalance)}
                        autoFocus
                        value={partialInput}
                        onFocus={(e) => keepInputVisible(e.currentTarget)}
                        onChange={(e) => setPartialInput(e.target.value)}
                        placeholder={`Up to ${Math.abs(ledger.netBalance)}`}
                        aria-label="Partial settlement amount"
                        className="flex-1 min-w-0 min-h-[44px] bg-transparent text-base font-display font-bold tabular-nums text-[var(--md-on-surface)] border-0 outline-none"
                      />
                      <button
                        type="submit"
                        className="min-h-[44px] px-4 rounded-[14px] text-sm font-bold cursor-pointer shrink-0"
                        style={{
                          background: 'var(--md-primary)',
                          color: 'var(--md-on-primary)',
                        }}
                      >
                        Record
                      </button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>
            </div>

            {/* Scrollable Mutual Breakdown & Dot-Connected Itemized Timeline */}
            <div
              className="flex-1 overflow-y-auto no-scrollbar smooth-scroll px-5 pt-1 space-y-4"
              style={{ paddingBottom: 'max(1.75rem, var(--safe-bottom))' }}
            >
              {/* Cross-Group Net Rollup Card (shown strictly when friend spans >=1 group) */}
              {crossGroupEntries.length > 0 && crossGroupEntries.some((e) => e.groupId !== null) && (
                <div className="rounded-[22px] p-3.5 matte-well space-y-2">
                  <div className="text-[12px] font-semibold text-[var(--md-on-surface-variant)] px-0.5">
                    Across groups &amp; direct tabs
                  </div>
                  <div className="space-y-1.5">
                    {crossGroupEntries.map((entry) => {
                      const pos = entry.netBalance > 0;
                      return (
                        <div
                          key={entry.groupId ?? 'direct'}
                          className="flex items-center justify-between gap-2 text-[13px] px-0.5"
                        >
                          <span className="text-[var(--md-on-surface)] truncate">{entry.label}</span>
                          <span
                            className="font-display font-bold tabular-nums shrink-0"
                            style={{ color: pos ? 'var(--md-collect-fg)' : 'var(--md-owe-fg)' }}
                          >
                            {pos ? '+' : '−'}
                            {formatCurrency(Math.abs(entry.netBalance), currency)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {ledger.status !== 'settled' &&
                (() => {
                  const carried = ledger.simplification.carriedFromPrevSettlement ?? 0;
                  const carriedPaise = toPaise(carried);
                  const hasCarried = carriedPaise !== 0;
                  const hasSettledLegacy = toPaise(ledger.simplification.netSettledInCycle) !== 0;
                  const showBreakdownCard =
                    ledger.simplification.mutualOffset > 0 || hasCarried || hasSettledLegacy;
                  if (!showBreakdownCard) return null;

                  const hasExpandItems =
                    ledger.simplification.owedToMeItems.length > 0 ||
                    ledger.simplification.iOweItems.length > 0 ||
                    hasCarried;
                  const noteLower = (ledger.simplification.lastSettlementNote ?? '').toLowerCase();
                  const isPartialNote =
                    noteLower.includes('partial') || /\bpart\b/.test(noteLower);
                  const isOffsetNote =
                    noteLower.includes('offset') || noteLower.includes('simplified');
                  const carriedTitle = isPartialNote
                    ? 'Left after partial settlement'
                    : isOffsetNote
                      ? 'After group simplify'
                      : 'Prior balance carried';
                  const priorAmt = ledger.simplification.priorBeforeLastSettlement ?? 0;
                  const lastDelta = ledger.simplification.lastSettlementDelta ?? 0;
                  const showPriorExplanation =
                    hasCarried &&
                    !isPartialNote &&
                    !isOffsetNote &&
                    toPaise(lastDelta) !== 0;

                  const effectiveOwed =
                    ledger.simplification.grossOwedToMe + (carried > 0 ? carried : 0);
                  const effectiveIOwe =
                    ledger.simplification.grossIOwe + (carried < 0 ? -carried : 0);
                  const maxSide = Math.max(1, effectiveOwed, effectiveIOwe);
                  const cancelPct = Math.min(
                    100,
                    Math.round((ledger.simplification.mutualOffset / maxSide) * 100),
                  );
                  const netPct = Math.min(
                    100,
                    Math.round((Math.abs(ledger.netBalance) / maxSide) * 100),
                  );

                  return (
                  <div className="rounded-[22px] p-3.5 matte-well space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--md-primary)]">
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                        <span>
                          {hasCarried
                            ? 'Balance Breakdown'
                            : ledger.simplification.mutualOffset > 0
                              ? 'Auto-Simplified Balance'
                              : 'Cycle Breakdown'}
                        </span>
                      </div>
                      {hasExpandItems && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('tick');
                            setBreakdownExpanded((v) => !v);
                          }}
                          className="min-h-[28px] px-2.5 rounded-full text-[11px] font-semibold card-surface text-[var(--md-on-surface-variant)] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>{breakdownExpanded ? 'Hide math' : 'Full math'}</span>
                          <ChevronDown
                            className={`w-3 h-3 transition-transform duration-200 ${
                              breakdownExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                      )}
                    </div>

                    {hasCarried && (
                      <div className="rounded-[16px] px-3 py-2 flex items-center justify-between gap-2 card-surface">
                        <div className="min-w-0">
                          <div className="text-[11.5px] font-semibold text-[var(--md-on-surface)] truncate">
                            {carriedTitle}
                            {ledger.simplification.lastSettlementDateISO
                              ? ` · ${formatRelativeDateLabel(ledger.simplification.lastSettlementDateISO)}`
                              : ''}
                          </div>
                          {showPriorExplanation && (
                            <div className="text-[10.5px] text-[var(--md-on-surface-variant)] tabular-nums mt-0.5 truncate">
                              {priorAmt >= 0 ? '+' : '−'}
                              {formatCurrency(Math.abs(priorAmt), currency)} before{' '}
                              {lastDelta >= 0 ? '+' : '−'}
                              {formatCurrency(Math.abs(lastDelta), currency)} settled
                            </div>
                          )}
                        </div>
                        <span
                          className="font-display font-bold text-[14.5px] tabular-nums shrink-0"
                          style={{
                            color: carried > 0 ? 'var(--md-collect-fg)' : 'var(--md-owe-fg)',
                          }}
                        >
                          {carried > 0 ? '+' : '−'}
                          {formatCurrency(Math.abs(carried), currency)}
                        </span>
                      </div>
                    )}

                    {(ledger.simplification.grossOwedToMe > 0 ||
                      ledger.simplification.grossIOwe > 0) && (
                      <div
                        className={`grid gap-2 ${
                          ledger.simplification.grossOwedToMe > 0 &&
                          ledger.simplification.grossIOwe > 0
                            ? 'grid-cols-2'
                            : 'grid-cols-1'
                        }`}
                      >
                        {ledger.simplification.grossOwedToMe > 0 && (
                          <div
                            className="rounded-[16px] px-3 py-2"
                            style={{ background: 'var(--md-collect-bg)' }}
                          >
                            <div
                              className="text-[11px] font-medium"
                              style={{ color: 'var(--md-collect-fg)' }}
                            >
                              {hasCarried ? 'New owed to you' : 'They owe you'}
                            </div>
                            <div
                              className="font-display font-bold text-[16px] tabular-nums mt-0.5"
                              style={{ color: 'var(--md-collect-fg)' }}
                            >
                              +{formatCurrency(ledger.simplification.grossOwedToMe, currency)}
                            </div>
                          </div>
                        )}
                        {ledger.simplification.grossIOwe > 0 && (
                          <div
                            className="rounded-[16px] px-3 py-2"
                            style={{ background: 'var(--md-owe-bg)' }}
                          >
                            <div
                              className="text-[11px] font-medium"
                              style={{ color: 'var(--md-owe-fg)' }}
                            >
                              {hasCarried ? 'New you owe' : `You owe ${ledger.friend.name}`}
                            </div>
                            <div
                              className="font-display font-bold text-[16px] tabular-nums mt-0.5"
                              style={{ color: 'var(--md-owe-fg)' }}
                            >
                              −{formatCurrency(ledger.simplification.grossIOwe, currency)}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {hasSettledLegacy && (
                      <div className="rounded-[16px] px-3 py-2 flex items-center justify-between gap-2 card-surface">
                        <span className="text-[11.5px] font-medium text-[var(--md-on-surface-variant)]">
                          Recorded settlements
                        </span>
                        <span className="font-display font-bold text-[14px] tabular-nums text-[var(--md-primary)] shrink-0">
                          {ledger.simplification.netSettledInCycle > 0 ? '+' : '−'}
                          {formatCurrency(Math.abs(ledger.simplification.netSettledInCycle), currency)}
                        </span>
                      </div>
                    )}

                    {ledger.simplification.mutualOffset > 0 && (
                      <div className="space-y-1.5">
                        {hasCarried && (
                          <div className="flex items-center justify-between text-[11px] text-[var(--md-on-surface-variant)] tabular-nums px-0.5">
                            <span>
                              Total +{formatCurrency(effectiveOwed, currency)} vs −
                              {formatCurrency(effectiveIOwe, currency)}
                            </span>
                            <span
                              className="font-semibold"
                              style={{
                                color:
                                  ledger.netBalance > 0
                                    ? 'var(--md-collect-fg)'
                                    : 'var(--md-owe-fg)',
                              }}
                            >
                              {ledger.netBalance > 0 ? '+' : '−'}
                              {formatCurrency(Math.abs(ledger.netBalance), currency)}
                            </span>
                          </div>
                        )}
                        <div className="h-2 w-full rounded-full overflow-hidden bg-[var(--md-surface-container)] flex">
                          <div
                            style={{
                              width: `${cancelPct}%`,
                              background: 'color-mix(in srgb, var(--md-on-surface) 24%, transparent)',
                            }}
                            className="h-full"
                          />
                          <div
                            style={{
                              width: `${netPct}%`,
                              background:
                                ledger.netBalance > 0
                                  ? 'var(--md-collect-fg)'
                                  : 'var(--md-owe-fg)',
                            }}
                            className="h-full rounded-r-full"
                          />
                        </div>
                        <div className="flex items-center justify-between text-[12px] text-[var(--md-on-surface-variant)] tabular-nums">
                          <span>
                            {hasCarried
                              ? `${formatCurrency(ledger.simplification.mutualOffset, currency)} of ${formatCurrency(maxSide, currency)} offset`
                              : `${formatCurrency(ledger.simplification.mutualOffset, currency)} offset`}
                          </span>
                          <span className="font-display font-bold tabular-nums text-[var(--md-on-surface)]">
                            Net {formatCurrency(Math.abs(ledger.netBalance), currency)}
                          </span>
                        </div>
                      </div>
                    )}

                    <AnimatePresence>
                      {breakdownExpanded && (
                        <motion.div
                          initial={{ opacity: 0, y: -4, scaleY: 0.95 }}
                          animate={{ opacity: 1, y: 0, scaleY: 1 }}
                          exit={{ opacity: 0, y: -4, scaleY: 0.96 }}
                          transition={SPRING_SNAPPY}
                          style={{ transformOrigin: 'top center' }}
                          className="border-t border-[color-mix(in_srgb,var(--md-on-surface)_8%,transparent)] pt-2.5 space-y-1.5 text-xs"
                        >
                          {hasCarried && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[var(--md-on-surface-variant)] truncate">
                                After prev. settlement
                              </span>
                              <span
                                className="font-semibold tabular-nums shrink-0"
                                style={{
                                  color: carried > 0 ? 'var(--md-collect-fg)' : 'var(--md-owe-fg)',
                                }}
                              >
                                {carried > 0 ? '+' : '−'}
                                {formatCurrency(Math.abs(carried), currency)}
                              </span>
                            </div>
                          )}
                          {ledger.simplification.owedToMeItems.map((it) => (
                            <div key={it.id} className="flex items-center justify-between gap-2">
                              <span className="text-[var(--md-on-surface-variant)] truncate">
                                + {it.title} ({formatRelativeDateLabel(it.dateISO)})
                              </span>
                              <span
                                className="font-semibold tabular-nums shrink-0"
                                style={{ color: 'var(--md-collect-fg)' }}
                              >
                                +{formatCurrency(it.amount, currency)}
                              </span>
                            </div>
                          ))}
                          {ledger.simplification.iOweItems.map((it) => (
                            <div key={it.id} className="flex items-center justify-between gap-2">
                              <span className="text-[var(--md-on-surface-variant)] truncate">
                                − {it.title} ({formatRelativeDateLabel(it.dateISO)})
                              </span>
                              <span
                                className="font-semibold tabular-nums shrink-0"
                                style={{ color: 'var(--md-owe-fg)' }}
                              >
                                −{formatCurrency(it.amount, currency)}
                              </span>
                            </div>
                          ))}
                          {hasSettledLegacy && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[var(--md-on-surface-variant)] truncate">
                                Recorded settlements
                              </span>
                              <span className="font-semibold tabular-nums text-[var(--md-primary)] shrink-0">
                                {ledger.simplification.netSettledInCycle > 0 ? '+' : '−'}
                                {formatCurrency(
                                  Math.abs(ledger.simplification.netSettledInCycle),
                                  currency,
                                )}
                              </span>
                            </div>
                          )}
                          <div className="border-t border-[color-mix(in_srgb,var(--md-on-surface)_8%,transparent)] pt-1.5 flex items-center justify-between font-display font-bold text-[var(--md-on-surface)]">
                            <span>
                              Net {ledger.netBalance > 0 ? 'owed to you' : 'you owe'}
                            </span>
                            <span className="tabular-nums">
                              {formatCurrency(Math.abs(ledger.netBalance), currency)}
                            </span>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                  );
                })()}

              <div className="space-y-2.5">
                <div className="text-[12.5px] font-medium text-[var(--md-on-surface-variant)] px-0.5">
                  Timeline ({ledger.timeline.length})
                </div>

                {ledger.timeline.length === 0 ? (
                  <div className="rounded-[20px] p-5 text-center matte-well">
                    <p className="text-sm text-[var(--md-on-surface-variant)] m-0">
                      No hangouts or settlements recorded with {ledger.friend.name} yet.
                    </p>
                  </div>
                ) : (
                  <div className="relative pl-5 space-y-3">
                    {/* Vertical soft connector rail */}
                    {ledger.timeline.length > 1 && (
                      <div
                        aria-hidden="true"
                        className="absolute left-[5px] top-3 bottom-3 w-[1.5px] bg-[color-mix(in_srgb,var(--md-on-surface)_11%,transparent)]"
                      />
                    )}

                    {(() => {
                      const firstBoundaryIdx = ledger.timeline.findIndex(
                        (it) => it.kind === 'settlement' || toPaise(it.runningBalanceAfter) === 0,
                      );
                      return ledger.timeline.map((item, idx) => {
                      const showCycleStart = firstBoundaryIdx > 0 && idx === 0;
                      const showEarlierDivider = firstBoundaryIdx >= 0 && idx === firstBoundaryIdx;
                      const isEarlier = firstBoundaryIdx >= 0 && idx >= firstBoundaryIdx;
                      const isSettlement = item.kind === 'settlement';
                      const canEditExpense = Boolean(
                        !isSettlement && item.sourceExpenseId && onEditExpense,
                      );
                      const positiveDelta = item.delta > 0;
                      const dotColor = isSettlement
                        ? 'var(--md-primary)'
                        : positiveDelta
                          ? 'var(--md-collect-fg)'
                          : 'var(--md-owe-fg)';
                      const runningText =
                        item.runningBalanceAfter === 0
                          ? 'Settled'
                          : item.runningBalanceAfter > 0
                            ? `Owes ${formatCurrency(item.runningBalanceAfter, currency)}`
                            : `You owe ${formatCurrency(Math.abs(item.runningBalanceAfter), currency)}`;

                      return (
                        <React.Fragment key={item.id}>
                          {showCycleStart && (
                            <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--md-primary)] px-1 pb-0.5">
                              Current cycle
                            </div>
                          )}
                          {showEarlierDivider && (
                            <div className="flex items-center gap-2 pt-1 pb-0.5 px-1">
                              <div className="flex-1 h-[1px] bg-[color-mix(in_srgb,var(--md-on-surface)_10%,transparent)]" />
                              <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--md-on-surface-variant)] shrink-0">
                                {toPaise(ledger.simplification.carriedFromPrevSettlement ?? 0) !== 0
                                  ? `Earlier (${formatCurrency(
                                      Math.abs(ledger.simplification.carriedFromPrevSettlement),
                                      currency,
                                    )} carried)`
                                  : 'Earlier (settled)'}
                              </span>
                              <div className="flex-1 h-[1px] bg-[color-mix(in_srgb,var(--md-on-surface)_10%,transparent)]" />
                            </div>
                          )}
                          <div
                            onClick={() => {
                              if (canEditExpense && item.sourceExpenseId) {
                                triggerHaptic('tick');
                                onEditExpense?.(item.sourceExpenseId);
                              }
                            }}
                            role={canEditExpense ? 'button' : undefined}
                            tabIndex={canEditExpense ? 0 : undefined}
                            onKeyDown={(e) => {
                              if (
                                canEditExpense &&
                                item.sourceExpenseId &&
                                (e.key === 'Enter' || e.key === ' ')
                              ) {
                                e.preventDefault();
                                triggerHaptic('tick');
                                onEditExpense?.(item.sourceExpenseId);
                              }
                            }}
                            className={`relative rounded-[18px] px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                              isEarlier ? 'opacity-72' : ''
                            } ${
                              canEditExpense
                                ? 'hover:bg-[color-mix(in_srgb,var(--md-on-surface)_5%,transparent)] cursor-pointer transition-colors'
                                : ''
                            }`}
                          >
                          {/* Connector dot aligned to vertical rail */}
                          <span
                            aria-hidden="true"
                            className="absolute -left-[19px] top-1/2 -translate-y-1/2 w-[9px] h-[9px] rounded-full shadow-sm"
                            style={{ background: dotColor }}
                          />

                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-[14.5px] text-[var(--md-on-surface)] flex items-center gap-1.5 min-w-0">
                              <span className="truncate">{item.title}</span>
                              {item.revision && item.revision > 1 && (
                                <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-[var(--md-surface-container-high)] text-[var(--md-on-surface-variant)] shrink-0">
                                  Rev {item.revision}
                                </span>
                              )}
                              {item.hasOpenDispute && (
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: 'var(--md-owe-fg)' }}
                                  aria-label="Open mismatch flag"
                                />
                              )}
                              {!item.hasOpenDispute && item.commentCount && item.commentCount > 0 ? (
                                <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] shrink-0">
                                  {item.commentCount}
                                </span>
                              ) : null}
                            </div>
                            <div className="text-[12px] text-[var(--md-on-surface-variant)] flex items-center gap-1.5 mt-0.5 truncate">
                              <span>{formatRelativeDateLabel(item.dateISO)}</span>
                              <span>·</span>
                              <span>{runningText}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <div className="text-right">
                              <div
                                className="font-display font-bold text-[14.5px] tabular-nums"
                                style={{ color: dotColor }}
                              >
                                {positiveDelta ? '+' : '−'}
                                {formatCurrency(Math.abs(item.delta), currency)}
                              </div>
                            </div>

                            {canEditExpense && (
                              <ChevronRight className="w-3.5 h-3.5 text-[var(--md-on-surface-variant)] opacity-50 shrink-0" />
                            )}

                            {isSettlement && item.sourceSettlementId && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteSettlement(item.sourceSettlementId!);
                                }}
                                aria-label="Remove settlement entry"
                                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] hover:text-[var(--md-owe-fg)] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        </React.Fragment>
                      );
                    });
                    })()}
                  </div>
                )}
              </div>

              {peerBalances.length > 0 && (
                <div className="space-y-2.5 pt-2">
                  <div className="text-[12.5px] font-medium text-[var(--md-on-surface-variant)] px-0.5">
                    With other friends
                  </div>
                  <div className="flex flex-col gap-[3px]">
                    {peerBalances.map((pb, idx) => {
                      const otherOwesFriend = pb.netBalance > 0;
                      const amt = Math.abs(pb.netBalance);
                      const fromId = otherOwesFriend ? pb.otherFriend.id : pb.friendId;
                      const toId = otherOwesFriend ? pb.friendId : pb.otherFriend.id;
                      const fromName = otherOwesFriend ? pb.otherFriend.name : ledger.friend.name;
                      const toName = otherOwesFriend ? ledger.friend.name : pb.otherFriend.name;
                      const radiusClass = getGroupedCardRadiusClass(idx, peerBalances.length);

                      return (
                        <div
                          key={pb.otherFriend.id}
                          className={`matte-well px-3.5 py-3 ${radiusClass} flex items-center justify-between gap-3`}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div
                              className="w-9 h-9 rounded-full flex items-center justify-center font-display font-bold text-[14px] shrink-0"
                              style={getFriendAvatarStyle(pb.otherFriend.colorToken, mode)}
                            >
                              {pb.otherFriend.name.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-[14px] font-medium text-[var(--md-on-surface)] truncate">
                                {otherOwesFriend
                                  ? `${pb.otherFriend.name} owes ${ledger.friend.name}`
                                  : `${ledger.friend.name} owes ${pb.otherFriend.name}`}
                              </div>
                              {pb.latestTitle && (
                                <div className="text-[11.5px] text-[var(--md-on-surface-variant)] truncate">
                                  {pb.latestTitle}
                                  {pb.latestDateISO
                                    ? ` · ${formatRelativeDateLabel(pb.latestDateISO)}`
                                    : ''}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className="font-display font-bold text-[14.5px] tabular-nums"
                              style={{
                                color: otherOwesFriend
                                  ? 'var(--md-collect-fg)'
                                  : 'var(--md-owe-fg)',
                              }}
                            >
                              {otherOwesFriend ? '+' : '−'}
                              {formatCurrency(amt, currency)}
                            </span>

                            {onSettlePeer && (
                              <button
                                type="button"
                                onClick={() => onSettlePeer(fromId, toId, amt)}
                                aria-label={`Settle ${fromName} to ${toName} ${formatCurrency(amt, currency)}`}
                                className="w-8 h-8 rounded-full bg-[var(--md-surface-container)] flex items-center justify-center cursor-pointer text-[var(--md-collect-fg)]"
                              >
                                <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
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

FriendDrawer.displayName = 'FriendDrawer';
