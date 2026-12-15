import React, {
  memo,
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { animate, motion, useMotionValue } from 'framer-motion';
import { BarChart3, Home, Plus, Users } from 'lucide-react';
import { SPRING_SNAPPY } from '../design/motion';
import { triggerHaptic } from '../design/haptics';

export type ActiveTab = 'home' | 'people' | 'insights';

interface FloatingDockProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenQuickAdd: () => void;
  pendingCount: number;
}

interface SlotRect {
  left: number;
  width: number;
  center: number;
}

const TABS: Array<{
  id: ActiveTab;
  label: string;
  Icon: React.ComponentType<{
    className?: string;
    strokeWidth?: number;
    fill?: string;
    fillOpacity?: number;
  }>;
}> = [
  { id: 'home', label: 'Pulse', Icon: Home },
  { id: 'people', label: 'People', Icon: Users },
  { id: 'insights', label: 'Ledger', Icon: BarChart3 },
];

const LIQUID_SPRING = SPRING_SNAPPY;

function interpolateSlotRect(
  p: number,
  slots: SlotRect[],
): { x: number; width: number } {
  const count = slots.length;
  if (count === 0) return { x: 5, width: 96 };
  if (count === 1) return { x: slots[0].left, width: slots[0].width };

  if (p <= 0) {
    const first = slots[0];
    return {
      x: first.left + p * first.width * 0.14,
      width: first.width,
    };
  }
  const lastIdx = count - 1;
  if (p >= lastIdx) {
    const last = slots[lastIdx];
    return {
      x: last.left + (p - lastIdx) * last.width * 0.14,
      width: last.width,
    };
  }

  const idx = Math.floor(p);
  const frac = p - idx;
  const a = slots[idx];
  const b = slots[idx + 1];
  return {
    x: a.left + (b.left - a.left) * frac,
    width: a.width + (b.width - a.width) * frac,
  };
}

function centerXToProgress(centerX: number, slots: SlotRect[]): number {
  if (slots.length <= 1) return 0;
  const lastIdx = slots.length - 1;
  if (centerX <= slots[0].center) {
    const span = Math.max(40, slots[1].center - slots[0].center);
    return Math.max(-0.4, (centerX - slots[0].center) / span);
  }
  if (centerX >= slots[lastIdx].center) {
    const span = Math.max(40, slots[lastIdx].center - slots[lastIdx - 1].center);
    return Math.min(lastIdx + 0.4, lastIdx + (centerX - slots[lastIdx].center) / span);
  }
  for (let i = 0; i < lastIdx; i += 1) {
    const a = slots[i].center;
    const b = slots[i + 1].center;
    if (centerX >= a && centerX <= b) {
      return i + (centerX - a) / Math.max(1, b - a);
    }
  }
  return 0;
}

/**
 * Precision Translucent Floating Dock (blur reserved strictly here & undo toasts)
 * with 100% flat matte active indicator pill, clean offset notification dot,
 * and detached 62x62 flat solid primary FAB.
 */
export const FloatingDock: React.FC<FloatingDockProps> = memo(({
  activeTab,
  onSelectTab,
  onOpenQuickAdd,
  pendingCount,
}) => {
  const activeIndex = Math.max(
    0,
    TABS.findIndex((tab) => tab.id === activeTab),
  );

  const navRef = useRef<HTMLElement | null>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([null, null, null]);
  const slotsRef = useRef<SlotRect[]>([]);
  const [ready, setReady] = useState(false);
  const [dragHoverIndex, setDragHoverIndex] = useState<number | null>(null);

  const progress = useMotionValue(activeIndex);
  const pillX = useMotionValue(5);
  const pillWidth = useMotionValue(96);
  const pillScale = useMotionValue(1);

  const progressAnimRef = useRef<{ stop: () => void } | null>(null);
  const hasInitRef = useRef(false);
  const suppressClickUntilRef = useRef(0);
  const lastCommittedFromDragRef = useRef<ActiveTab | null>(null);

  const dragStateRef = useRef({
    pointerId: -1,
    active: false,
    didDrag: false,
    startClientX: 0,
    lastClientX: 0,
    lastTime: 0,
    velocityP: 0,
    grabOffsetX: 0,
    grabbedInside: true,
    lastHoverIndex: 0,
  });

  const syncPillGeometryFromProgress = useCallback((p: number) => {
    const slots = slotsRef.current;
    if (slots.length === 0) return;
    const { x, width } = interpolateSlotRect(p, slots);
    pillX.set(x);
    pillWidth.set(width);
  }, [pillWidth, pillX]);

  useEffect(() => {
    const unsub = progress.on('change', syncPillGeometryFromProgress);
    return () => unsub();
  }, [progress, syncPillGeometryFromProgress]);

  const measureSlots = useCallback(() => {
    const nextSlots: SlotRect[] = [];
    for (let i = 0; i < TABS.length; i += 1) {
      const btn = btnRefs.current[i];
      if (!btn || btn.offsetWidth <= 0) return;
      nextSlots.push({
        left: btn.offsetLeft,
        width: btn.offsetWidth,
        center: btn.offsetLeft + btn.offsetWidth / 2,
      });
    }
    const prevSlots = slotsRef.current;
    const changed =
      prevSlots.length !== nextSlots.length ||
      nextSlots.some(
        (slot, idx) =>
          Math.abs(slot.left - prevSlots[idx].left) >= 0.5 ||
          Math.abs(slot.width - prevSlots[idx].width) >= 0.5,
      );
    if (!changed) return;

    slotsRef.current = nextSlots;
    syncPillGeometryFromProgress(progress.get());
    setReady(true);
  }, [progress, syncPillGeometryFromProgress]);

  useLayoutEffect(() => {
    measureSlots();
  }, [measureSlots, pendingCount]);

  useEffect(() => {
    const navEl = navRef.current;
    if (!navEl || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measureSlots);
    observer.observe(navEl);
    btnRefs.current.forEach((btn) => {
      if (btn) observer.observe(btn);
    });
    return () => observer.disconnect();
  }, [measureSlots]);

  useEffect(() => {
    if (dragStateRef.current.didDrag || slotsRef.current.length === 0) return;
    if (!hasInitRef.current) {
      progress.set(activeIndex);
      syncPillGeometryFromProgress(activeIndex);
      hasInitRef.current = true;
      return;
    }
    if (lastCommittedFromDragRef.current === activeTab) {
      lastCommittedFromDragRef.current = null;
      return;
    }
    progressAnimRef.current?.stop();
    progressAnimRef.current = animate(progress, activeIndex, LIQUID_SPRING);
  }, [activeIndex, activeTab, progress, syncPillGeometryFromProgress]);

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const slots = slotsRef.current;
    if (slots.length === 0) return;

    const navRect = e.currentTarget.getBoundingClientRect();
    const localX = e.clientX - navRect.left;
    const curRect = interpolateSlotRect(progress.get(), slots);
    const curCenter = curRect.x + curRect.width / 2;
    const grabbedInside = localX >= curRect.x - 4 && localX <= curRect.x + curRect.width + 4;

    dragStateRef.current = {
      pointerId: e.pointerId,
      active: true,
      didDrag: false,
      startClientX: e.clientX,
      lastClientX: e.clientX,
      lastTime: performance.now(),
      velocityP: 0,
      grabOffsetX: localX - curCenter,
      grabbedInside,
      lastHoverIndex: activeIndex,
    };

    if (grabbedInside) {
      animate(pillScale, 1.02, { duration: 0.1 });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const st = dragStateRef.current;
    const slots = slotsRef.current;
    if (!st.active || st.pointerId !== e.pointerId || slots.length === 0) return;

    const totalDx = e.clientX - st.startClientX;
    if (!st.didDrag) {
      if (Math.abs(totalDx) < 6) return;
      st.didDrag = true;
      progressAnimRef.current?.stop();
      animate(pillScale, 1.02, { duration: 0.1 });
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }
    }

    const navRect = e.currentTarget.getBoundingClientRect();
    const localX = e.clientX - navRect.left;
    const curRect = interpolateSlotRect(progress.get(), slots);

    if (!st.grabbedInside && Math.abs(st.grabOffsetX) > 1.5) {
      st.grabOffsetX *= 0.68;
      if (Math.abs(st.grabOffsetX) <= 1.5) st.grabOffsetX = 0;
    }

    const desiredCenter = localX - st.grabOffsetX;
    const rawP = centerXToProgress(desiredCenter, slots);

    const now = performance.now();
    const dtMs = now - st.lastTime;
    if (dtMs >= 5) {
      const clampedDtSec = Math.min(48, dtMs) / 1000;
      const stepSlotsPerSec = (rawP - progress.get()) / clampedDtSec;
      st.velocityP = st.velocityP * 0.7 + stepSlotsPerSec * 0.3;
      st.lastClientX = e.clientX;
      st.lastTime = now;
    }

    progress.set(rawP);

    const nearestIdx = Math.max(0, Math.min(TABS.length - 1, Math.round(rawP)));
    if (nearestIdx !== st.lastHoverIndex) {
      st.lastHoverIndex = nearestIdx;
      triggerHaptic('tick');
      setDragHoverIndex(nearestIdx);
    }

    if (rawP < 0 || rawP > TABS.length - 1) {
      st.grabOffsetX = Math.max(
        -curRect.width * 0.45,
        Math.min(curRect.width * 0.45, st.grabOffsetX),
      );
    }
  };

  const finishPointerDrag = (e: React.PointerEvent<HTMLElement>) => {
    animate(pillScale, 1, { duration: 0.14 });

    const st = dragStateRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    st.active = false;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore synthetic event cleanup mismatch.
    }

    if (!st.didDrag) {
      setDragHoverIndex(null);
      return;
    }

    st.didDrag = false;
    suppressClickUntilRef.current = performance.now() + 150;

    const curP = progress.get();
    const flickBias = Math.max(-0.38, Math.min(0.38, st.velocityP * 0.085));
    const targetIdx = Math.max(0, Math.min(TABS.length - 1, Math.round(curP + flickBias)));
    const targetTab = TABS[targetIdx].id;

    progressAnimRef.current?.stop();
    progressAnimRef.current = animate(progress, targetIdx, {
      ...LIQUID_SPRING,
      velocity: Math.max(-8, Math.min(8, st.velocityP)),
    });

    setDragHoverIndex(null);

    if (targetTab !== activeTab) {
      lastCommittedFromDragRef.current = targetTab;
      triggerHaptic('tick');
      startTransition(() => {
        onSelectTab(targetTab);
      });
    }
  };

  const displayActiveIndex = dragHoverIndex ?? activeIndex;

  return (
    <>
      {/* Bottom Solid-to-Transparent Fade Scrim */}
      <div
        aria-hidden="true"
        className="fixed inset-x-0 bottom-0 z-[25] h-[128px] pointer-events-none"
        style={{
          background:
            'linear-gradient(to top, var(--md-surface) 0%, var(--md-surface) 44%, transparent 100%)',
        }}
      />

      {/* Precision Floating Bottom Navigation + Detached Matte FAB */}
      <div
        className="fixed inset-x-0 bottom-0 z-40 flex justify-center pointer-events-none px-4"
        style={{ paddingBottom: 'max(1rem, var(--safe-bottom))' }}
      >
        <div className="w-full max-w-[404px] flex items-center justify-center gap-3">
          <nav
            ref={navRef}
            aria-label="Primary navigation"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishPointerDrag}
            onPointerCancel={finishPointerDrag}
            className="glass-navbar pointer-events-auto relative flex-1 min-w-0 h-[62px] rounded-full p-[5px] flex items-center overflow-hidden touch-none select-none"
            style={{
              border: '1px solid color-mix(in srgb, var(--md-on-surface) 10%, transparent)',
              boxShadow: '0 10px 28px -6px rgba(0, 0, 0, 0.24)',
            }}
          >
            {/* Isolated Blur Backdrop (strictly on floating nav capsule, Light & Dark aware) */}
            <span
              aria-hidden="true"
              className="glass-navbar-tint pointer-events-none absolute inset-0 rounded-full"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--md-surface-container) 88%, transparent)',
                backdropFilter: 'blur(24px) saturate(150%)',
                WebkitBackdropFilter: 'blur(24px) saturate(150%)',
              }}
            />

            {/* 100% Flat High-Contrast Matte Active Pill */}
            <motion.div
              aria-hidden="true"
              className={`dock-active-pill pointer-events-none absolute top-[5px] bottom-[5px] left-0 rounded-full will-change-transform transition-opacity duration-150 ${
                ready ? 'opacity-100' : 'opacity-0'
              }`}
              style={{
                x: pillX,
                width: pillWidth,
                scale: pillScale,
              }}
            />

            {TABS.map(({ id, label, Icon }, idx) => {
              const isSelected = activeTab === id;
              const isHighlighted = displayActiveIndex === idx;
              return (
                <button
                  key={id}
                  ref={(el) => {
                    btnRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={() => {
                    if (performance.now() < suppressClickUntilRef.current) return;
                    if (!isSelected) {
                      triggerHaptic('tick');
                      startTransition(() => {
                        onSelectTab(id);
                      });
                    }
                  }}
                  aria-current={isSelected ? 'page' : undefined}
                  aria-label={
                    id === 'people' && pendingCount > 0
                      ? `${label}, ${pendingCount} pending`
                      : label
                  }
                  className="relative z-10 flex-1 basis-0 h-[52px] rounded-full flex flex-col items-center justify-center cursor-pointer select-none"
                >
                  {/* Clean 6px Coral Dot Offset Clear of Icon Strokes */}
                  {id === 'people' && pendingCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute top-[7px] right-[22px] w-[6px] h-[6px] rounded-full pointer-events-none"
                      style={{ backgroundColor: 'var(--md-owe-fg)' }}
                    />
                  )}

                  <motion.span
                    animate={{ scale: isHighlighted ? [0.94, 1.04, 1] : 1 }}
                    transition={LIQUID_SPRING}
                    className="inline-flex items-center justify-center"
                    style={{
                      color: isHighlighted ? 'var(--md-primary)' : 'var(--md-on-surface)',
                      opacity: isHighlighted ? 1 : 0.48,
                    }}
                  >
                    <Icon
                      className="w-5 h-5"
                      strokeWidth={isHighlighted ? 2.2 : 1.7}
                      fill={isHighlighted ? 'currentColor' : 'none'}
                      fillOpacity={isHighlighted ? 0.14 : 0}
                    />
                  </motion.span>
                  <span
                    className="text-[10.5px] font-semibold tracking-[0.01em] leading-none mt-[3px] transition-opacity duration-150"
                    style={{
                      color: isHighlighted ? 'var(--md-primary)' : 'var(--md-on-surface)',
                      opacity: isHighlighted ? 1 : 0.48,
                    }}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Detached 62x62 Flat Solid Matte Expressive '+' FAB */}
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.92, borderRadius: '14px' }}
            transition={SPRING_SNAPPY}
            onClick={() => {
              triggerHaptic('click');
              onOpenQuickAdd();
            }}
            aria-label="Log expense"
            className="primary-solid-btn fab-shadow pointer-events-auto w-[62px] h-[62px] rounded-[22px] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Plus className="w-6 h-6" strokeWidth={2.4} />
          </motion.button>
        </div>
      </div>
    </>
  );
});

FloatingDock.displayName = 'FloatingDock';
