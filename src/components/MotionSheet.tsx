import React, { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { animate, motion, useMotionValue } from 'framer-motion';
import { SCRIM_TRANSITION, SPRING_SHEET } from '../design/motion';
import { triggerHaptic } from '../design/haptics';
import { useSheetStackRegistration } from './SheetStackProvider';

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
 * 120fps bottom sheet with dynamic LIFO stacking (`SheetStackProvider`),
 * depth-aware parent scale-back/dimming, and isolated GPU MotionValue drag physics.
 */
export const MotionSheet: React.FC<MotionSheetProps> = ({
  onClose,
  ariaLabelledBy,
  maxHeightClass = 'max-h-[92dvh]',
  asForm = false,
  onSubmit,
  children,
}) => {
  const { zIndex, depthFromTop, isTop } = useSheetStackRegistration(onClose);
  const dragY = useMotionValue(0);
  const dragAnimRef = useRef<{ stop: () => void } | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    dragY.set(0);
    return () => {
      dragAnimRef.current?.stop();
      cleanupRef.current?.();
    };
  }, [dragY]);

  const startHeaderDrag = useCallback(
    (e: React.PointerEvent) => {
      if (!isTop) return;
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
        if (offset > 96 || velocityY > 360) {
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
    [dragY, onClose, isTop],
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
      const prev = prevFocusRef.current;
      if (prev && prev.isConnected) {
        prev.focus({ preventScroll: true });
      }
    };
  }, []);

  const handleObject: SheetDragHandle = { start: startHeaderDrag };
  const clampedDepth = Math.min(depthFromTop, 2);
  const stackedScale = 1 - clampedDepth * 0.032;
  const stackedOffsetY = -clampedDepth * 12;

  const activeTheme =
    typeof document !== 'undefined' ? document.documentElement.dataset.theme : undefined;
  const allowScrimBlur = depthFromTop === 0 && activeTheme !== 'nothing-lucent';

  const sheetNode = (
    <div
      ref={dialogRef}
      tabIndex={-1}
      data-sheet-depth={depthFromTop}
      style={{ zIndex, pointerEvents: isTop ? 'auto' : 'none' }}
      className="fixed inset-0 flex items-end justify-center outline-none"
      role="dialog"
      aria-modal="true"
      aria-hidden={!isTop}
      aria-labelledby={ariaLabelledBy}
    >
      {/* Dimmed Scrim (only topmost sheet scrim intercepts clicks; zero blur under Lucent) */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={SCRIM_TRANSITION}
        onClick={isTop ? onClose : undefined}
        className="fixed inset-0"
        style={{
          pointerEvents: isTop ? 'auto' : 'none',
          backgroundColor:
            depthFromTop === 0
              ? activeTheme === 'nothing-lucent'
                ? 'rgba(0, 0, 0, 0.62)'
                : 'rgba(0, 0, 0, 0.38)'
              : 'rgba(0, 0, 0, 0.22)',
          WebkitBackdropFilter: allowScrimBlur ? 'blur(3px)' : 'none',
          backdropFilter: allowScrimBlur ? 'blur(3px)' : 'none',
        }}
      />

      {/* Slide-in Transition Wrapper with depth-aware scale-back */}
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: stackedOffsetY, scale: stackedScale, opacity: clampedDepth >= 2 ? 0.88 : 1 }}
        exit={{ y: '100%' }}
        transition={SPRING_SHEET}
        className="relative z-10 w-full max-w-[430px] flex justify-center"
        style={{ transformOrigin: 'center bottom', willChange: 'transform, opacity' }}
      >
        {asForm ? (
          <motion.form
            onSubmit={onSubmit}
            style={{
              y: dragY,
              maxHeight: 'min(92dvh, calc(var(--vvh, 100dvh) - max(12px, var(--safe-top))))',
              overscrollBehavior: 'contain',
              willChange: 'transform',
              pointerEvents: isTop ? 'auto' : 'none',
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
              pointerEvents: isTop ? 'auto' : 'none',
            }}
            className={`sheet-surface w-full ${maxHeightClass} rounded-t-[32px] flex flex-col overflow-hidden`}
          >
            {children(handleObject)}
          </motion.div>
        )}
      </motion.div>
    </div>
  );

  // Portal to document.body so NO sheet (e.g. FilterSheet inside InsightsView) can
  // ever be trapped inside a transformed container or underneath FloatingDock.
  if (typeof document !== 'undefined' && document.body) {
    return createPortal(sheetNode, document.body);
  }
  return sheetNode;
};
