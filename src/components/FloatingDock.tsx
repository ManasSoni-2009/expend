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
import {
  SPRING_LIQUID_LEAD,
  SPRING_LIQUID_TRAIL,
  SPRING_PRESS,
  SPRING_SNAPPY,
} from '../design/motion';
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
 * Translucent Floating Dock with interruptible dual-spring liquid droplet highlight
 * physics (horizontal elongation + vertical pinch + corner radius morphing).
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

  const leadP = useMotionValue(activeIndex);
  const trailP = useMotionValue(activeIndex);
  const pressScale = useMotionValue(1);

  const pillX = useMotionValue(5);
  const pillWidth = useMotionValue(96);
  const pillScaleY = useMotionValue(1);
  const pillRadius = useMotionValue(26);

  const leadAnimRef = useRef<{ stop: () => void } | null>(null);
  const trailAnimRef = useRef<{ stop: () => void } | null>(null);
  const pressAnimRef = useRef<{ stop: () => void } | null>(null);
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

  const syncLiquidPill = useCallback(() => {
    const slots = slotsRef.current;
    if (slots.length === 0) return;

    const lead = leadP.get();
    const trail = trailP.get();
    const leadRect = interpolateSlotRect(lead, slots);
    const trailRect = interpolateSlotRect(trail, slots);

    const maxStretch = leadRect.width * 0.48;
    const rawLag = Math.abs(leadRect.x - trailRect.x) * 0.64;
    const lag = Math.min(maxStretch, rawLag);

    const press = pressScale.get();
    const pressExtraW = Math.max(0, press - 1) * leadRect.width * 0.45;
    const totalW = leadRect.width + lag + pressExtraW * 2;
    const x =
      (leadRect.x >= trailRect.x ? leadRect.x - lag : leadRect.x) - pressExtraW;

    const elongRatio = lag / Math.max(1, leadRect.width);
    const pinchY = (1 - Math.min(0.11, elongRatio * 0.22)) * (1 + (press - 1) * 0.35);
    const cornerR = 26 - Math.min(7.5, elongRatio * 15.5);

    pillX.set(x);
    pillWidth.set(totalW);
    pillScaleY.set(pinchY);
    pillRadius.set(cornerR);
  }, [leadP, pillRadius, pillScaleY, pillWidth, pillX, pressScale, trailP]);

  useEffect(() => {
    const u1 = leadP.on('change', syncLiquidPill);
    const u2 = trailP.on('change', syncLiquidPill);
    const u3 = pressScale.on('change', syncLiquidPill);
    return () => {
      u1();
      u2();
      u3();
    };
  }, [leadP, pressScale, syncLiquidPill, trailP]);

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
    syncLiquidPill();
    setReady(true);
  }, [syncLiquidPill]);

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

  const animatePillToIndex = useCallback(
    (targetIdx: number, flickVelocity?: number) => {
      const vLead = flickVelocity !== undefined ? flickVelocity : leadP.getVelocity();
      const vTrail = flickVelocity !== undefined ? flickVelocity * 0.65 : trailP.getVelocity();
      leadAnimRef.current?.stop();
      trailAnimRef.current?.stop();
      leadAnimRef.current = animate(leadP, targetIdx, {
        ...SPRING_LIQUID_LEAD,
        velocity: Math.max(-10, Math.min(10, vLead)),
      });
      trailAnimRef.current = animate(trailP, targetIdx, {
        ...SPRING_LIQUID_TRAIL,
        velocity: Math.max(-8, Math.min(8, vTrail)),
      });
    },
    [leadP, trailP],
  );

  useEffect(() => {
    if (dragStateRef.current.didDrag || slotsRef.current.length === 0) return;
    if (!hasInitRef.current) {
      leadP.set(activeIndex);
      trailP.set(activeIndex);
      syncLiquidPill();
      hasInitRef.current = true;
      return;
    }
    if (lastCommittedFromDragRef.current === activeTab) {
      lastCommittedFromDragRef.current = null;
      return;
    }
    animatePillToIndex(activeIndex);
  }, [activeIndex, activeTab, animatePillToIndex, leadP, syncLiquidPill, trailP]);

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const slots = slotsRef.current;
    if (slots.length === 0) return;

    const navRect = e.currentTarget.getBoundingClientRect();
    const localX = e.clientX - navRect.left;
    const curRect = interpolateSlotRect(leadP.get(), slots);
    const curCenter = curRect.x + curRect.width / 2;
    const grabbedInside = localX >= curRect.x - 6 && localX <= curRect.x + curRect.width + 6;

    // Interrupt running liquid transitions cleanly on touch without waiting
    if (grabbedInside) {
      leadAnimRef.current?.stop();
      trailAnimRef.current?.stop();
    }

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
      pressAnimRef.current?.stop();
      pressAnimRef.current = animate(pressScale, 1.04, SPRING_PRESS);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const st = dragStateRef.current;
    const slots = slotsRef.current;
    if (!st.active || st.pointerId !== e.pointerId || slots.length === 0) return;

    const totalDx = e.clientX - st.startClientX;
    if (!st.didDrag) {
      if (Math.abs(totalDx) < 5) return;
      st.didDrag = true;
      leadAnimRef.current?.stop();
      trailAnimRef.current?.stop();
      pressAnimRef.current?.stop();
      pressAnimRef.current = animate(pressScale, 1.04, SPRING_PRESS);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }
    }

    const navRect = e.currentTarget.getBoundingClientRect();
    const localX = e.clientX - navRect.left;
    const curRect = interpolateSlotRect(leadP.get(), slots);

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
      const stepSlotsPerSec = (rawP - leadP.get()) / clampedDtSec;
      st.velocityP = st.velocityP * 0.7 + stepSlotsPerSec * 0.3;
      st.lastClientX = e.clientX;
      st.lastTime = now;
    }

    leadP.set(rawP);
    trailP.set(trailP.get() + (rawP - trailP.get()) * 0.36);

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
    pressAnimRef.current?.stop();
    pressAnimRef.current = animate(pressScale, 1, SPRING_PRESS);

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
      if (st.grabbedInside) {
        animatePillToIndex(activeIndex);
      }
      setDragHoverIndex(null);
      return;
    }

    st.didDrag = false;
    suppressClickUntilRef.current = performance.now() + 150;

    const curP = leadP.get();
    const flickBias = Math.max(-0.38, Math.min(0.38, st.velocityP * 0.085));
    const targetIdx = Math.max(0, Math.min(TABS.length - 1, Math.round(curP + flickBias)));
    const targetTab = TABS[targetIdx].id;

    animatePillToIndex(targetIdx, st.velocityP);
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

  // Smooth convex bevel displacement map (neutral #808080 center, R/G optical edge refraction rim)
  const lensMapDataUri =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 280 62' preserveAspectRatio='none'%3E%3Cdefs%3E%3ClinearGradient id='gx' x1='0' x2='1' y1='0' y2='0'%3E%3Cstop offset='0%25' stop-color='%23ff8080'/%3E%3Cstop offset='14%25' stop-color='%23808080'/%3E%3Cstop offset='86%25' stop-color='%23808080'/%3E%3Cstop offset='100%25' stop-color='%23008080'/%3E%3C/linearGradient%3E%3ClinearGradient id='gy' x1='0' x2='0' y1='0' y2='1'%3E%3Cstop offset='0%25' stop-color='%2380ff80'/%3E%3Cstop offset='26%25' stop-color='%23808080'/%3E%3Cstop offset='74%25' stop-color='%23808080'/%3E%3Cstop offset='100%25' stop-color='%23800080'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='280' height='62' rx='31' fill='%23808080'/%3E%3Crect width='280' height='62' rx='31' fill='url(%23gx)' style='mix-blend-mode:hard-light' opacity='0.9'/%3E%3Crect width='280' height='62' rx='31' fill='url(%23gy)' style='mix-blend-mode:hard-light' opacity='0.9'/%3E%3C/svg%3E";

  return (
    <>
      {/* Hidden Optical Liquid Glass Refraction Filter (Chromium / Android WebView) */}
      <svg
        width="0"
        height="0"
        aria-hidden="true"
        className="pointer-events-none fixed opacity-0"
        style={{ position: 'fixed', width: 0, height: 0, overflow: 'hidden' }}
      >
        <defs>
          <filter
            id="ios-liquid-refract"
            x="-8%"
            y="-18%"
            width="116%"
            height="136%"
            colorInterpolationFilters="sRGB"
          >
            <feImage
              href={lensMapDataUri}
              result="lensMap"
              preserveAspectRatio="none"
            />
            <feGaussianBlur in="lensMap" stdDeviation="1.6" result="softLens" />
            <feDisplacementMap
              in="SourceGraphic"
              in2="softLens"
              scale="22"
              xChannelSelector="R"
              yChannelSelector="G"
              result="bent"
            />
            <feGaussianBlur in="bent" stdDeviation="0.4" result="smoothBent" />
            <feMerge>
              <feMergeNode in="smoothBent" />
            </feMerge>
          </filter>
        </defs>
      </svg>

      {/* Bottom Solid-to-Transparent Fade Scrim (hidden under ios-liquid for true translucency) */}
      <div
        aria-hidden="true"
        className="dock-bottom-scrim fixed inset-x-0 bottom-0 z-[25] h-[128px] pointer-events-none transition-opacity duration-200"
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
            className="glass-navbar pointer-events-auto relative flex-1 min-w-0 h-[62px] rounded-full p-[4px] flex items-center overflow-hidden touch-none select-none"
            style={{
              border: '1px solid color-mix(in srgb, var(--md-on-surface) 10%, transparent)',
              boxShadow: '0 10px 28px -6px rgba(0, 0, 0, 0.24)',
            }}
          >
            {/* Isolated Blur Backdrop (theme-controlled via .glass-navbar-tint) */}
            <span
              aria-hidden="true"
              className="glass-navbar-tint pointer-events-none absolute inset-0 rounded-full"
            />

            {/* Liquid Droplet Highlight Pill (Dual-Spring Stretch + Soft Corner Morphing) */}
            <motion.div
              aria-hidden="true"
              className={`dock-active-pill pointer-events-none absolute top-[4px] bottom-[4px] left-0 will-change-transform transition-opacity duration-150 ${
                ready ? 'opacity-100' : 'opacity-0'
              }`}
              style={{
                x: pillX,
                width: pillWidth,
                scaleY: pillScaleY,
                borderRadius: pillRadius,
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
                  className="dock-tab-btn relative z-10 flex-1 basis-0 h-[52px] rounded-full flex flex-col items-center justify-center cursor-pointer select-none"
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
                    animate={{ scale: isHighlighted ? 1.06 : 1 }}
                    transition={SPRING_LIQUID_LEAD}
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
            whileTap={{ scale: 0.92 }}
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
