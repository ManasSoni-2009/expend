import React, { useCallback, useEffect, useRef } from 'react';
import { animate, motion, useMotionValue } from 'framer-motion';
import { SCRIM_TRANSITION, SPRING_SHEET } from '../design/motion';
import { triggerHaptic } from '../design/haptics';

export interface SheetDragHandle {
  start: (e: React.PointerEvent) => void;
}

interface MotionSheetProps {
  onClose: () => void;
  ariaLabelledBy: string;
  maxHeightClass?: string;
  asForm?: boolean;
  onSubmit?: (e: React.FormEvent) => void;
  children: (dragControls: SheetDragHandle) => React.ReactNode;
}

/**
 * 120fps solid opaque matte bottom sheet with isolated GPU MotionValue
 * swipe-down drag physics over a dimmed blurred backdrop.
 */
export const MotionSheet: React.FC<MotionSheetProps> = ({
  onClose,
  ariaLabelledBy,
  maxHeightClass = 'max-h-[92dvh]',
  asForm = false,
  onSubmit,
  children,
}) => {
  const dragY = useMotionValue(0);
  const dragAnimRef = useRef<{ stop: () => void } | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragAnimRef.current?.stop();
      cleanupRef.current?.();
    };
  }, []);

  const startHeaderDrag = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      dragAnimRef.current?.stop();
      cleanupRef.current?.();

      const startOffset = dragY.get();
      const startY = e.clientY;
      let lastY = e.clientY;
      let lastTime = performance.now();
      let velocityY = 0;

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        const dy = startOffset + (ev.clientY - startY);
        const clamped = dy >= 0 ? dy : dy * 0.14;
        const now = performance.now();
        const dt = now - lastTime;
        if (dt >= 4) {
          velocityY = velocityY * 0.65 + (((ev.clientY - lastY) / Math.min(48, dt)) * 1000) * 0.35;
          lastY = ev.clientY;
          lastTime = now;
        }
        dragY.set(clamped);
      };

      const onEnd = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        teardown();
        const offset = dragY.get();
        if (offset > 110 || velocityY > 400) {
          triggerHaptic('tick');
          onClose();
        } else {
          dragAnimRef.current = animate(dragY, 0, {
            ...SPRING_SHEET,
            velocity: velocityY,
          });
        }
      };

      const teardown = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
        cleanupRef.current = null;
      };

      cleanupRef.current = teardown;
      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', onEnd, { passive: true });
      window.addEventListener('pointercancel', onEnd, { passive: true });
    },
    [dragY, onClose],
  );

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusTimer = window.setTimeout(() => {
      if (dialogRef.current && !dialogRef.current.contains(document.activeElement)) {
        dialogRef.current.focus({ preventScroll: true });
      }
    }, 30);
    return () => {
      window.clearTimeout(focusTimer);
      prevFocusRef.current?.focus?.({ preventScroll: true });
    };
  }, []);

  const handleObject: SheetDragHandle = { start: startHeaderDrag };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex items-end justify-center outline-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby={ariaLabelledBy}
    >
      {/* Dimmed Scrim with subtle blur strictly on backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={SCRIM_TRANSITION}
        onClick={onClose}
        className="fixed inset-0"
        style={{
          backgroundColor: 'rgba(0, 0, 0, 0.62)',
          backdropFilter: 'blur(4px)',
          WebkitBackdropFilter: 'blur(4px)',
        }}
      />

      {/* Slide-in Transition Wrapper (isolated from dragY MotionValue) */}
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={SPRING_SHEET}
        className="relative z-10 w-full max-w-[430px] flex justify-center"
        style={{ willChange: 'transform' }}
      >
          {asForm ? (
            <motion.form
              onSubmit={onSubmit}
              style={{
                y: dragY,
                maxHeight: 'min(92dvh, calc(var(--vvh, 100dvh) - max(12px, var(--safe-top))))',
                overscrollBehavior: 'contain',
                willChange: 'transform',
              }}
              className={`sheet-surface w-full ${maxHeightClass} rounded-t-[32px] flex flex-col overflow-hidden`}
            >
              {children(handleObject)}
            </motion.form>
          ) : (
            <motion.div
              style={{
                y: dragY,
                maxHeight: 'min(92dvh, calc(var(--vvh, 100dvh) - max(12px, var(--safe-top))))',
                overscrollBehavior: 'contain',
                willChange: 'transform',
              }}
              className={`sheet-surface w-full ${maxHeightClass} rounded-t-[32px] flex flex-col overflow-hidden`}
            >
              {children(handleObject)}
            </motion.div>
          )}
      </motion.div>
    </div>
  );
};
