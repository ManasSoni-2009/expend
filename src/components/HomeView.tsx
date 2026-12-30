import React, { memo, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Star, X } from 'lucide-react';
import type { CurrencySymbol, Expense, Friend, FriendLedger, MonthlySummary } from '../types/ledger';
import {
  SECTION_STAGGER_CONTAINER,
  SECTION_STAGGER_ITEM,
  SPRING_EXPRESSIVE,
  SPRING_SNAPPY,
} from '../design/motion';
import { getGroupedCardRadiusClass } from '../design/tokens';
import { formatMonthLabel, formatRelativeDateLabel, getMonthKey, getTodayISO } from '../engine/ledger';
import { formatCurrency } from '../engine/currency';
import { AnimatedAmount } from './AnimatedAmount';
import { CategoryBadge } from './CategoryBadge';
import { SegmentedPill } from './SegmentedPill';
import { SwipeToSettleRow } from './SwipeToSettleRow';
import { triggerHaptic } from '../design/haptics';

type ChecklistFilter = 'to_pay' | 'to_collect' | 'all';

interface HomeViewProps {
  selectedMonth: string;
  monthlySummary: MonthlySummary;
  monthlyBudget: number | null;
  currency: CurrencySymbol;
  friends: Friend[];
  toPayList: FriendLedger[];
  toCollectList: FriendLedger[];
  pendingList: FriendLedger[];
  totalToPay: number;
  totalToCollect: number;
  onSettleFriend: (friendId: string, netBalance: number) => void;
  onOpenFriend: (friendId: string) => void;
  onPayUpi?: (friendId: string) => void;
  onShareFriend?: (friendId: string) => void;
  onEditExpense: (expense: Expense) => void;
  onOpenQuickHangout: () => void;
  onViewAllLedger: () => void;
  showMilestoneFeedbackNote?: boolean;
  onOpenFeedback?: () => void;
  onDismissFeedbackNote?: () => void;
}

export const HomeView: React.FC<HomeViewProps> = memo(({
  selectedMonth,
  monthlySummary,
  monthlyBudget,
  currency,
  friends,
  toPayList,
  toCollectList,
  pendingList,
  totalToPay,
  totalToCollect,
  onSettleFriend,
  onOpenFriend,
  onPayUpi,
  onShareFriend,
  onEditExpense,
  onOpenQuickHangout,
  onViewAllLedger,
  showMilestoneFeedbackNote = false,
  onOpenFeedback,
  onDismissFeedbackNote,
}) => {
  const [filter, setFilter] = useState<ChecklistFilter>('to_pay');
  const [showMathPeek, setShowMathPeek] = useState(false);
  const checklistRef = useRef<HTMLElement | null>(null);

  const isCurrentMonth = selectedMonth === getMonthKey(getTodayISO());
  const monthOnlyName = useMemo(
    () => formatMonthLabel(selectedMonth, 'long').split(' ')[0] ?? 'Monthly',
    [selectedMonth],
  );

  const friendNameById = useMemo(
    () => new Map(friends.map((f) => [f.id, f.name])),
    [friends],
  );

  const effectiveList = useMemo(() => {
    if (filter === 'to_pay') return toPayList;
    if (filter === 'to_collect') return toCollectList;
    return pendingList;
  }, [filter, toPayList, toCollectList, pendingList]);

  const budgetPercent = useMemo(() => {
    if (!monthlyBudget || monthlyBudget <= 0) return null;
    return Math.min(100, Math.round((monthlySummary.myMonthlySpend / monthlyBudget) * 100));
  }, [monthlyBudget, monthlySummary.myMonthlySpend]);

  const budgetBarScale = useMemo(() => {
    if (budgetPercent === null) return 0;
    return Math.max(0.03, budgetPercent / 100);
  }, [budgetPercent]);

  const recent5 = useMemo(() => monthlySummary.expenses.slice(0, 5), [monthlySummary.expenses]);

  const groupedRecent = useMemo(() => {
    const groups: Array<{ label: string; items: Expense[] }> = [];
    for (const exp of recent5) {
      const label = formatRelativeDateLabel(exp.dateISO);
      const last = groups[groups.length - 1];
      if (last && last.label === label) {
        last.items.push(exp);
      } else {
        groups.push({ label, items: [exp] });
      }
    }
    return groups;
  }, [recent5]);

  const scrollToChecklist = (nextFilter: ChecklistFilter) => {
    triggerHaptic('tick');
    setFilter(nextFilter);
    checklistRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <motion.div
      variants={SECTION_STAGGER_CONTAINER}
      initial="hidden"
      animate="visible"
      className="px-5 pt-2 pb-[136px] space-y-7"
    >
      {/* 1. SCULPTURAL FLAT MATTE HERO SPEND BLOCK (Zero glossy gradients or nested box) */}
      <motion.section
        variants={SECTION_STAGGER_ITEM}
        className="hero-matte-card rounded-[32px] p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="lucent-live-label text-[13px] font-medium opacity-75 tracking-[-0.01em] inline-flex items-center gap-2">
            {isCurrentMonth ? 'This month' : `${monthOnlyName} spend`}
          </span>

          {budgetPercent !== null && monthlyBudget !== null && (
            <span className="lucent-meta text-[13px] font-medium opacity-75 tabular-nums">
              {budgetPercent}% of {formatCurrency(monthlyBudget, currency)}
            </span>
          )}
        </div>

        {/* Hero Currency Display */}
        <div className="flex flex-col gap-3">
          <h1 className="font-display font-extrabold text-[56px] leading-[1.08] tracking-[-0.045em] m-0">
            <AnimatedAmount value={monthlySummary.myMonthlySpend} currency={currency} />
          </h1>

          {/* Sleek 4px flat pill progress bar */}
          {budgetPercent !== null && (
            <div
              className="lucent-progress-track relative h-1 w-full rounded-full overflow-hidden"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--md-on-primary-container) 16%, transparent)',
              }}
            >
              <motion.div
                initial={false}
                animate={{ scaleX: budgetBarScale }}
                transition={SPRING_EXPRESSIVE}
                className="lucent-progress-fill h-full w-full rounded-full will-change-transform"
                style={{
                  transformOrigin: 'left',
                  backgroundColor:
                    budgetPercent >= 95 ? 'var(--md-owe-fg)' : 'var(--md-primary)',
                }}
              />
              <span
                aria-hidden="true"
                className="lucent-progress-pip"
                style={{ left: `${Math.max(2, Math.min(99, budgetPercent))}%` }}
              />
            </div>
          )}
        </div>

        {/* Calm unboxed footer row separated by razor-thin hairline */}
        <div
          className="pt-3.5 border-t space-y-3"
          style={{
            borderColor: 'color-mix(in srgb, var(--md-on-primary-container) 12%, transparent)',
          }}
        >
          <div className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
            <button
              type="button"
              onClick={() => scrollToChecklist('to_pay')}
              className="text-left min-w-0 py-0.5 cursor-pointer hover:opacity-80 transition-opacity"
            >
              <div className="text-[11.5px] font-medium opacity-70 whitespace-nowrap">
                You owe
              </div>
              <div
                className={`font-display font-bold text-[16px] leading-tight mt-0.5 tabular-nums ${
                  totalToPay === 0 ? 'opacity-50' : ''
                }`}
                style={{ color: totalToPay > 0 ? 'var(--md-owe-fg)' : 'inherit' }}
              >
                <AnimatedAmount value={totalToPay} currency={currency} />
              </div>
            </button>

            <button
              type="button"
              onClick={() => scrollToChecklist('to_collect')}
              className="text-left min-w-0 py-0.5 cursor-pointer hover:opacity-80 transition-opacity"
            >
              <div className="text-[11.5px] font-medium opacity-70 whitespace-nowrap">
                Owed to you
              </div>
              <div
                className={`font-display font-bold text-[16px] leading-tight mt-0.5 tabular-nums ${
                  totalToCollect === 0 ? 'opacity-50' : ''
                }`}
                style={{ color: totalToCollect > 0 ? 'var(--md-collect-fg)' : 'inherit' }}
              >
                <AnimatedAmount value={totalToCollect} currency={currency} />
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tick');
                setShowMathPeek((v) => !v);
              }}
              aria-expanded={showMathPeek}
              aria-label="Toggle monthly cash details"
              className="min-h-[38px] pl-2 py-1 inline-flex items-center gap-1 text-[12.5px] font-semibold opacity-75 hover:opacity-100 cursor-pointer shrink-0 transition-opacity"
            >
              <span>Details</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  showMathPeek ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>

          <AnimatePresence>
            {showMathPeek && (
              <motion.div
                initial={{ opacity: 0, y: -6, scaleY: 0.94 }}
                animate={{ opacity: 1, y: 0, scaleY: 1 }}
                exit={{ opacity: 0, y: -4, scaleY: 0.96 }}
                transition={SPRING_SNAPPY}
                style={{
                  transformOrigin: 'top center',
                  borderColor: 'color-mix(in srgb, var(--md-on-primary-container) 12%, transparent)',
                }}
                className="pt-2.5 border-t grid grid-cols-3 gap-2 text-[11.5px]"
              >
                <div>
                  <div className="opacity-65">Cash out</div>
                  <div className="font-display font-semibold tabular-nums mt-0.5">
                    {formatCurrency(monthlySummary.outOfPocketCash, currency)}
                  </div>
                </div>
                <div>
                  <div className="opacity-65">Friends paid</div>
                  <div className="font-display font-semibold tabular-nums mt-0.5">
                    {formatCurrency(monthlySummary.totalOwedFromHangouts, currency)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="opacity-65">True share</div>
                  <div className="font-display font-bold tabular-nums mt-0.5">
                    {formatCurrency(monthlySummary.myMonthlySpend, currency)}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.section>

      {/* 2. KEEP-INSPIRED OPEN TABS (Connected M3E Grouped List) */}
      <motion.section
        variants={SECTION_STAGGER_ITEM}
        ref={checklistRef}
        className="space-y-3 scroll-mt-16"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-bold text-[18px] tracking-[-0.02em] text-[var(--md-on-surface)] m-0">
            Open tabs
          </h2>
          {pendingList.length > 0 && (
            <span className="text-[12.5px] font-medium text-[var(--md-on-surface-variant)] tabular-nums">
              {pendingList.length} pending
            </span>
          )}
        </div>

        {pendingList.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={SPRING_EXPRESSIVE}
            className="card-surface rounded-[24px] px-4 py-3.5 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--md-collect-bg)' }}
              >
                <Check
                  className="w-4 h-4"
                  style={{ color: 'var(--md-collect-fg)' }}
                  strokeWidth={2.5}
                />
              </div>
              <span className="font-display font-semibold text-[15px] text-[var(--md-on-surface)] truncate">
                All square
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('click');
                onOpenQuickHangout();
              }}
              className="min-h-[36px] px-2 -mr-1 rounded-full text-[13px] font-semibold text-[var(--md-primary)] cursor-pointer shrink-0 hover:opacity-80 transition-opacity"
            >
              Log hangout
            </button>
          </motion.div>
        ) : (
          <div className="space-y-3">
            <SegmentedPill
              layoutId="openTabsFilter"
              value={filter}
              onChange={setFilter}
              options={[
                { id: 'to_pay', label: 'To pay', count: toPayList.length },
                { id: 'to_collect', label: 'To collect', count: toCollectList.length },
                { id: 'all', label: 'All', count: pendingList.length },
              ]}
            />

            <div className="flex flex-col gap-[3px]">
              <AnimatePresence mode="popLayout">
                {effectiveList.length > 0 ? (
                  effectiveList.map((ledger, idx) => {
                    const isToPay = ledger.netBalance < 0;
                    const semanticColor = isToPay ? 'var(--md-owe-fg)' : 'var(--md-collect-fg)';
                    const cleanSubtitle =
                      ledger.simplification.mutualOffset > 0
                        ? `${ledger.contextSubtitle} · Netted ${formatCurrency(
                            ledger.simplification.mutualOffset,
                            currency,
                          )}`
                        : ledger.contextSubtitle;
                    const radiusClass = getGroupedCardRadiusClass(idx, effectiveList.length);

                    return (
                      <SwipeToSettleRow
                        key={ledger.friend.id}
                        friendId={ledger.friend.id}
                        netBalance={ledger.netBalance}
                        radiusClass={radiusClass}
                        onSettle={onSettleFriend}
                        onOpenFriend={onOpenFriend}
                        canPayUpi={isToPay && Boolean(ledger.friend.upiId)}
                        onPayUpi={onPayUpi}
                        onShareFriend={onShareFriend}
                        cardClassName="px-3.5 py-3.5"
                      >
                        {({ checkingOff, triggerSettle }) => (
                          <>
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              {/* Clean 22px circular checkbox inside 44px touch target (no stray vertical bar) */}
                              <button
                                type="button"
                                onClick={triggerSettle}
                                aria-label={`Settle ${formatCurrency(
                                  Math.abs(ledger.netBalance),
                                  currency,
                                )} with ${ledger.friend.name}`}
                                className="w-11 h-11 -ml-1.5 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
                              >
                                <motion.span
                                  animate={{
                                    scale: checkingOff ? 1.12 : 1,
                                    backgroundColor: checkingOff
                                      ? 'var(--md-primary)'
                                      : 'transparent',
                                    borderColor: checkingOff ? 'var(--md-primary)' : semanticColor,
                                  }}
                                  transition={SPRING_SNAPPY}
                                  className="w-[22px] h-[22px] rounded-full border-[1.8px] flex items-center justify-center"
                                >
                                  <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none">
                                    <motion.path
                                      d="M5 13l4 4L19 7"
                                      stroke={checkingOff ? 'var(--md-on-primary)' : 'currentColor'}
                                      strokeWidth={3}
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      initial={{ pathLength: 0, opacity: 0 }}
                                      animate={{
                                        pathLength: checkingOff ? 1 : 0,
                                        opacity: checkingOff ? 1 : 0,
                                      }}
                                      transition={SPRING_SNAPPY}
                                    />
                                  </svg>
                                </motion.span>
                              </button>

                              <div className="min-w-0 flex-1">
                                <div
                                  className={`font-display font-semibold text-[15.5px] leading-snug text-[var(--md-on-surface)] truncate transition-opacity ${
                                    checkingOff ? 'line-through opacity-55' : ''
                                  }`}
                                >
                                  {ledger.friend.name}
                                </div>
                                <div
                                  className={`text-[12.5px] text-[var(--md-on-surface-variant)] whitespace-nowrap truncate mt-0.5 transition-opacity ${
                                    checkingOff ? 'opacity-45' : ''
                                  }`}
                                >
                                  {cleanSubtitle}
                                </div>
                              </div>
                            </div>

                            <div
                              className="font-display font-bold text-[16.5px] tabular-nums shrink-0"
                              style={{ color: semanticColor }}
                            >
                              {isToPay ? '' : '+'}
                              {formatCurrency(Math.abs(ledger.netBalance), currency)}
                            </div>
                          </>
                        )}
                      </SwipeToSettleRow>
                    );
                  })
                ) : (
                  <motion.div
                    key={`empty-sub-${filter}`}
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={SPRING_EXPRESSIVE}
                    className="card-surface rounded-[24px] px-4 py-3.5 flex items-center justify-between gap-3"
                  >
                    <span className="text-[13.5px] font-medium text-[var(--md-on-surface-variant)]">
                      {filter === 'to_pay'
                        ? 'Nothing to pay right now.'
                        : 'Nobody owes you right now.'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('tick');
                        setFilter(filter === 'to_pay' ? 'to_collect' : 'to_pay');
                      }}
                      className="min-h-[34px] px-3 rounded-full text-[12px] font-semibold matte-pill cursor-pointer shrink-0"
                    >
                      {filter === 'to_pay'
                        ? `Collect ${toCollectList.length}`
                        : `Pay ${toPayList.length}`}
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        )}
      </motion.section>

      {/* 3. RECENT EXPENSES (M3E Contiguous Grouped List) */}
      <motion.section variants={SECTION_STAGGER_ITEM} className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-bold text-[18px] tracking-[-0.02em] text-[var(--md-on-surface)] m-0">
            Recent
          </h2>
          {monthlySummary.expenses.length > 5 && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tick');
                onViewAllLedger();
              }}
              className="min-h-[36px] px-2 -mr-2 rounded-full text-[13.5px] font-semibold text-[var(--md-primary)] cursor-pointer hover:opacity-80 transition-opacity"
            >
              See all
            </button>
          )}
        </div>

        {groupedRecent.length === 0 ? (
          <div className="card-surface rounded-[24px] p-6 text-center">
            <p className="text-sm font-medium text-[var(--md-on-surface)] m-0">
              No expenses in {monthOnlyName} yet.
            </p>
            <p className="text-xs text-[var(--md-on-surface-variant)] mt-1 mb-0">
              Tap + below to log a spend or hangout.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedRecent.map((group) => (
              <div key={group.label} className="space-y-2">
                <div className="text-[12px] font-medium text-[var(--md-on-surface-variant)] px-1">
                  {group.label}
                </div>

                <div className="flex flex-col gap-[3px]">
                  {group.items.map((exp, itemIdx) => {
                    let contextLabel = 'Solo';
                    if (exp.type === 'friend_paid') {
                      const payer = exp.paidByFriendId
                        ? friendNameById.get(exp.paidByFriendId) ?? 'Friend'
                        : 'Friend';
                      contextLabel = `Paid by ${payer}`;
                    } else if (exp.type === 'i_paid') {
                      const peopleCount = exp.splits.length + (exp.myShare > 0 ? 1 : 0);
                      contextLabel =
                        peopleCount > 1
                          ? `Split ×${peopleCount}`
                          : `For ${exp.splits
                              .map((s) => friendNameById.get(s.friendId) ?? 'Friend')
                              .join(', ')}`;
                    }

                    const isSplit = exp.myShare !== exp.totalAmount;
                    const radiusClass = getGroupedCardRadiusClass(itemIdx, group.items.length);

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
                            <div className="text-[12.5px] text-[var(--md-on-surface-variant)] truncate mt-0.5">
                              {contextLabel}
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
              </div>
            ))}
          </div>
        )}
      </motion.section>

      {/* Optional One-Time Milestone Feedback Note (after 10+ expenses & 3+ days; never pops up) */}
      <AnimatePresence>
        {showMilestoneFeedbackNote && onOpenFeedback && onDismissFeedbackNote && (
          <motion.section
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={SPRING_EXPRESSIVE}
            className="card-surface rounded-[22px] pl-4 pr-2 py-2.5 flex items-center justify-between gap-2"
            aria-label="Optional app feedback"
          >
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tick');
                onOpenFeedback();
              }}
              className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer min-h-[40px]"
            >
              <span
                className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--md-primary-container)',
                  color: 'var(--md-on-primary-container)',
                }}
              >
                <Star className="w-4 h-4" strokeWidth={2} />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-[var(--md-on-surface)] truncate">
                  Enjoying expend so far?
                </span>
                <span className="block text-[11.5px] text-[var(--md-on-surface-variant)] truncate">
                  Rate it or share an idea anytime
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tick');
                onDismissFeedbackNote();
              }}
              aria-label="Dismiss feedback note"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.section>
        )}
      </AnimatePresence>
    </motion.div>
  );
});

HomeView.displayName = 'HomeView';
