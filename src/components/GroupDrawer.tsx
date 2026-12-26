import React, { memo, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Archive,
  ArrowRight,
  Check,
  Cloud,
  Copy,
  Download,
  Globe,
  Link2,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CurrencyCode,
  CurrencySymbol,
  Expense,
  ExpenseGroup,
  Friend,
  FxRateSnapshot,
  GroupSummary,
  ThemeId,
  ThemeMode,
} from '../types/ledger';
import { formatCurrency, toPaise } from '../engine/currency';
import { formatRelativeDateLabel } from '../engine/ledger';
import { fetchLiveFxRate, convertAmountWithFx, formatFxCaption } from '../engine/fxService';
import { formatWithCurrencyCode } from '../engine/currencies';
import { buildGroupSnapshotPayload, createShareSnapshotUrl } from '../engine/shareSnapshot';
import {
  getPendingOutboxCount,
  promoteGroupToLiveCircle,
  rotateCircleInviteLink,
} from '../engine/circleSync';
import { buildCirclePlanShareText } from '../engine/ledger';
import {
  ensureReceiptFonts,
  renderCircleReceiptPngBase64,
  shareReceiptWithImage,
} from '../engine/receiptImage';
import { exportGroupAsCSV } from '../engine/storage';
import { getFriendAvatarStyle, getGroupedCardRadiusClass } from '../design/tokens';
import { SPRING_SNAPPY } from '../design/motion';
import { triggerHaptic } from '../design/haptics';
import type { TabAppState } from '../types/ledger';
import { CategoryBadge } from './CategoryBadge';
import { GROUP_KIND_META } from './GroupsList';
import { MotionSheet } from './MotionSheet';
import { SegmentedPill } from './SegmentedPill';

interface GroupDrawerProps {
  summary: GroupSummary | null;
  state: TabAppState;
  expenses: Expense[];
  friends: Friend[];
  currency: CurrencySymbol;
  baseCurrencyCode: CurrencyCode;
  themeId: ThemeId;
  mode: ThemeMode;
  onClose: () => void;
  onUpdateGroup: (groupId: string, partial: Partial<ExpenseGroup>) => void;
  onToggleArchive: (groupId: string) => void;
  onDeleteGroup: (groupId: string) => void;
  onAddGroupExpense: (groupId: string) => void;
  onOpenExpense: (expense: Expense) => void;
  onSettleTransfer: (
    fromId: string,
    toId: string,
    amount: number,
    note?: string,
    mode?: 'direct' | 'simplified',
    groupId?: string | null,
  ) => void;
  onSyncLiveGroup?: (groupId: string, circleId: string) => Promise<void>;
  onShowInfo: (msg: string) => void;
}

type GroupTab = 'expenses' | 'balances' | 'settings';

export const GroupDrawer: React.FC<GroupDrawerProps> = memo(({
  summary,
  state,
  expenses,
  friends,
  currency,
  baseCurrencyCode,
  themeId,
  mode,
  onClose,
  onUpdateGroup,
  onToggleArchive,
  onDeleteGroup,
  onAddGroupExpense,
  onOpenExpense,
  onSettleTransfer,
  onSyncLiveGroup,
  onShowInfo,
}) => {
  const [tab, setTab] = useState<GroupTab>('expenses');
  const [viewCurrency, setViewCurrency] = useState<CurrencyCode>(baseCurrencyCode);
  const [viewFx, setViewFx] = useState<FxRateSnapshot | null>(null);
  const [sharing, setSharing] = useState(false);
  const [goingLive, setGoingLive] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [defaultRatioDraft, setDefaultRatioDraft] = useState<Record<string, string>>({});
  const [defaultSplitOpen, setDefaultSplitOpen] = useState(false);
  const [editGroupOpen, setEditGroupOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editKind, setEditKind] = useState<ExpenseGroup['kind']>('trip');
  const [editMemberIds, setEditMemberIds] = useState<string[]>([]);
  const [confirmTrash, setConfirmTrash] = useState(false);

  useEffect(() => {
    setTab('expenses');
    setViewCurrency(summary?.group.defaultCurrency || baseCurrencyCode);
    setViewFx(null);
    setDefaultSplitOpen(false);
    setEditGroupOpen(false);
    setConfirmTrash(false);
    setEditName(summary?.group.name ?? '');
    setEditKind(summary?.group.kind ?? 'trip');
    setEditMemberIds(summary?.group.memberIds ?? []);
    if (summary?.group.defaultSplit?.mode === 'percent') {
      const m: Record<string, string> = {};
      summary.group.defaultSplit.inputs.forEach((i) => {
        m[i.participantId] = String(i.value);
      });
      setDefaultRatioDraft(m);
    } else {
      setDefaultRatioDraft({});
    }
  }, [summary?.group.id, baseCurrencyCode]);

  const groupExpenses = summary
    ? expenses
        .filter((e) => !e.deletedAt && e.groupId === summary.group.id)
        .sort((a, b) => b.dateISO.localeCompare(a.dateISO) || b.createdAt.localeCompare(a.createdAt))
    : [];

  const handleSelectSettleCurrency = async (nextCode: CurrencyCode) => {
    triggerHaptic('tick');
    setViewCurrency(nextCode);
    if (nextCode === baseCurrencyCode) {
      setViewFx(null);
      return;
    }
    const fx = await fetchLiveFxRate(baseCurrencyCode, nextCode, { savedRates: state.fxRates });
    setViewFx(fx);
    if (!fx) onShowInfo(`No cached rate for ${nextCode} yet`);
  };

  const formatSettleAmount = (baseAmount: number) => {
    if (viewFx && viewCurrency !== baseCurrencyCode) {
      return formatWithCurrencyCode(convertAmountWithFx(baseAmount, viewFx), viewCurrency);
    }
    return formatCurrency(baseAmount, currency);
  };

  const handleShareReceipt = async () => {
    if (!summary || sharing) return;
    setSharing(true);
    try {
      await ensureReceiptFonts();
      const text = buildCirclePlanShareText(summary.circlePlan, currency);
      const pngBase64 = renderCircleReceiptPngBase64(summary.circlePlan, currency, { themeId, mode });
      if (!pngBase64) throw new Error('Render failed');
      await shareReceiptWithImage({
        title: `expend · ${summary.group.name}`,
        text,
        pngBase64,
        filename: `expend-${summary.group.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`,
      });
      triggerHaptic('confirm');
    } catch {
      onShowInfo('Unable to share group receipt');
    } finally {
      setSharing(false);
    }
  };

  const handleCopyWebLink = async () => {
    if (!summary) return;
    const url = await createShareSnapshotUrl(
      buildGroupSnapshotPayload(summary.circlePlan, currency, summary.group.name),
    );
    try {
      await navigator.clipboard.writeText(url);
      triggerHaptic('confirm');
      onShowInfo('Read-only group link copied');
    } catch {
      onShowInfo('Copy failed');
    }
  };

  const handleExportCsv = () => {
    if (!summary) return;
    const csv = exportGroupAsCSV(state, summary.group.id);
    const filename = `expend-${summary.group.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    const bridge = window.ExpendNativeBridge ?? window.TabNativeBridge;
    if (bridge?.exportFile) {
      bridge.exportFile(filename, 'text/csv', csv);
    } else {
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }
    triggerHaptic('confirm');
    onShowInfo('Group CSV exported');
  };

  const handleMakeLive = async () => {
    if (!summary || goingLive) return;
    setGoingLive(true);
    try {
      if (summary.group.sharedCircleId && onSyncLiveGroup) {
        await onSyncLiveGroup(summary.group.id, summary.group.sharedCircleId);
        onShowInfo('Group synced');
      } else {
        const res = await promoteGroupToLiveCircle(state, summary.group, {
          myDisplayName: state.settings.myDisplayName,
        });
        onUpdateGroup(summary.group.id, { sharedCircleId: res.circleId });
        setInviteUrl(res.inviteUrl);
        await navigator.clipboard?.writeText(res.inviteUrl).catch(() => {});
        triggerHaptic('confirm');
        onShowInfo('Live group ready · invite link copied');
      }
    } catch (err) {
      triggerHaptic('reject');
      onShowInfo(err instanceof Error ? err.message : 'Unable to enable live sync');
    } finally {
      setGoingLive(false);
    }
  };

  const friendName = (id: string) =>
    id === 'me' ? 'You' : friends.find((f) => f.id === id)?.name ?? 'Friend';

  return (
    <AnimatePresence>
      {summary && (
        <MotionSheet
          onClose={onClose}
          ariaLabelledBy="group-drawer-title"
          maxHeightClass="max-h-[90dvh]"
        >
          {(dragControls) => {
            const meta = GROUP_KIND_META[summary.group.kind] ?? GROUP_KIND_META.other;
            const Icon = meta.Icon;
            const isLive = Boolean(summary.group.sharedCircleId);
            const netPaise = toPaise(summary.myNetInGroup);

            return (
              <>
                <div
                  onPointerDown={(e) => dragControls.start(e)}
                  className="px-5 pt-3 pb-3 shrink-0 touch-none select-none cursor-grab active:cursor-grabbing"
                >
                  <div className="w-10 h-1 rounded-full matte-handle mx-auto mb-4" aria-hidden="true" />
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-12 h-12 rounded-full flex items-center justify-center shrink-0"
                        style={getFriendAvatarStyle(summary.group.colorToken, mode)}
                      >
                        <Icon className="w-5 h-5" strokeWidth={2} />
                      </div>
                      <div className="min-w-0">
                        <h2
                          id="group-drawer-title"
                          className="font-display font-bold text-[20px] tracking-[-0.02em] text-[var(--md-on-surface)] m-0 truncate"
                        >
                          {summary.group.name}
                        </h2>
                        <div className="text-[12px] text-[var(--md-on-surface-variant)] mt-0.5 flex items-center gap-1.5">
                          <span>{isLive ? 'Live group' : 'Local group'}</span>
                          <span>·</span>
                          <span>{summary.members.length + 1} people</span>
                        </div>
                      </div>
                    </div>

                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.92 }}
                      transition={SPRING_SNAPPY}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => {
                        triggerHaptic('tick');
                        onClose();
                      }}
                      aria-label="Close group"
                      className="w-9 h-9 rounded-full flex items-center justify-center matte-pill cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </motion.button>
                  </div>

                  {/* Calm 3-column unboxed stats strip */}
                  <div className="mt-4 pt-3 border-t border-[color-mix(in_srgb,var(--md-on-surface)_8%,transparent)] grid grid-cols-3 gap-2 tabular-nums">
                    <div>
                      <div className="text-[11px] text-[var(--md-on-surface-variant)]">Total group</div>
                      <div className="font-display font-bold text-[15px] text-[var(--md-on-surface)] mt-0.5">
                        {formatCurrency(summary.totalGroupSpend, currency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[var(--md-on-surface-variant)]">You paid</div>
                      <div className="font-display font-bold text-[15px] text-[var(--md-on-surface)] mt-0.5">
                        {formatCurrency(summary.totalYouPaid, currency)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-[var(--md-on-surface-variant)]">
                        {netPaise > 0 ? 'Owed to you' : netPaise < 0 ? 'You owe' : 'Your share'}
                      </div>
                      <div
                        className="font-display font-bold text-[15px] mt-0.5"
                        style={{
                          color:
                            netPaise > 0
                              ? 'var(--md-collect-fg)'
                              : netPaise < 0
                                ? 'var(--md-owe-fg)'
                                : 'var(--md-on-surface)',
                        }}
                      >
                        {netPaise !== 0
                          ? formatCurrency(Math.abs(summary.myNetInGroup), currency)
                          : formatCurrency(summary.yourTotalShare, currency)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-5 pb-3 shrink-0 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => {
                        triggerHaptic('click');
                        onAddGroupExpense(summary.group.id);
                      }}
                      className="primary-solid-btn flex-1 min-h-[44px] px-4 rounded-full font-display font-bold text-[13.5px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" strokeWidth={2.5} />
                      <span>Add expense</span>
                    </motion.button>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => void handleShareReceipt()}
                      aria-label="Share group receipt"
                      className="w-11 h-11 rounded-full matte-pill flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Share2 className="w-4 h-4" />
                    </motion.button>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => void handleCopyWebLink()}
                      aria-label="Copy read-only web link"
                      className="w-11 h-11 rounded-full matte-pill flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Link2 className="w-4 h-4" />
                    </motion.button>
                  </div>

                  <SegmentedPill
                    layoutId="groupDrawerTab"
                    value={tab}
                    onChange={setTab}
                    options={[
                      { id: 'expenses', label: 'Expenses', count: groupExpenses.length },
                      { id: 'balances', label: 'Balances' },
                      { id: 'settings', label: 'More' },
                    ]}
                  />
                </div>

                <div
                  className="flex-1 overflow-y-auto no-scrollbar app-scroll px-5 space-y-3"
                  style={{ paddingBottom: 'max(1.5rem, var(--safe-bottom))' }}
                >
                  {tab === 'expenses' && (
                    groupExpenses.length === 0 ? (
                      <div className="matte-well rounded-[24px] p-6 text-center text-xs text-[var(--md-on-surface-variant)]">
                        No expenses in {summary.group.name} yet. Tap Add expense above to start.
                      </div>
                    ) : (
                      <div className="flex flex-col gap-[3px]">
                        {groupExpenses.map((exp, idx) => (
                          <button
                            key={exp.id}
                            type="button"
                            onClick={() => {
                              triggerHaptic('tick');
                              onOpenExpense(exp);
                            }}
                            className={`matte-well w-full px-4 py-3 ${getGroupedCardRadiusClass(idx, groupExpenses.length)} flex items-center justify-between gap-3 text-left cursor-pointer`}
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <CategoryBadge category={exp.category} size="sm" />
                              <div className="min-w-0 flex-1">
                                <div className="font-medium text-[14.5px] text-[var(--md-on-surface)] truncate flex items-center gap-1.5">
                                  <span className="truncate">{exp.title}</span>
                                  {exp.hasOpenDispute && (
                                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: 'var(--md-owe-fg)' }} />
                                  )}
                                </div>
                                <div className="text-[12px] text-[var(--md-on-surface-variant)] truncate mt-0.5">
                                  {formatRelativeDateLabel(exp.dateISO)}
                                  {exp.payers && exp.payers.length > 1
                                    ? ` · ${exp.payers.length} payers`
                                    : exp.type === 'friend_paid' && exp.paidByFriendId
                                      ? ` · Paid by ${friendName(exp.paidByFriendId)}`
                                      : exp.type === 'i_paid'
                                        ? ' · You paid'
                                        : ''}
                                  {(exp.commentCount ?? exp.comments?.length ?? 0) > 0
                                    ? ` · ${exp.commentCount ?? exp.comments?.length} note${(exp.commentCount ?? exp.comments?.length) === 1 ? '' : 's'}`
                                    : ''}
                                </div>
                              </div>
                            </div>
                            <div className="text-right shrink-0 tabular-nums">
                              <div className="font-display font-semibold text-[15px] text-[var(--md-on-surface)]">
                                {formatCurrency(exp.totalAmount, currency)}
                              </div>
                              <div className="text-[11px] text-[var(--md-on-surface-variant)]">
                                Your {formatCurrency(exp.myShare, currency)}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )
                  )}

                  {tab === 'balances' && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 px-0.5">
                        <span className="text-[12px] text-[var(--md-on-surface-variant)] inline-flex items-center gap-1">
                          <Globe className="w-3.5 h-3.5" />
                          <span>View in</span>
                        </span>
                        <div className="flex items-center gap-1">
                          {Array.from(
                            new Set([
                              baseCurrencyCode,
                              ...(summary.group.defaultCurrency ? [summary.group.defaultCurrency] : []),
                              'INR',
                              'USD',
                              'EUR',
                            ]),
                          ).slice(0, 4).map((code) => (
                            <button
                              key={code}
                              type="button"
                              onClick={() => void handleSelectSettleCurrency(code)}
                              className="h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer"
                              style={{
                                backgroundColor:
                                  viewCurrency === code ? 'var(--md-primary)' : 'var(--md-surface-container-high)',
                                color:
                                  viewCurrency === code ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                              }}
                            >
                              {code}
                            </button>
                          ))}
                        </div>
                      </div>
                      {viewFx && viewCurrency !== baseCurrencyCode && (
                        <div className="text-[11.5px] text-[var(--md-on-surface-variant)] text-right tabular-nums px-0.5">
                          {formatFxCaption(viewFx)} · live display only
                        </div>
                      )}

                      {summary.circlePlan.simplifiedTransfers.length === 0 ? (
                        <div className="matte-well rounded-[24px] p-6 text-center text-xs text-[var(--md-on-surface-variant)]">
                          All balances inside {summary.group.name} are square.
                        </div>
                      ) : (
                        <div className="flex flex-col gap-[3px]">
                          {summary.circlePlan.simplifiedTransfers.map((tr, idx) => (
                            <div
                              key={tr.id}
                              className={`matte-well px-4 py-3.5 ${getGroupedCardRadiusClass(
                                idx,
                                summary.circlePlan.simplifiedTransfers.length,
                              )} flex items-center justify-between gap-3`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="font-display font-semibold text-[14.5px] text-[var(--md-on-surface)] flex items-center gap-1.5 flex-wrap">
                                  <span>{tr.fromName}</span>
                                  <ArrowRight className="w-3.5 h-3.5 opacity-45 shrink-0" />
                                  <span>{tr.toName}</span>
                                </div>
                                <div className="text-[11.5px] text-[var(--md-on-surface-variant)] mt-0.5 truncate">
                                  {tr.explanation}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-display font-bold text-[15px] tabular-nums text-[var(--md-on-surface)]">
                                  {formatSettleAmount(tr.amount)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSettleTransfer(
                                      tr.fromId,
                                      tr.toId,
                                      tr.amount,
                                      undefined,
                                      summary.group.simplifyDebts ? 'simplified' : 'direct',
                                      summary.group.id,
                                    )
                                  }
                                  aria-label={`Mark ${tr.fromName} to ${tr.toName} paid`}
                                  className="w-8 h-8 rounded-full bg-[var(--md-surface-container)] flex items-center justify-center cursor-pointer"
                                  style={{ color: 'var(--md-collect-fg)' }}
                                >
                                  <Check className="w-4 h-4" strokeWidth={2.5} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {tab === 'settings' && (
                    <div className="space-y-2.5">
                      <div className="matte-well rounded-[22px] p-4 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold text-[var(--md-on-surface)]">
                            Simplify debts
                          </div>
                          <div className="text-[12px] text-[var(--md-on-surface-variant)]">
                            Minimize group transfers while keeping exact net standings
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={summary.group.simplifyDebts}
                          onClick={() =>
                            onUpdateGroup(summary.group.id, {
                              simplifyDebts: !summary.group.simplifyDebts,
                            })
                          }
                          className="w-12 h-7 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 flex items-center"
                          style={{
                            backgroundColor: summary.group.simplifyDebts
                              ? 'var(--md-primary)'
                              : 'var(--md-surface-container-highest)',
                          }}
                        >
                          <motion.span
                            animate={{ x: summary.group.simplifyDebts ? 20 : 0 }}
                            transition={SPRING_SNAPPY}
                            className="w-6 h-6 rounded-full"
                            style={{
                              backgroundColor: summary.group.simplifyDebts
                                ? 'var(--md-on-primary)'
                                : 'var(--md-on-surface-variant)',
                            }}
                          />
                        </button>
                      </div>

                      <div className="matte-well rounded-[22px] p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[14px] font-semibold text-[var(--md-on-surface)] inline-flex items-center gap-1.5">
                              <Cloud className="w-4 h-4 text-[var(--md-primary)]" />
                              <span>{isLive ? 'Live shared sync' : 'Make this a live group'}</span>
                            </div>
                            <div className="text-[12px] text-[var(--md-on-surface-variant)] mt-0.5">
                              {isLive
                                ? (() => {
                                    const queued = summary.group.sharedCircleId
                                      ? getPendingOutboxCount(summary.group.sharedCircleId)
                                      : 0;
                                    return queued > 0
                                      ? `${queued} queued offline · tap Sync to push`
                                      : 'Synced free on Firebase · comments & edit trail active';
                                  })()
                                : 'Optional real-time sync with friends via free Firebase'}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={goingLive}
                            onClick={() => void handleMakeLive()}
                            className="min-h-[38px] px-3.5 rounded-full text-xs font-bold primary-solid-btn cursor-pointer shrink-0 inline-flex items-center gap-1.5 disabled:opacity-55"
                          >
                            {goingLive && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                            <span>{isLive ? 'Sync' : 'Go live'}</span>
                          </button>
                        </div>
                        {inviteUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(inviteUrl);
                              onShowInfo('Invite link copied');
                            }}
                            className="w-full min-h-[38px] px-3 rounded-[14px] card-surface text-xs font-semibold text-[var(--md-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy invite link</span>
                          </button>
                        )}
                        {isLive && summary.group.sharedCircleId && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                void rotateCircleInviteLink(
                                  summary.group.sharedCircleId!,
                                  summary.group.name,
                                  summary.members.map((m) => ({ id: m.id, name: m.name })),
                                  true,
                                ).then((url) => {
                                  if (url) {
                                    setInviteUrl(url);
                                    void navigator.clipboard?.writeText(url);
                                    onShowInfo('New invite link copied (old revoked)');
                                  } else {
                                    onShowInfo('Could not rotate invite link');
                                  }
                                });
                              }}
                              className="flex-1 min-h-[36px] px-3 rounded-[12px] card-surface text-[11.5px] font-semibold text-[var(--md-on-surface)] cursor-pointer"
                            >
                              New invite link
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void rotateCircleInviteLink(
                                  summary.group.sharedCircleId!,
                                  summary.group.name,
                                  [],
                                  false,
                                ).then((res) => {
                                  if (res !== null) {
                                    setInviteUrl(null);
                                    onShowInfo('Invites paused');
                                  }
                                });
                              }}
                              className="min-h-[36px] px-3 rounded-[12px] card-surface text-[11.5px] font-semibold text-[var(--md-on-surface-variant)] cursor-pointer"
                            >
                              Pause
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Default % Split Ratio Editor */}
                      <div className="matte-well rounded-[22px] p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[14px] font-semibold text-[var(--md-on-surface)]">
                              Default split
                            </div>
                            <div className="text-[12px] text-[var(--md-on-surface-variant)]">
                              {summary.group.defaultSplit?.mode === 'percent'
                                ? 'Saved % ratio recalls with 1 tap'
                                : 'Equal by default · tap to lock custom %'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setDefaultSplitOpen((v) => !v)}
                            className="min-h-[34px] px-3 rounded-full card-surface text-xs font-semibold text-[var(--md-primary)] cursor-pointer shrink-0"
                          >
                            {defaultSplitOpen ? 'Done' : 'Set %'}
                          </button>
                        </div>

                        {defaultSplitOpen && (
                          <div className="space-y-2 pt-1">
                            {['me', ...summary.members.map((m) => m.id)].map((pid) => (
                              <div key={pid} className="flex items-center justify-between gap-2">
                                <span className="text-xs text-[var(--md-on-surface-variant)]">
                                  {friendName(pid)}
                                </span>
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min="0"
                                    max="100"
                                    value={defaultRatioDraft[pid] ?? ''}
                                    onChange={(e) =>
                                      setDefaultRatioDraft((prev) => ({
                                        ...prev,
                                        [pid]: e.target.value,
                                      }))
                                    }
                                    placeholder="%"
                                    className="w-16 min-h-[34px] px-2 rounded-[10px] card-surface text-right font-display font-bold text-xs tabular-nums text-[var(--md-on-surface)] border-0 outline-none"
                                  />
                                  <span className="text-xs text-[var(--md-on-surface-variant)]">%</span>
                                </div>
                              </div>
                            ))}
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  const ids = ['me', ...summary.members.map((m) => m.id)];
                                  const inputs = ids.map((pid) => ({
                                    participantId: pid,
                                    value: parseFloat(defaultRatioDraft[pid] || '0') || 0,
                                  }));
                                  const sum = Math.round(inputs.reduce((a, i) => a + i.value, 0) * 100);
                                  if (sum !== 10000) {
                                    triggerHaptic('reject');
                                    onShowInfo('Percentages must total 100%');
                                    return;
                                  }
                                  onUpdateGroup(summary.group.id, {
                                    defaultSplit: { mode: 'percent', inputs },
                                  });
                                  setDefaultSplitOpen(false);
                                  onShowInfo('Default split saved');
                                }}
                                className="flex-1 min-h-[38px] rounded-full primary-solid-btn text-xs font-bold cursor-pointer"
                              >
                                Save ratio
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdateGroup(summary.group.id, { defaultSplit: undefined });
                                  setDefaultRatioDraft({});
                                  setDefaultSplitOpen(false);
                                  onShowInfo('Reset to equal split');
                                }}
                                className="min-h-[38px] px-3 rounded-full card-surface text-xs font-semibold text-[var(--md-on-surface-variant)] cursor-pointer"
                              >
                                Clear
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Inline Group Edit (Name, Kind, Members) */}
                      <div className="matte-well rounded-[22px] p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[14px] font-semibold text-[var(--md-on-surface)]">
                              Group details &amp; members
                            </div>
                            <div className="text-[12px] text-[var(--md-on-surface-variant)] truncate">
                              {summary.members.length + 1} people · {meta.label}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setEditName(summary.group.name);
                              setEditKind(summary.group.kind);
                              setEditMemberIds(summary.group.memberIds);
                              setEditGroupOpen((v) => !v);
                            }}
                            className="min-h-[34px] px-3 rounded-full card-surface text-xs font-semibold text-[var(--md-primary)] cursor-pointer shrink-0"
                          >
                            {editGroupOpen ? 'Cancel' : 'Edit'}
                          </button>
                        </div>

                        {editGroupOpen && (
                          <div className="space-y-2.5 pt-1">
                            <div className="focus-ring-field rounded-[14px] card-surface">
                              <input
                                type="text"
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                placeholder="Group name"
                                className="w-full min-h-[38px] px-3 bg-transparent text-xs text-[var(--md-on-surface)] border-0 outline-none"
                              />
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {(['trip', 'home', 'couple', 'event', 'other'] as ExpenseGroup['kind'][]).map((k) => (
                                <button
                                  key={k}
                                  type="button"
                                  onClick={() => setEditKind(k)}
                                  className="h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer"
                                  style={{
                                    backgroundColor: editKind === k ? 'var(--md-primary)' : 'var(--md-surface-container)',
                                    color: editKind === k ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                                  }}
                                >
                                  {GROUP_KIND_META[k].label}
                                </button>
                              ))}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {friends.filter((f) => !f.deletedAt).map((f) => {
                                const inGrp = editMemberIds.includes(f.id);
                                return (
                                  <button
                                    key={f.id}
                                    type="button"
                                    onClick={() =>
                                      setEditMemberIds((prev) =>
                                        prev.includes(f.id) ? prev.filter((id) => id !== f.id) : [...prev, f.id],
                                      )
                                    }
                                    className="h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer"
                                    style={{
                                      backgroundColor: inGrp ? 'var(--md-primary-container)' : 'var(--md-surface-container)',
                                      color: inGrp ? 'var(--md-on-primary-container)' : 'var(--md-on-surface-variant)',
                                    }}
                                  >
                                    {f.name}
                                  </button>
                                );
                              })}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const clean = editName.trim();
                                if (!clean) return;
                                onUpdateGroup(summary.group.id, {
                                  name: clean,
                                  kind: editKind,
                                  memberIds: editMemberIds,
                                });
                                setEditGroupOpen(false);
                                triggerHaptic('confirm');
                                onShowInfo('Group updated');
                              }}
                              className="w-full min-h-[38px] rounded-full primary-solid-btn text-xs font-bold cursor-pointer"
                            >
                              Save changes
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col gap-[3px]">
                        <button
                          type="button"
                          onClick={handleExportCsv}
                          className={`matte-well w-full min-h-[50px] px-4 ${getGroupedCardRadiusClass(0, 3)} flex items-center gap-3 text-left text-[14px] font-medium text-[var(--md-on-surface)] cursor-pointer`}
                        >
                          <Download className="w-4 h-4 text-[var(--md-primary)]" />
                          <span>Export group CSV</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onToggleArchive(summary.group.id);
                            onClose();
                          }}
                          className={`matte-well w-full min-h-[50px] px-4 ${getGroupedCardRadiusClass(1, 3)} flex items-center gap-3 text-left text-[14px] font-medium text-[var(--md-on-surface)] cursor-pointer`}
                        >
                          <Archive className="w-4 h-4 text-[var(--md-on-surface-variant)]" />
                          <span>{summary.group.archivedAt ? 'Reopen group' : 'Archive finished trip'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!confirmTrash) {
                              triggerHaptic('tick');
                              setConfirmTrash(true);
                              return;
                            }
                            onDeleteGroup(summary.group.id);
                            onClose();
                          }}
                          className={`matte-well w-full min-h-[50px] px-4 ${getGroupedCardRadiusClass(2, 3)} flex items-center justify-between gap-3 text-left text-[14px] font-medium cursor-pointer`}
                          style={{
                            color: 'var(--md-owe-fg)',
                            backgroundColor: confirmTrash ? 'var(--md-owe-bg)' : undefined,
                          }}
                        >
                          <span className="inline-flex items-center gap-3">
                            <Trash2 className="w-4 h-4" />
                            <span>
                              {confirmTrash
                                ? 'Tap again · entries stay as direct tabs'
                                : 'Move group to Trash'}
                            </span>
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            );
          }}
        </MotionSheet>
      )}
    </AnimatePresence>
  );
});

GroupDrawer.displayName = 'GroupDrawer';
