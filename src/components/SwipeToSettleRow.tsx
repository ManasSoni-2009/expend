import React, { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useTransform } from 'framer-motion';
import { Check, Share2, Smartphone } from 'lucide-react';
import { SPRING_EXPRESSIVE, SPRING_SNAPPY } from '../design/motion';
import { triggerHaptic } from '../design/haptics';

interface SwipeToSettleRowProps {
  friendId: string;
  netBalance: number;
  radiusClass: string;
  onSettle: (friendId: string, netBalance: number) => void;
  onOpenFriend: (friendId: string) => void;
  /** Optional quick action revealed on swipe-left (e.g. Pay UPI or Share). */
  canPayUpi?: boolean;
  onPayUpi?: (friendId: string) => void;
  onShareFriend?: (friendId: string) => void;
  cardClassName?: string;
  children: (helpers: {
    checkingOff: boolean;
    triggerSettle: (e: React.MouseEvent) => void;
  }) => React.ReactNode;
}

/**
 * Shared bi-directional swipe container for M3E contiguous grouped rows:
 * - Swipe right -> Mark settled (with haptic threshold tick & double-fire guard)
 * - Swipe left  -> Reveal quick Pay UPI / Share pill hint
 */
export const SwipeToSettleRow: React.FC<SwipeToSettleRowProps> = ({
  friendId,
  netBalance,
  radiusClass,
  onSettle,
  onOpenFriend,
  canPayUpi = false,
  onPayUpi,
  onShareFriend,
  cardClassName = 'px-4 py-3.5',
  children,
}) => {
  const [checkingOff, setCheckingOff] = useState(false);
  const dragX = useMotionValue(0);
  const rightRevealOpacity = useTransform(dragX, [14, 72], [0, 1]);
  const rightRevealScale = useTransform(dragX, [14, 88], [0.85, 1.04]);
  const leftRevealOpacity = useTransform(dragX, [-14, -68], [0, 1]);
  const leftRevealScale = useTransform(dragX, [-14, -84], [0.85, 1.04]);
  const draggingRef = useRef(false);
  const settledOnceRef = useRef(false);
  const crossedThresholdRef = useRef(false);
  const settleTimerRef = useRef<number | null>(null);

  const hasLeftAction = Boolean(onShareFriend || (canPayUpi && onPayUpi));

  useEffect(() => {
    return () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const unsub = dragX.on('change', (val) => {
      const crossed = val > 78 || (hasLeftAction && val < -74);
      if (crossed && !crossedThresholdRef.current) {
        crossedThresholdRef.current = true;
        triggerHaptic('tick');
      } else if (!crossed && crossedThresholdRef.current) {
        crossedThresholdRef.current = false;
      }
    });
    return unsub;
  }, [dragX, hasLeftAction]);

  const isToPay = netBalance < 0;
  const semanticColor = isToPay ? 'var(--md-owe-fg)' : 'var(--md-collect-fg)';

  const triggerSettle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (checkingOff) return;
    setCheckingOff(true);
    triggerHaptic('confirm');
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      onSettle(friendId, netBalance);
    }, 190);
  };

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 42, scale: 0.95 }}
      transition={SPRING_EXPRESSIVE}
      className={`relative overflow-hidden ${radiusClass} will-change-transform`}
    >
      {/* Revealed flat swipe-right-to-settle track */}
      <motion.div
        aria-hidden="true"
        style={{
          opacity: rightRevealOpacity,
          backgroundColor: isToPay ? 'var(--md-owe-bg)' : 'var(--md-collect-bg)',
        }}
        className={`absolute inset-0 ${radiusClass} flex items-center pl-5 gap-2.5`}
      >
        <motion.div
          style={{ scale: rightRevealScale }}
          className="relative z-10 flex items-center gap-2 font-semibold text-sm"
        >
          <span
            className="w-7 h-7 rounded-full flex items-center justify-center"
            style={{
              backgroundColor: semanticColor,
              color: 'var(--md-surface)',
            }}
          >
            <Check className="w-4 h-4" strokeWidth={2.7} />
          </span>
          <span style={{ color: semanticColor }}>
            {isToPay ? 'Mark paid' : 'Mark received'}
          </span>
        </motion.div>
      </motion.div>

      {/* Revealed flat swipe-left quick action track (UPI / Share) */}
      {hasLeftAction && (
        <motion.div
          aria-hidden="true"
          style={{
            opacity: leftRevealOpacity,
            backgroundColor: 'var(--md-primary-container)',
          }}
          className={`absolute inset-0 ${radiusClass} flex items-center justify-end pr-5 gap-2`}
        >
          <motion.div
            style={{ scale: leftRevealScale, color: 'var(--md-on-primary-container)' }}
            className="relative z-10 flex items-center gap-2 font-semibold text-sm"
          >
            {canPayUpi && onPayUpi ? (
              <>
                <Smartphone className="w-4 h-4" />
                <span>Pay UPI</span>
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4" />
                <span>Share</span>
              </>
            )}
          </motion.div>
        </motion.div>
      )}

      {/* Foreground Matte Grouped Row */}
      <motion.div
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: hasLeftAction ? -120 : 0, right: 132 }}
        dragElastic={{ left: hasLeftAction ? 0.22 : 0.04, right: 0.25 }}
        dragSnapToOrigin
        dragTransition={{ bounceStiffness: 420, bounceDamping: 32 }}
        style={{
          x: dragX,
          backgroundColor: checkingOff ? 'var(--md-primary-container)' : undefined,
        }}
        onDragStart={() => {
          draggingRef.current = true;
        }}
        onDragEnd={(_, info) => {
          window.setTimeout(() => {
            draggingRef.current = false;
          }, 80);
          if (!settledOnceRef.current && (info.offset.x > 78 || info.velocity.x > 380)) {
            settledOnceRef.current = true;
            triggerHaptic('confirm');
            onSettle(friendId, netBalance);
          } else if (hasLeftAction && (info.offset.x < -74 || info.velocity.x < -380)) {
            triggerHaptic('click');
            if (canPayUpi && onPayUpi) onPayUpi(friendId);
            else onShareFriend?.(friendId);
          }
        }}
        whileTap={{ scale: 0.985 }}
        transition={SPRING_SNAPPY}
        onClick={() => {
          if (draggingRef.current || checkingOff) return;
          triggerHaptic('tick');
          onOpenFriend(friendId);
        }}
        className={`card-surface relative z-10 ${radiusClass} ${cardClassName} flex items-center justify-between gap-3 cursor-pointer select-none`}
      >
        {children({ checkingOff, triggerSettle })}
      </motion.div>
    </motion.div>
  );
};
