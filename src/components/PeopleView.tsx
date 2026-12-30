import React, { memo, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeftRight,
  Check,
  ChevronRight,
  Plus,
  X,
} from 'lucide-react';
import type {
  CircleSimplificationPlan,
  CurrencySymbol,
  Friend,
  FriendLedger,
  GroupKind,
  GroupSummary,
  SmartOffsetPlan,
  ThemeMode,
} from '../types/ledger';
import { GroupsList } from './GroupsList';
import { SegmentedPill } from './SegmentedPill';
import {
  SECTION_STAGGER_CONTAINER,
  SECTION_STAGGER_ITEM,
  SPRING_SNAPPY,
} from '../design/motion';
import { getFriendAvatarStyle, getGroupedCardRadiusClass } from '../design/tokens';
import { formatCurrency, roundCurrency } from '../engine/currency';
import { formatRelativeDateLabel } from '../engine/ledger';
import { AnimatedAmount } from './AnimatedAmount';
import { SwipeToSettleRow } from './SwipeToSettleRow';
import { triggerHaptic } from '../design/haptics';
import { keepInputVisible } from '../hooks/useViewportKeyboard';

interface PeopleViewProps {
  ledgers: FriendLedger[];
  friends: Friend[];
  groupSummaries: GroupSummary[];
  totalToPay: number;
  totalToCollect: number;
  smartOffsetPlan: SmartOffsetPlan;
  circlePlan: CircleSimplificationPlan;
  currency: CurrencySymbol;
  mode: ThemeMode;
  initialSubTab?: 'friends' | 'groups';
  activeSubTab?: 'friends' | 'groups';
  onSubTabChange?: (next: 'friends' | 'groups') => void;
  onOpenFriend: (friendId: string) => void;
  onOpenGroup: (groupId: string) => void;
  onCreateGroup: (draft: { name: string; kind: GroupKind; memberIds: string[]; defaultCurrency?: string }) => void;
  onSettleFriend: (friendId: string, netBalance: number) => void;
  onAddFriend: (name: string) => void;
  onOpenSimplify: () => void;
  onPayUpi?: (friendId: string) => void;
  onShareFriend?: (friendId: string) => void;
}

function getSettledContextSubtitle(ledger: FriendLedger): string {
  const latestExpense = ledger.timeline.find((t) => t.kind === 'expense');
  if (latestExpense) {
    return `Last: ${latestExpense.title} · ${formatRelativeDateLabel(latestExpense.dateISO)}`;
  }
  if (ledger.lastActivityDateISO) {
    return `Settled · ${formatRelativeDateLabel(ledger.lastActivityDateISO)}`;
  }
  return 'No hangouts yet';
}

export const PeopleView: React.FC<PeopleViewProps> = memo(({
  ledgers,
  friends,
  groupSummaries,
  totalToPay,
  totalToCollect,
  smartOffsetPlan,
  circlePlan,
  currency,
  mode,
  initialSubTab = 'friends',
  activeSubTab,
  onSubTabChange,
  onOpenFriend,
  onOpenGroup,
  onCreateGroup,
  onSettleFriend,
  onAddFriend,
  onOpenSimplify,
  onPayUpi,
  onShareFriend,
}) => {
  const [localSubTab, setLocalSubTab] = useState<'friends' | 'groups'>(initialSubTab);
  const subTab = activeSubTab ?? localSubTab;
  const setSubTab = (next: 'friends' | 'groups') => {
    setLocalSubTab(next);
    onSubTabChange?.(next);
  };
  useEffect(() => {
    if (activeSubTab) setLocalSubTab(activeSubTab);
  }, [activeSubTab]);
  const [addingFriend, setAddingFriend] = useState(false);
  const [newName, setNewName] = useState('');

  const activeLedgers = ledgers.filter((l) => l.status !== 'settled');
  const settledLedgers = ledgers.filter((l) => l.status === 'settled');
  const netStanding = roundCurrency(totalToCollect - totalToPay);

  const showSimplifyStrip =
    circlePlan.paymentsSaved > 0 ||
    circlePlan.hasPeerDebts ||
    smartOffsetPlan.suggestions.length > 0;

  let simplifyStripLabel = '';
  if (circlePlan.paymentsSaved > 0) {
    simplifyStripLabel = `Simplify ${circlePlan.transfersBefore} tabs into ${circlePlan.transfersAfter} ${
      circlePlan.transfersAfter === 1 ? 'payment' : 'payments'
    }`;
  } else if (smartOffsetPlan.paymentsSaved > 0) {
    simplifyStripLabel = `Simplify ${smartOffsetPlan.transfersBefore} tabs into ${smartOffsetPlan.transfersAfterAll} ${
      smartOffsetPlan.transfersAfterAll === 1 ? 'payment' : 'payments'
    }`;
  } else if (smartOffsetPlan.suggestions.length > 0) {
    simplifyStripLabel = `Redirect up to ${formatCurrency(smartOffsetPlan.maxOffsettable, currency)} directly`;
  } else if (circlePlan.hasPeerDebts) {
    simplifyStripLabel = `${circlePlan.peerEdgeCount} ${
      circlePlan.peerEdgeCount === 1 ? 'group balance' : 'group balances'
    } between friends`;
  }

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onAddFriend(trimmed);
    setNewName('');
    setAddingFriend(false);
  };

  return (
    <motion.div
      variants={SECTION_STAGGER_CONTAINER}
      initial="hidden"
      animate="visible"
      className="px-5 pt-2 pb-[136px] space-y-6"
    >
      {/* 1. CALM HUMAN EDITORIAL NET HEADER */}
      <motion.section variants={SECTION_STAGGER_ITEM} className="pt-1 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-medium text-[var(--md-on-surface-variant)]">
            Net balance
          </span>

          <motion.button
            type="button"
            whileTap={{ scale: 0.94, borderRadius: '14px' }}
            transition={SPRING_SNAPPY}
            onClick={() => {
              triggerHaptic('tick');
              setAddingFriend((v) => !v);
            }}
            className="min-h-[34px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-[12px] font-semibold matte-pill cursor-pointer shrink-0"
          >
            {addingFriend ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{addingFriend ? 'Cancel' : 'Add'}</span>
          </motion.button>
        </div>

        <h1
          className="font-display font-extrabold text-[44px] leading-[1.04] tracking-[-0.04em] m-0"
          style={{
            color:
              netStanding > 0
                ? 'var(--md-collect-fg)'
                : netStanding < 0
                  ? 'var(--md-owe-fg)'
                  : 'var(--md-on-surface)',
          }}
        >
          <AnimatedAmount
            value={netStanding}
            currency={currency}
            showPlus={netStanding > 0}
            showMinus={netStanding < 0}
          />
        </h1>

        <p className="text-[13.5px] font-medium text-[var(--md-on-surface-variant)] tabular-nums m-0">
          {netStanding > 0
            ? `Owed to you · ${formatCurrency(totalToCollect, currency)} in, ${formatCurrency(
                totalToPay,
                currency,
              )} out`
            : netStanding < 0
              ? `You owe overall · ${formatCurrency(totalToCollect, currency)} in, ${formatCurrency(
                  totalToPay,
                  currency,
                )} out`
              : activeLedgers.length > 0
                ? `Even · ${formatCurrency(totalToCollect, currency)} in, ${formatCurrency(
                    totalToPay,
                    currency,
                  )} out`
                : 'All square with friends'}
        </p>

        {/* Inline Add Friend Input */}
        <AnimatePresence>
          {addingFriend && (
            <motion.form
              initial={{ opacity: 0, y: -6, scaleY: 0.94 }}
              animate={{ opacity: 1, y: 0, scaleY: 1 }}
              exit={{ opacity: 0, y: -4, scaleY: 0.96 }}
              transition={SPRING_SNAPPY}
              style={{ transformOrigin: 'top center' }}
              onSubmit={handleCreate}
              className="card-surface rounded-[22px] p-2 mt-2 flex items-center gap-2"
            >
              <div className="focus-ring-field flex-1 min-w-0 rounded-[14px] matte-well">
                <input
                  type="text"
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Friend name (e.g. Kabir)"
                  aria-label="Friend name"
                  onFocus={(e) => keepInputVisible(e.currentTarget)}
                  className="w-full min-h-[42px] px-3.5 bg-transparent text-sm text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)] border-0 outline-none"
                />
              </div>
              <motion.button
                type="submit"
                whileTap={{ scale: 0.94 }}
                transition={SPRING_SNAPPY}
                className="primary-solid-btn min-h-[42px] px-4 rounded-[14px] font-semibold text-sm cursor-pointer shrink-0"
              >
                Save
              </motion.button>
            </motion.form>
          )}
        </AnimatePresence>
      </motion.section>

      {/* 1.5 FRIENDS | GROUPS SEGMENTED SWITCH (Preserves 3-tab dock) */}
      <motion.section variants={SECTION_STAGGER_ITEM}>
        <SegmentedPill
          layoutId="peopleSubTab"
          value={subTab}
          onChange={setSubTab}
          options={[
            { id: 'friends', label: 'Friends', count: activeLedgers.length },
            { id: 'groups', label: 'Groups', count: groupSummaries.filter((g) => !g.group.archivedAt).length },
          ]}
        />
      </motion.section>

      {subTab === 'groups' ? (
        <motion.section variants={SECTION_STAGGER_ITEM}>
          <GroupsList
            summaries={groupSummaries}
            friends={friends}
            currency={currency}
            mode={mode}
            onOpenGroup={onOpenGroup}
            onCreateGroup={onCreateGroup}
          />
        </motion.section>
      ) : (
      <>
      {/* 2. COMPACT SINGLE-ROW SIMPLIFY TRIGGER STRIP (Zero UI Bloat) */}
      {showSimplifyStrip && (
        <motion.section variants={SECTION_STAGGER_ITEM}>
          <motion.button
            type="button"
            whileTap={{ scale: 0.985 }}
            transition={SPRING_SNAPPY}
            onClick={() => {
              triggerHaptic('click');
              onOpenSimplify();
            }}
            className="card-surface w-full min-h-[48px] px-4 py-3 rounded-[20px] flex items-center justify-between gap-2.5 text-left cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <ArrowLeftRight className="w-4 h-4 text-[var(--md-primary)] shrink-0" />
              <span className="text-[13.5px] font-medium text-[var(--md-on-surface)] truncate">
                {simplifyStripLabel}
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--md-on-surface-variant)] opacity-55 shrink-0" />
          </motion.button>
        </motion.section>
      )}

      {/* 3. ACTIVE FRIEND TABS (M3E Connected Grouped List — zero orphan grid cards) */}
      {ledgers.length === 0 ? (
        <motion.div
          variants={SECTION_STAGGER_ITEM}
          className="card-surface rounded-[24px] p-6 text-center"
        >
          <p className="font-display font-semibold text-[15px] text-[var(--md-on-surface)] m-0">
            No friends added yet
          </p>
          <p className="text-xs text-[var(--md-on-surface-variant)] mt-1 mb-0">
            Friends are local tags — no accounts or invites needed. Tap + Add above or log a split.
          </p>
        </motion.div>
      ) : (
        <motion.div variants={SECTION_STAGGER_ITEM} className="space-y-6">
          {activeLedgers.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-0.5">
                <h2 className="font-display font-bold text-[18px] tracking-[-0.02em] text-[var(--md-on-surface)] m-0">
                  Open tabs
                </h2>
                <span className="text-[12px] font-medium text-[var(--md-on-surface-variant)] tabular-nums">
                  {activeLedgers.length} active
                </span>
              </div>

              <div className="flex flex-col gap-[3px]">
                <AnimatePresence mode="popLayout">
                  {activeLedgers.map((ledger, idx) => {
                    const avatarStyle = getFriendAvatarStyle(ledger.friend.colorToken, mode);
                    const initial = ledger.friend.name.charAt(0).toUpperCase();
                    const isPay = ledger.status === 'to_pay';
                    const amountColor = isPay ? 'var(--md-owe-fg)' : 'var(--md-collect-fg)';
                    const radiusClass = getGroupedCardRadiusClass(idx, activeLedgers.length);

                    return (
                      <SwipeToSettleRow
                        key={ledger.friend.id}
                        friendId={ledger.friend.id}
                        netBalance={ledger.netBalance}
                        radiusClass={radiusClass}
                        onSettle={onSettleFriend}
                        onOpenFriend={onOpenFriend}
                        canPayUpi={isPay && Boolean(ledger.friend.upiId)}
                        onPayUpi={onPayUpi}
                        onShareFriend={onShareFriend}
                        cardClassName="px-4 py-4"
                      >
                        {() => (
                          <>
                            <div className="flex items-center gap-3.5 min-w-0 flex-1">
                              <div
                                className="w-11 h-11 rounded-full flex items-center justify-center font-display font-bold text-[17px] shrink-0"
                                style={avatarStyle}
                              >
                                {initial}
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="font-display font-semibold text-[16px] leading-snug text-[var(--md-on-surface)] truncate">
                                  {ledger.friend.name}
                                </div>
                                <div className="text-[12.5px] text-[var(--md-on-surface-variant)] truncate mt-0.5">
                                  {ledger.contextSubtitle}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <div className="text-right">
                                <div
                                  className="text-[11px] font-semibold leading-tight"
                                  style={{ color: amountColor }}
                                >
                                  {isPay ? 'You owe' : 'Owes you'}
                                </div>
                                <div
                                  className="font-display font-bold text-[16px] leading-tight mt-0.5 tabular-nums"
                                  style={{ color: amountColor }}
                                >
                                  <AnimatedAmount
                                    value={Math.abs(ledger.netBalance)}
                                    currency={currency}
                                  />
                                </div>
                              </div>
                              <ChevronRight className="w-4 h-4 text-[var(--md-on-surface-variant)] opacity-45 shrink-0" />
                            </div>
                          </>
                        )}
                      </SwipeToSettleRow>
                    );
                  })}
                </AnimatePresence>
              </div>
            </section>
          )}

          {/* 4. SETTLED FRIENDS ROSTER (M3E Connected Grouped List) */}
          {settledLedgers.length > 0 && (
            <section className="space-y-2.5">
              <div className="text-[12.5px] font-medium text-[var(--md-on-surface-variant)] px-0.5">
                Settled
              </div>
              <div className="flex flex-col gap-[3px] opacity-75">
                {settledLedgers.map((ledger, idx) => {
                  const avatarStyle = getFriendAvatarStyle(ledger.friend.colorToken, mode);
                  const initial = ledger.friend.name.charAt(0).toUpperCase();
                  const radiusClass = getGroupedCardRadiusClass(idx, settledLedgers.length);

                  return (
                    <motion.button
                      key={ledger.friend.id}
                      type="button"
                      whileTap={{ scale: 0.985 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => {
                        triggerHaptic('click');
                        onOpenFriend(ledger.friend.id);
                      }}
                      className={`card-surface ledger-row-cv w-full min-h-[64px] px-4 py-3 ${radiusClass} flex items-center justify-between gap-3 text-left cursor-pointer`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        <div
                          className="w-10 h-10 rounded-full flex items-center justify-center font-display font-bold text-[15px] shrink-0"
                          style={avatarStyle}
                        >
                          {initial}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-display font-semibold text-[15.5px] text-[var(--md-on-surface)] truncate">
                            {ledger.friend.name}
                          </div>
                          <div className="text-[12px] text-[var(--md-on-surface-variant)] truncate mt-0.5">
                            {getSettledContextSubtitle(ledger)}
                          </div>
                        </div>
                      </div>

                      <Check
                        className="w-4 h-4 shrink-0"
                        style={{ color: 'var(--md-collect-fg)' }}
                        strokeWidth={2.4}
                        aria-label="Settled"
                      />
                    </motion.button>
                  );
                })}
              </div>
            </section>
          )}
        </motion.div>
      )}
      </>
      )}
    </motion.div>
  );
});

PeopleView.displayName = 'PeopleView';
