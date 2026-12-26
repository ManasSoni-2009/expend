import React, { memo, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, LogIn, ShieldCheck, Users, X } from 'lucide-react';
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
  signingIn?: boolean;
  accountLabel?: string;
  defaultDisplayName?: string;
  onSignIn: () => void;
  onJoin: (params: {
    invite: ParsedInviteLink;
    displayName: string;
    slotId?: string;
  }) => Promise<{ ok: boolean; error?: string; requiresAuth?: boolean }>;
  onClose: () => void;
}

export const InviteJoinSheet: React.FC<InviteJoinSheetProps> = memo(({
  invite,
  mode,
  signedIn,
  signingIn = false,
  accountLabel,
  defaultDisplayName,
  onSignIn,
  onJoin,
  onClose,
}) => {
  const [selectedSlot, setSelectedSlot] = useState<string>('new');
  const [displayName, setDisplayName] = useState(defaultDisplayName ?? '');
  const [joining, setJoining] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [authRequiredOverride, setAuthRequiredOverride] = useState(false);

  useEffect(() => {
    setSelectedSlot(invite?.slots?.[0]?.id ?? 'new');
    setDisplayName(defaultDisplayName ?? '');
    setJoining(false);
    setErrorMsg(null);
    setAuthRequiredOverride(false);
  }, [invite?.circleId, defaultDisplayName]);

  useEffect(() => {
    if (signedIn) setAuthRequiredOverride(false);
  }, [signedIn]);

  const needsSignIn = !signedIn || authRequiredOverride;

  const handleConfirm = async () => {
    if (!invite || joining) return;
    if (needsSignIn) {
      setErrorMsg(null);
      triggerHaptic('tick');
      onSignIn();
      return;
    }
    const chosen = invite.slots.find((s) => s.id === selectedSlot);
    const finalName = chosen ? chosen.name : displayName.trim() || 'Member';
    setJoining(true);
    setErrorMsg(null);
    try {
      const result = await onJoin({
        invite,
        displayName: finalName,
        slotId: chosen?.id,
      });
      if (result.ok) {
        onClose();
      } else {
        if (result.requiresAuth) setAuthRequiredOverride(true);
        setErrorMsg(result.error || 'Could not join this group. Please try again.');
      }
    } catch {
      setErrorMsg('Something went wrong while joining. Please try again.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <AnimatePresence>
      {invite && (
        <MotionSheet onClose={onClose} ariaLabelledBy="invite-join-title" maxHeightClass="max-h-[86dvh]">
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

                {needsSignIn ? (
                  <div className="matte-well rounded-[18px] p-3.5 flex items-start gap-2.5 text-left">
                    <LogIn className="w-4 h-4 shrink-0 mt-0.5 text-[var(--md-primary)]" />
                    <div className="text-xs leading-relaxed text-[var(--md-on-surface-variant)]">
                      <span className="font-semibold text-[var(--md-on-surface)]">Sign in required.</span>{' '}
                      Sign in with Google to join this live group and sync with your friends. You’ll return right here to finish joining.
                    </div>
                  </div>
                ) : accountLabel ? (
                  <div className="matte-well rounded-[16px] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[var(--md-on-surface-variant)]">
                    <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: 'var(--md-collect-fg)' }} />
                    <span className="truncate">
                      Signed in as <strong className="text-[var(--md-on-surface)]">{accountLabel}</strong>
                    </span>
                  </div>
                ) : null}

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
                              setErrorMsg(null);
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
                          setErrorMsg(null);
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

                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-[16px] p-3 flex items-start gap-2 text-xs leading-relaxed"
                    style={{ backgroundColor: 'var(--md-owe-bg)', color: 'var(--md-owe-fg)' }}
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  transition={SPRING_SNAPPY}
                  disabled={joining || signingIn}
                  onClick={() => void handleConfirm()}
                  className="primary-solid-btn w-full h-[52px] rounded-full font-display font-bold text-[15px] cursor-pointer disabled:opacity-55"
                >
                  {needsSignIn
                    ? signingIn
                      ? 'Opening Google Sign-In…'
                      : 'Sign in with Google to join'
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
