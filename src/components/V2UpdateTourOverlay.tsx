import React, { memo, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Cloud,
  Globe,
  MessageSquare,
  Monitor,
  QrCode,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { SCRIM_TRANSITION, SPRING_EXPRESSIVE, SPRING_SNAPPY } from '../design/motion';
import { triggerHaptic } from '../design/haptics';
import { formatCurrency } from '../engine/currency';
import type { CurrencySymbol } from '../types/ledger';

export const V2_TOUR_STORAGE_KEY = 'expend_v2_tour_seen_v2_0';

export function hasSeenV2Tour(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(V2_TOUR_STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

export function markV2TourSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(V2_TOUR_STORAGE_KEY, '1');
  } catch {
    // Ignore storage denial
  }
}

export function shouldShowV2Tour(hasExistingEntries: boolean): boolean {
  return hasExistingEntries && !hasSeenV2Tour();
}

interface V2UpdateTourOverlayProps {
  open: boolean;
  currency: CurrencySymbol;
  onComplete: () => void;
}

const CARD_SLIDE = {
  enter: (dir: number) => ({ x: dir >= 0 ? 28 : -28, opacity: 0, scale: 0.98 }),
  center: { x: 0, opacity: 1, scale: 1 },
  exit: (dir: number) => ({ x: dir >= 0 ? -20 : 20, opacity: 0, scale: 0.98 }),
};

const SPLIT_MODES = ['Equal', 'Exact', '%', 'Shares', '+/-'] as const;

export const V2UpdateTourOverlay: React.FC<V2UpdateTourOverlayProps> = memo(({
  open,
  currency,
  onComplete,
}) => {
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [livePreview, setLivePreview] = useState(true);
  const [demoSplitMode, setDemoSplitMode] = useState<(typeof SPLIT_MODES)[number]>('%');

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setDir(1);
    setLivePreview(true);
    setDemoSplitMode('%');
  }, [open]);

  if (!open) return null;

  const finish = () => {
    triggerHaptic('confirm');
    markV2TourSeen();
    onComplete();
  };

  const go = (next: number) => {
    if (next < 0 || next > 3) return;
    triggerHaptic('tick');
    setDir(next >= step ? 1 : -1);
    setStep(next);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={SCRIM_TRANSITION}
      role="dialog"
      aria-modal="true"
      aria-label="What is new in Expend v2"
      className="fixed inset-0 z-[200] flex items-center justify-center p-4"
      style={{
        backgroundColor: 'rgba(0, 0, 0, 0.72)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 12 }}
        transition={SPRING_EXPRESSIVE}
        className="w-full max-w-[400px] max-h-[88dvh] rounded-[32px] p-5 flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--md-surface-container)',
          color: 'var(--md-on-surface)',
          border: '1px solid color-mix(in srgb, var(--md-on-surface) 9%, transparent)',
        }}
      >
        {/* Top segmented story bars */}
        <div className="flex items-center justify-between gap-3 pb-4 shrink-0">
          <div className="flex items-center gap-1.5 flex-1">
            {[0, 1, 2, 3].map((i) => (
              <button
                key={i}
                type="button"
                onClick={() => go(i)}
                aria-label={`Slide ${i + 1}`}
                className="h-1.5 rounded-full transition-all duration-300 cursor-pointer"
                style={{
                  flex: i === step ? 2.2 : 1,
                  backgroundColor:
                    i <= step ? 'var(--md-primary)' : 'var(--md-surface-container-highest)',
                  opacity: i === step ? 1 : i < step ? 0.55 : 0.7,
                }}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={finish}
            aria-label="Skip update tour"
            className="w-8 h-8 rounded-full matte-pill flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Animated Stage */}
        <div className="flex-1 min-h-[300px] overflow-y-auto no-scrollbar overflow-x-hidden py-1">
          <AnimatePresence mode="popLayout" custom={dir} initial={false}>
            {step === 0 && (
              <motion.div
                key="v2-0"
                custom={dir}
                variants={CARD_SLIDE}
                initial="enter"
                animate="center"
                exit="exit"
                transition={SPRING_SNAPPY}
                className="space-y-4"
              >
                <div className="hero-matte-card rounded-[26px] p-5 text-center space-y-3">
                  <div className="flex items-center justify-center gap-2">
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-bold opacity-60 bg-[var(--md-surface-container)]">
                      v1.1.9
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 opacity-60" />
                    <motion.span
                      initial={{ scale: 0.7 }}
                      animate={{ scale: 1 }}
                      transition={SPRING_EXPRESSIVE}
                      className="px-3 py-1 rounded-full text-[12px] font-extrabold"
                      style={{
                        backgroundColor: 'var(--md-primary)',
                        color: 'var(--md-on-primary)',
                      }}
                    >
                      v2.0
                    </motion.span>
                  </div>
                  <div className="font-display font-extrabold text-[26px] tracking-[-0.03em] leading-tight">
                    Welcome to Expend v2
                  </div>
                  <p className="text-[12.5px] opacity-80 m-0 leading-relaxed">
                    Our biggest upgrade ever — faster local tracking plus optional free live multiplayer.
                  </p>
                </div>

                <div className="matte-well rounded-[20px] p-3.5 flex items-start gap-3">
                  <div
                    className="w-9 h-9 rounded-[12px] flex items-center justify-center shrink-0"
                    style={{ background: 'var(--md-collect-bg)', color: 'var(--md-collect-fg)' }}
                  >
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="text-[12.5px] leading-snug">
                    <div className="font-semibold text-[var(--md-on-surface)]">
                      Your v1 data migrated safely
                    </div>
                    <div className="text-[var(--md-on-surface-variant)] mt-0.5">
                      Every entry is intact with a rollback backup kept on device and 17 locked math invariants verified across 1,500 fuzz steps.
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {step === 1 && (
              <motion.div
                key="v2-1"
                custom={dir}
                variants={CARD_SLIDE}
                initial="enter"
                animate="center"
                exit="exit"
                transition={SPRING_SNAPPY}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--md-primary)]">
                    Multiplayer · Free Spark Sync
                  </div>
                  <h2 className="font-display font-extrabold text-[22px] tracking-[-0.025em] leading-tight m-0">
                    Turn any group live in one tap
                  </h2>
                  <p className="text-[13px] text-[var(--md-on-surface-variant)] m-0 leading-relaxed">
                    Organize trips under <strong>People → Groups</strong>. Keep them private locally, or go live with revocable invite links and shared perspectives.
                  </p>
                </div>

                <div className="matte-well rounded-[24px] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center"
                        style={{ background: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
                      >
                        <Users className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="font-display font-bold text-[15px] flex items-center gap-1.5">
                          <span>Goa Trip</span>
                          {livePreview && (
                            <motion.span
                              initial={{ scale: 0 }}
                              animate={{ scale: 1 }}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold"
                              style={{ background: 'var(--md-collect-bg)', color: 'var(--md-collect-fg)' }}
                            >
                              <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--md-collect-fg)' }} />
                              Live
                            </motion.span>
                          )}
                        </div>
                        <div className="text-[11.5px] text-[var(--md-on-surface-variant)]">
                          {livePreview ? 'Synced · comments & edit history' : 'Local-only · zero sign-in'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('tick');
                        setLivePreview((v) => !v);
                      }}
                      className="px-3 py-1.5 rounded-full text-[11px] font-bold cursor-pointer"
                      style={{
                        backgroundColor: livePreview ? 'var(--md-primary)' : 'var(--md-surface-container)',
                        color: livePreview ? 'var(--md-on-primary)' : 'var(--md-on-surface)',
                      }}
                    >
                      {livePreview ? 'Live' : 'Go live'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11.5px]">
                    <div className="card-surface rounded-[14px] p-2.5 flex items-center gap-2">
                      <MessageSquare className="w-3.5 h-3.5 text-[var(--md-primary)] shrink-0" />
                      <span>Comments &amp; flags</span>
                    </div>
                    <div className="card-surface rounded-[14px] p-2.5 flex items-center gap-2">
                      <Cloud className="w-3.5 h-3.5 text-[var(--md-primary)] shrink-0" />
                      <span>Slot claim invites</span>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="v2-2"
                custom={dir}
                variants={CARD_SLIDE}
                initial="enter"
                animate="center"
                exit="exit"
                transition={SPRING_SNAPPY}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--md-primary)]">
                    Power Splits &amp; Travel FX
                  </div>
                  <h2 className="font-display font-extrabold text-[22px] tracking-[-0.025em] leading-tight m-0">
                    Multi-payer, 5 split modes &amp; 100+ currencies
                  </h2>
                  <p className="text-[13px] text-[var(--md-on-surface-variant)] m-0 leading-relaxed">
                    Quick-add stays calm by default. Tap the metadata rail whenever a bill needs multiple payers, custom ratios, or live FX locking.
                  </p>
                </div>

                <div className="matte-well rounded-[24px] p-4 space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {SPLIT_MODES.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          setDemoSplitMode(m);
                        }}
                        className="h-8 px-3 rounded-full text-[11.5px] font-semibold cursor-pointer"
                        style={{
                          backgroundColor:
                            demoSplitMode === m ? 'var(--md-primary)' : 'var(--md-surface-container)',
                          color:
                            demoSplitMode === m ? 'var(--md-on-primary)' : 'var(--md-on-surface-variant)',
                        }}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <div className="card-surface rounded-[16px] p-3 space-y-2">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-[var(--md-on-surface-variant)]">
                        {demoSplitMode === '%'
                          ? 'You 60% · Rahul 40%'
                          : demoSplitMode === 'Shares'
                            ? 'You 2 shares · Rahul 1'
                            : demoSplitMode === '+/-'
                              ? 'Equal + Rahul ₹100 dessert'
                              : demoSplitMode === 'Exact'
                                ? 'Exact integer paise'
                                : 'Split evenly to the paisa'}
                      </span>
                      <span className="font-display font-bold tabular-nums">
                        {formatCurrency(1000, currency)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full overflow-hidden bg-[var(--md-surface-container-high)]">
                      <motion.div
                        animate={{
                          scaleX:
                            demoSplitMode === '%'
                              ? 0.6
                              : demoSplitMode === 'Shares'
                                ? 0.66
                                : demoSplitMode === '+/-'
                                  ? 0.45
                                  : 0.5,
                        }}
                        transition={SPRING_SNAPPY}
                        style={{ transformOrigin: 'left center', backgroundColor: 'var(--md-primary)' }}
                        className="h-full w-full rounded-full"
                      />
                    </div>
                  </div>
                  <div className="card-surface rounded-[14px] px-3 py-2 flex items-center justify-between text-[12px]">
                    <span className="inline-flex items-center gap-1.5 text-[var(--md-on-surface-variant)]">
                      <Globe className="w-3.5 h-3.5 text-[var(--md-primary)]" />
                      <span>€60 Dinner · locked rate</span>
                    </span>
                    <span className="font-display font-bold tabular-nums">₹5,484</span>
                  </div>
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="v2-3"
                custom={dir}
                variants={CARD_SLIDE}
                initial="enter"
                animate="center"
                exit="exit"
                transition={SPRING_SNAPPY}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--md-primary)]">
                    Everyday Polish
                  </div>
                  <h2 className="font-display font-extrabold text-[22px] tracking-[-0.025em] leading-tight m-0">
                    UPI QR, Trash recovery &amp; Desktop Web
                  </h2>
                </div>

                <div className="flex flex-col gap-[3px]">
                  <div className="matte-well rounded-t-[20px] rounded-b-[6px] p-3.5 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-[12px] card-surface flex items-center justify-center text-[var(--md-primary)] shrink-0">
                      <QrCode className="w-4 h-4" />
                    </div>
                    <div className="text-[12.5px]">
                      <div className="font-semibold">1-tap UPI &amp; web receipt links</div>
                      <div className="text-[var(--md-on-surface-variant)] text-[11.5px]">
                        Embedded QR on PNGs + zero-server r.html viewer.
                      </div>
                    </div>
                  </div>
                  <div className="matte-well rounded-[6px] p-3.5 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-[12px] card-surface flex items-center justify-center text-[var(--md-primary)] shrink-0">
                      <Trash2 className="w-4 h-4" />
                    </div>
                    <div className="text-[12.5px]">
                      <div className="font-semibold">All-time search &amp; 30-day Trash</div>
                      <div className="text-[var(--md-on-surface-variant)] text-[11.5px]">
                        Filter across months and undo deletes anytime.
                      </div>
                    </div>
                  </div>
                  <div className="matte-well rounded-t-[6px] rounded-b-[20px] p-3.5 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-[12px] card-surface flex items-center justify-center text-[var(--md-primary)] shrink-0">
                      <Monitor className="w-4 h-4" />
                    </div>
                    <div className="text-[12.5px]">
                      <div className="font-semibold">Dark / Light / Auto &amp; Web PWA</div>
                      <div className="text-[var(--md-on-surface-variant)] text-[11.5px]">
                        Desktop rail &amp; shortcuts (N, /, [ ], 1–3).
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer controls */}
        <div className="pt-4 shrink-0 flex items-center gap-2">
          {step > 0 && (
            <button
              type="button"
              onClick={() => go(step - 1)}
              aria-label="Previous slide"
              className="w-12 h-12 rounded-full matte-pill flex items-center justify-center cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={SPRING_SNAPPY}
            onClick={() => (step < 3 ? go(step + 1) : finish())}
            className="primary-solid-btn flex-1 h-12 rounded-full font-display font-bold text-[14.5px] inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{step < 3 ? 'Next' : 'Explore Expend v2'}</span>
            {step < 3 ? <ArrowRight className="w-4 h-4" /> : <Check className="w-4 h-4" strokeWidth={2.6} />}
          </motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
});

V2UpdateTourOverlay.displayName = 'V2UpdateTourOverlay';
