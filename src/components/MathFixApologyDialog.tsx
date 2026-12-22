import React from 'react';
import { motion } from 'framer-motion';
import { Check, ShieldCheck } from 'lucide-react';
import { SCRIM_TRANSITION, SPRING_EXPRESSIVE, SPRING_SNAPPY } from '../design/motion';
import { triggerHaptic } from '../design/haptics';

export const APOLOGY_STORAGE_KEY = 'expend_apology_seen_v1_1_9';

export function hasSeenMathApology(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(APOLOGY_STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

export function markMathApologySeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(APOLOGY_STORAGE_KEY, '1');
  } catch {
    // Ignore storage denial gracefully
  }
}

/**
 * Version-scoped gate: show once in v1.1.9 strictly for users who already have
 * saved expenses or settlements from earlier versions.
 */
export function shouldShowMathApology(hasExistingEntries: boolean): boolean {
  return hasExistingEntries && !hasSeenMathApology();
}

interface MathFixApologyDialogProps {
  onDismiss: () => void;
}

const FIXED_ITEMS = [
  'Relations now count strictly entries after your latest settlement.',
  'Exact paise math across splits, group offsets, and category percentages.',
  'Safe settle actions with matching Drawer, WhatsApp, and Receipt totals.',
] as const;

export const MathFixApologyDialog: React.FC<MathFixApologyDialogProps> = ({ onDismiss }) => {
  const handleDismiss = () => {
    triggerHaptic('tick');
    markMathApologySeen();
    onDismiss();
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={SCRIM_TRANSITION}
      className="fixed inset-0 z-[80] flex items-center justify-center px-5"
      style={{
        backgroundColor: 'rgba(0, 0, 0, 0.62)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)',
      }}
      onClick={handleDismiss}
    >
      <motion.div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="apology-dialog-title"
        aria-describedby="apology-dialog-body"
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 8 }}
        transition={SPRING_EXPRESSIVE}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[360px] rounded-[28px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.45)]"
        style={{
          backgroundColor: 'var(--md-surface-container)',
          color: 'var(--md-on-surface)',
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <div
            className="w-11 h-11 rounded-[16px] flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--md-primary-container)',
              color: 'var(--md-on-primary-container)',
            }}
            aria-hidden="true"
          >
            <ShieldCheck className="w-5 h-5" strokeWidth={2.2} />
          </div>

          <span
            className="px-2.5 py-1 rounded-full text-[11px] font-bold tabular-nums"
            style={{
              backgroundColor: 'var(--md-surface-container-high)',
              color: 'var(--md-on-surface-variant)',
            }}
          >
            v1.1.9
          </span>
        </div>

        <div className="space-y-1.5">
          <h2
            id="apology-dialog-title"
            className="font-display font-bold text-[20px] tracking-[-0.025em] leading-snug m-0"
          >
            Sorry for the math bugs
          </h2>
          <p
            id="apology-dialog-body"
            className="text-[13.5px] leading-relaxed m-0 text-[var(--md-on-surface-variant)]"
          >
            Versions 1.1.7 and 1.1.8 had bugs affecting post-settlement balances, partial
            settlements, rounding, and rapid-tap settles. Your saved entries are untouched and
            all calculations are fixed in 1.1.9.
          </p>
        </div>

        <ul className="m-0 p-0 list-none space-y-2">
          {FIXED_ITEMS.map((line) => (
            <li
              key={line}
              className="rounded-[16px] px-3 py-2.5 flex items-start gap-2.5 text-[12.5px] leading-snug"
              style={{
                backgroundColor: 'var(--md-surface-container-high)',
                color: 'var(--md-on-surface)',
              }}
            >
              <Check
                className="w-4 h-4 shrink-0 mt-0.5"
                strokeWidth={2.6}
                style={{ color: 'var(--md-collect-fg)' }}
              />
              <span>{line}</span>
            </li>
          ))}
        </ul>

        <motion.button
          type="button"
          whileTap={{ scale: 0.97, borderRadius: '18px' }}
          transition={SPRING_SNAPPY}
          onClick={handleDismiss}
          autoFocus
          className="primary-solid-btn w-full min-h-[48px] rounded-full font-display font-bold text-[14.5px] cursor-pointer"
        >
          Got it
        </motion.button>
      </motion.div>
    </motion.div>
  );
};
