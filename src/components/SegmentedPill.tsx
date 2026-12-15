import React from 'react';
import { motion } from 'framer-motion';
import { SPRING_SNAPPY } from '../design/motion';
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
  layoutId: string;
  size?: 'md' | 'compact';
  fullWidth?: boolean;
  className?: string;
}

/**
 * Unified flagship segmented control used consistently across Pulse,
 * Quick Log, Spending Rhythm, and Appearance.
 */
export function SegmentedPill<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  size = 'md',
  fullWidth = true,
  className = '',
}: SegmentedPillProps<T>) {
  const trackMetrics = size === 'compact' ? 'h-[36px] p-[3px]' : 'h-[44px] p-[4px]';
  const textMetrics = size === 'compact' ? 'text-[12px] px-2.5' : 'text-[13px] px-2';

  return (
    <div
      role="tablist"
      className={`segmented-track rounded-full ${trackMetrics} ${
        fullWidth ? 'w-full grid' : 'inline-grid'
      } items-stretch ${className}`}
      style={{
        gridTemplateColumns: `repeat(${Math.max(1, options.length)}, minmax(0, 1fr))`,
      }}
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <motion.button
            key={opt.id}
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
            className={`relative h-full rounded-full flex items-center justify-center gap-1.5 font-semibold tracking-[-0.01em] whitespace-nowrap cursor-pointer transition-colors duration-150 ${textMetrics}`}
            style={{
              color: active ? 'var(--md-on-surface)' : 'var(--md-on-surface-variant)',
            }}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={SPRING_SNAPPY}
                className="segmented-indicator absolute inset-0 rounded-full pointer-events-none"
              />
            )}
            <span className="relative z-10 inline-flex items-center justify-center gap-1.5 min-w-0">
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
