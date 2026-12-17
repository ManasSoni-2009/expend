import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { SPRING_LIQUID_LEAD, SPRING_SNAPPY } from '../design/motion';
import { triggerHaptic } from '../design/haptics';

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}

interface SegmentedPillProps<T extends string> {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  layoutId?: string;
  size?: 'md' | 'compact';
  fullWidth?: boolean;
  className?: string;
}

/**
 * Flagship segmented control whose highlight pill shifts strictly along the horizontal
 * track axis (immune to parent bottom-sheet height animations and vertical scroll shifts).
 */
export function SegmentedPill<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  fullWidth = true,
  className = '',
}: SegmentedPillProps<T>) {
  const trackMetrics = size === 'compact' ? 'h-[36px] p-[3px]' : 'h-[44px] p-[4px]';
  const padPx = size === 'compact' ? 3 : 4;
  const textMetrics = size === 'compact' ? 'text-[12px] px-2.5' : 'text-[13px] px-2';

  const trackRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.id === value),
  );

  // Local relative geometry for auto-width (non-uniform) pills
  const [compactGeom, setCompactGeom] = useState<{ left: number; width: number }>({
    left: padPx,
    width: 0,
  });

  const measureCompact = useCallback(() => {
    if (fullWidth) return;
    const btn = buttonRefs.current[activeIndex];
    if (!btn) return;
    const nextLeft = btn.offsetLeft;
    const nextWidth = btn.offsetWidth;
    setCompactGeom((prev) =>
      prev.left === nextLeft && prev.width === nextWidth
        ? prev
        : { left: nextLeft, width: nextWidth },
    );
  }, [activeIndex, fullWidth]);

  useLayoutEffect(() => {
    measureCompact();
  }, [measureCompact, options]);

  useLayoutEffect(() => {
    if (fullWidth || !trackRef.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      measureCompact();
    });
    observer.observe(trackRef.current);
    return () => observer.disconnect();
  }, [fullWidth, measureCompact]);

  return (
    <div
      ref={trackRef}
      role="tablist"
      className={`relative segmented-track rounded-full ${trackMetrics} ${
        fullWidth ? 'w-full grid' : 'inline-grid'
      } items-stretch ${className}`}
      style={{
        gridTemplateColumns: fullWidth
          ? `repeat(${Math.max(1, options.length)}, minmax(0, 1fr))`
          : `repeat(${Math.max(1, options.length)}, auto)`,
      }}
    >
      {/* Pure horizontal track-local indicator (never flies vertically on sheet resize) */}
      {fullWidth ? (
        <motion.span
          aria-hidden="true"
          initial={false}
          animate={{ x: `${activeIndex * 100}%` }}
          transition={SPRING_LIQUID_LEAD}
          style={{
            top: padPx,
            bottom: padPx,
            left: padPx,
            width: `calc((100% - ${padPx * 2}px) / ${Math.max(1, options.length)})`,
            willChange: 'transform',
          }}
          className="segmented-indicator absolute rounded-full pointer-events-none"
        />
      ) : (
        compactGeom.width > 0 && (
          <motion.span
            aria-hidden="true"
            initial={false}
            animate={{
              x: compactGeom.left,
              width: compactGeom.width,
            }}
            transition={SPRING_LIQUID_LEAD}
            style={{
              top: padPx,
              bottom: padPx,
              left: 0,
              willChange: 'transform, width',
            }}
            className="segmented-indicator absolute rounded-full pointer-events-none"
          />
        )
      )}

      {options.map((opt, idx) => {
        const active = value === opt.id;
        return (
          <motion.button
            key={opt.id}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            whileTap={{ scale: 0.97 }}
            transition={SPRING_SNAPPY}
            onClick={() => {
              if (!active) {
                triggerHaptic('tick');
                onChange(opt.id);
              }
            }}
            className={`relative z-10 h-full rounded-full flex items-center justify-center gap-1.5 font-semibold tracking-[-0.01em] whitespace-nowrap cursor-pointer transition-colors duration-150 ${textMetrics}`}
            style={{
              color: active ? 'var(--md-on-surface)' : 'var(--md-on-surface-variant)',
            }}
          >
            <span className="inline-flex items-center justify-center gap-1.5 min-w-0">
              {opt.icon && (
                <span
                  className="shrink-0 transition-colors"
                  style={{ color: active ? 'var(--md-primary)' : 'currentColor' }}
                >
                  {opt.icon}
                </span>
              )}
              <span className="truncate">{opt.label}</span>
              {typeof opt.count === 'number' && (
                <span className="tabular-nums opacity-55 font-medium">{opt.count}</span>
              )}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}
