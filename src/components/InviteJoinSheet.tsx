import React, { memo, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Users, X } from 'lucide-react';
import type { ParsedInviteLink } from '../engine/circleSync';
import { getFriendAvatarStyle } from '../design/tokens';
import { SPRING_SNAPPY } from '../design/motion';
import { triggerHaptic } from '../design/haptics';
import type { ThemeMode } from '../types/ledger';
import { MotionSheet } from './MotionSheet';

interface InviteJoinSheetProps {
  invite: ParsedInviteLink | null;
  mode: ThemeMode;
  signedIn: boolean;
  defaultDisplayName?: string;
  onSignIn: () => void;
  onJoin: (params: { invite: ParsedInviteLink; displayName: string; slotId?: string }) => Promise<void>;
  onClose: () => void;
}

export const InviteJoinSheet: React.FC<InviteJoinSheetProps> = memo(({
  invite,
  mode,
  signedIn,
  defaultDisplayName,
  onSignIn,
  onJoin,
  onClose,
}) => {
  const [selectedSlot, setSelectedSlot] = useState<string>('new');
  const [displayName, setDisplayName] = useState(defaultDisplayName ?? '');
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    setSelectedSlot(invite?.slots?.[0]?.id ?? 'new');
    setDisplayName(defaultDisplayName ?? '');
    setJoining(false);
  }, [invite?.circleId, defaultDisplayName]);

  const handleConfirm = async () => {
    if (!invite || joining) return;
    if (!signedIn) {
      onSignIn();
      return;
    }
    const chosen = invite.slots.find((s) => s.id === selectedSlot);
    const finalName = chosen ? chosen.name : displayName.trim() || 'Member';
    setJoining(true);
    try {
      await onJoin({
        invite,
        displayName: finalName,
        slotId: chosen?.id,
      });
      onClose();
    } finally {
      setJoining(false);
    }
  };

  return (
    <AnimatePresence>
      {invite && (
        <MotionSheet onClose={onClose} ariaLabelledBy="invite-join-title" maxHeightClass="max-h-[82dvh]">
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
                    id="invite-join-title"
                    className="font-display font-bold text-[17px] tracking-[-0.02em] text-[var(--md-on-surface)] m-0"
                  >
                    Join live group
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
                    aria-label="Close invite"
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
                <div className="matte-well rounded-[24px] p-5 text-center space-y-2">
                  <div
                    className="w-12 h-12 rounded-full mx-auto flex items-center justify-center"
                    style={getFriendAvatarStyle('sage', mode)}
                  >
                    <Users className="w-5 h-5" />
                  </div>
                  <div className="font-display font-bold text-[20px] text-[var(--md-on-surface)]">
                    {invite.groupName || 'Shared Group'}
                  </div>
                  <p className="text-xs text-[var(--md-on-surface-variant)] m-0">
                    Sync expenses, comments, and exact balances in real time — free, with zero daily limits.
                  </p>
                </div>

                {invite.slots.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[12.5px] font-medium text-[var(--md-on-surface-variant)] px-0.5">
                      Which one are you?
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {invite.slots.map((slot) => {
                        const active = selectedSlot === slot.id;
                        return (
                          <button
                            key={slot.id}
                            type="button"
                            onClick={() => {
                              triggerHaptic('tick');
                              setSelectedSlot(slot.id);
                            }}
                            className="min-h-[38px] px-3.5 rounded-full text-xs font-semibold cursor-pointer"
                            style={{
                              backgroundColor: active ? 'var(--md-primary)' : 'var(--md-surface-container-high)',
                              color: active ? 'var(--md-on-primary)' : 'var(--md-on-surface)',
                            }}
                          >
                            {slot.name}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          setSelectedSlot('new');
                        }}
                        className="min-h-[38px] px-3.5 rounded-full text-xs font-semibold cursor-pointer"
                        style={{
                          backgroundColor:
                            selectedSlot === 'new' ? 'var(--md-primary)' : 'var(--md-surface-container-high)',
                          color: selectedSlot === 'new' ? 'var(--md-on-primary)' : 'var(--md-on-surface)',
                        }}
                      >
                        Someone new
                      </button>
                    </div>
                  </div>
                )}

                {(selectedSlot === 'new' || invite.slots.length === 0) && (
                  <div className="focus-ring-field matte-well rounded-[18px]">
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Your name in this group"
                      className="w-full min-h-[44px] px-4 bg-transparent text-sm text-[var(--md-on-surface)] border-0 outline-none"
                    />
                  </div>
                )}

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  transition={SPRING_SNAPPY}
                  disabled={joining}
                  onClick={() => void handleConfirm()}
                  className="primary-solid-btn w-full h-[52px] rounded-full font-display font-bold text-[15px] cursor-pointer disabled:opacity-55"
                >
                  {!signedIn
                    ? 'Sign in with Google to join'
                    : joining
                      ? 'Joining…'
                      : `Join ${invite.groupName || 'group'}`}
                </motion.button>
              </div>
            </>
          )}
        </MotionSheet>
      )}
    </AnimatePresence>
  );
});

InviteJoinSheet.displayName = 'InviteJoinSheet';
