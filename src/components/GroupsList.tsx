import React, { memo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  ChevronRight,
  Heart,
  Home,
  Plane,
  Plus,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type {
  CurrencySymbol,
  Friend,
  GroupKind,
  GroupSummary,
  ThemeMode,
} from '../types/ledger';
import { getFriendAvatarStyle, getGroupedCardRadiusClass } from '../design/tokens';
import { formatCurrency, toPaise } from '../engine/currency';
import { SPRING_SNAPPY } from '../design/motion';
import { triggerHaptic } from '../design/haptics';
import { keepInputVisible } from '../hooks/useViewportKeyboard';
import { AccordionSection } from './AccordionSection';
import { AnimatedAmount } from './AnimatedAmount';

export const GROUP_KIND_META: Record<
  GroupKind,
  { label: string; Icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }
> = {
  trip: { label: 'Trip', Icon: Plane },
  home: { label: 'Home', Icon: Home },
  couple: { label: 'Couple', Icon: Heart },
  event: { label: 'Event', Icon: Sparkles },
  other: { label: 'Group', Icon: Users },
};

interface GroupsListProps {
  summaries: GroupSummary[];
  friends: Friend[];
  currency: CurrencySymbol;
  mode: ThemeMode;
  onOpenGroup: (groupId: string) => void;
  onCreateGroup: (draft: { name: string; kind: GroupKind; memberIds: string[]; defaultCurrency?: string }) => void;
}

export const GroupsList: React.FC<GroupsListProps> = memo(({
  summaries,
  friends,
  currency,
  mode,
  onOpenGroup,
  onCreateGroup,
}) => {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<GroupKind>('trip');
  const [defaultCurrency, setDefaultCurrency] = useState<string>('');
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [showArchived, setShowArchived] = useState(false);

  const activeGroups = summaries.filter((s) => !s.group.archivedAt);
  const archivedGroups = summaries.filter((s) => Boolean(s.group.archivedAt));
  const activeFriends = friends.filter((f) => !f.deletedAt);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    onCreateGroup({
      name: clean,
      kind,
      memberIds,
      ...(defaultCurrency ? { defaultCurrency } : {}),
    });
    setName('');
    setKind('trip');
    setDefaultCurrency('');
    setMemberIds([]);
    setCreating(false);
  };

  const renderCard = (summary: GroupSummary, idx: number, total: number) => {
    const meta = GROUP_KIND_META[summary.group.kind] ?? GROUP_KIND_META.other;
    const Icon = meta.Icon;
    const avatarStyle = getFriendAvatarStyle(summary.group.colorToken, mode);
    const netPaise = toPaise(summary.myNetInGroup);
    const isLive = Boolean(summary.group.sharedCircleId);
    const netColor =
      netPaise > 0
        ? 'var(--md-collect-fg)'
        : netPaise < 0
          ? 'var(--md-owe-fg)'
          : 'var(--md-on-surface-variant)';

    const shownMembers = summary.members.slice(0, 3);
    const extraCount = Math.max(0, summary.members.length - shownMembers.length);

    return (
      <motion.button
        key={summary.group.id}
        type="button"
        whileTap={{ scale: 0.985 }}
        transition={SPRING_SNAPPY}
        onClick={() => {
          triggerHaptic('tick');
          onOpenGroup(summary.group.id);
        }}
        className={`card-surface w-full px-4 py-4 ${getGroupedCardRadiusClass(idx, total)} flex items-center justify-between gap-3 text-left cursor-pointer`}
      >
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div
            className="w-11 h-11 rounded-full flex items-center justify-center shrink-0"
            style={avatarStyle}
          >
            <Icon className="w-5 h-5" strokeWidth={2} />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-display font-semibold text-[16px] text-[var(--md-on-surface)] truncate">
                {summary.group.name}
              </span>
              {isLive && (
                <span
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                  style={{ background: 'var(--md-collect-bg)', color: 'var(--md-collect-fg)' }}
                >
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--md-collect-fg)' }} />
                  Live
                </span>
              )}
              {summary.openDisputeCount > 0 && (
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: 'var(--md-owe-fg)' }}
                  aria-label="Open mismatch flag"
                />
              )}
            </div>

            <div className="flex items-center gap-2 mt-1">
              {shownMembers.length > 0 && (
                <div className="flex items-center -space-x-1.5 shrink-0">
                  {shownMembers.map((m) => (
                    <span
                      key={m.id}
                      style={{
                        ...getFriendAvatarStyle(m.colorToken, mode),
                        boxShadow: '0 0 0 1.5px var(--md-surface-container)',
                      }}
                      className="w-5 h-5 rounded-full text-[9px] font-bold flex items-center justify-center"
                    >
                      {m.name.charAt(0).toUpperCase()}
                    </span>
                  ))}
                  {extraCount > 0 && (
                    <span className="w-5 h-5 rounded-full text-[9px] font-bold flex items-center justify-center matte-well text-[var(--md-on-surface-variant)]">
                      +{extraCount}
                    </span>
                  )}
                </div>
              )}
              <span className="text-[12px] text-[var(--md-on-surface-variant)] truncate tabular-nums">
                {summary.expenseCount} {summary.expenseCount === 1 ? 'expense' : 'expenses'}
                {summary.totalGroupSpend > 0
                  ? ` · ${formatCurrency(summary.totalGroupSpend, currency)}`
                  : ''}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="text-right">
            <div className="text-[11px] font-semibold leading-tight" style={{ color: netColor }}>
              {netPaise === 0 ? 'Settled' : netPaise > 0 ? 'Owes you' : 'You owe'}
            </div>
            {netPaise !== 0 && (
              <div
                className="font-display font-bold text-[15.5px] leading-tight mt-0.5 tabular-nums"
                style={{ color: netColor }}
              >
                <AnimatedAmount value={Math.abs(summary.myNetInGroup)} currency={currency} />
              </div>
            )}
          </div>
          <ChevronRight className="w-4 h-4 text-[var(--md-on-surface-variant)] opacity-45 shrink-0" />
        </div>
      </motion.button>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between px-0.5">
        <h2 className="font-display font-bold text-[18px] tracking-[-0.02em] text-[var(--md-on-surface)] m-0">
          Groups
        </h2>
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          transition={SPRING_SNAPPY}
          onClick={() => {
            triggerHaptic('tick');
            setCreating((v) => !v);
          }}
          className="min-h-[34px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-[12px] font-semibold matte-pill cursor-pointer"
        >
          {creating ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{creating ? 'Cancel' : 'New group'}</span>
        </motion.button>
      </div>

      <AnimatePresence>
        {creating && (
          <motion.form
            initial={{ opacity: 0, y: -6, scaleY: 0.95 }}
            animate={{ opacity: 1, y: 0, scaleY: 1 }}
            exit={{ opacity: 0, y: -4, scaleY: 0.96 }}
            transition={SPRING_SNAPPY}
            style={{ transformOrigin: 'top center' }}
            onSubmit={handleSubmit}
            className="card-surface rounded-[24px] p-4 space-y-3"
          >
            <div className="focus-ring-field rounded-[16px] matte-well">
              <input
                type="text"
                autoFocus
                value={name}
                onFocus={(e) => keepInputVisible(e.currentTarget)}
                onChange={(e) => setName(e.target.value)}
                placeholder="Group name (e.g. Goa Trip, Flatmates)"
                aria-label="Group name"
                className="w-full min-h-[44px] px-3.5 bg-transparent text-sm text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)] border-0 outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(['trip', 'home', 'couple', 'event'] as GroupKind[]).map((k) => {
                const { label, Icon } = GROUP_KIND_META[k];
                const active = kind === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      triggerHaptic('tick');
                      setKind(k);
                    }}
                    className="min-h-[34px] px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--md-primary)' : 'var(--md-surface-container-high)',
                      color: active ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                    }}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {activeFriends.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {activeFriends.map((f) => {
                  const selected = memberIds.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('tick');
                        setMemberIds((prev) =>
                          prev.includes(f.id) ? prev.filter((id) => id !== f.id) : [...prev, f.id],
                        );
                      }}
                      className="min-h-[34px] px-3 rounded-full text-xs font-semibold shrink-0 cursor-pointer transition-colors"
                      style={{
                        backgroundColor: selected
                          ? 'var(--md-primary-container)'
                          : 'var(--md-surface-container-high)',
                        color: selected
                          ? 'var(--md-on-primary-container)'
                          : 'var(--md-on-surface-variant)',
                      }}
                    >
                      {f.name}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <span className="text-[11px] font-medium text-[var(--md-on-surface-variant)] shrink-0 pr-0.5">
                Default currency:
              </span>
              {['', 'INR', 'USD', 'EUR', 'GBP', 'THB'].map((code) => (
                <button
                  key={code || 'base'}
                  type="button"
                  onClick={() => {
                    triggerHaptic('tick');
                    setDefaultCurrency(code);
                  }}
                  className="h-7 px-2.5 rounded-full text-[11px] font-semibold shrink-0 cursor-pointer"
                  style={{
                    backgroundColor:
                      defaultCurrency === code ? 'var(--md-primary)' : 'var(--md-surface-container-high)',
                    color:
                      defaultCurrency === code ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                  }}
                >
                  {code || 'App default'}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={!name.trim()}
              className="primary-solid-btn w-full min-h-[44px] rounded-full font-display font-bold text-sm cursor-pointer disabled:opacity-45"
            >
              Create group
            </button>
          </motion.form>
        )}
      </AnimatePresence>

      {activeGroups.length === 0 ? (
        <div className="card-surface rounded-[24px] p-6 text-center space-y-1">
          <p className="font-display font-semibold text-[15px] text-[var(--md-on-surface)] m-0">
            No groups yet
          </p>
          <p className="text-xs text-[var(--md-on-surface-variant)] m-0">
            Start a trip or home group to keep shared expenses organized and optionally sync live.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-[3px]">
          {activeGroups.map((s, idx) => renderCard(s, idx, activeGroups.length))}
        </div>
      )}

      {archivedGroups.length > 0 && (
        <div className="pt-1 space-y-2">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('tick');
              setShowArchived((v) => !v);
            }}
            aria-expanded={showArchived}
            className="w-full min-h-[36px] px-1 flex items-center justify-between text-[12.5px] font-medium text-[var(--md-on-surface-variant)] cursor-pointer"
          >
            <span>Past trips &amp; archived ({archivedGroups.length})</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ${showArchived ? 'rotate-180' : ''}`}
            />
          </button>
          <AccordionSection open={showArchived} innerClassName="flex flex-col gap-[3px] opacity-80">
            {archivedGroups.map((s, idx) => renderCard(s, idx, archivedGroups.length))}
          </AccordionSection>
        </div>
      )}
    </div>
  );
});

GroupsList.displayName = 'GroupsList';
