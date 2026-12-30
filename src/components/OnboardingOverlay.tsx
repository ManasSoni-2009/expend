import React, { memo, useEffect, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useTransform,
} from 'framer-motion';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Check,
  Cloud,
  Globe,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react';
import { SPRING_EXPRESSIVE, SPRING_SNAPPY } from '../design/motion';
import { triggerHaptic } from '../design/haptics';
import { AnimatedAmount } from './AnimatedAmount';
import { formatCurrency } from '../engine/currency';
import type { CurrencySymbol } from '../types/ledger';

interface OnboardingOverlayProps {
  open: boolean;
  currency: CurrencySymbol;
  onComplete: () => void;
}

const SLIDE_VARIANTS = {
  enter: (dir: number) => ({
    x: dir >= 0 ? 24 : -24,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (dir: number) => ({
    x: dir >= 0 ? -18 : 18,
    opacity: 0,
  }),
};

const MINI_SPLIT_FRIENDS = ['Rahul', 'Aman', 'Dev'] as const;

export const OnboardingOverlay: React.FC<OnboardingOverlayProps> = memo(({
  open,
  currency,
  onComplete,
}) => {
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);

  // Slide 2: Playable Bill Split state
  const [splitIncludesMe, setSplitIncludesMe] = useState(true);
  const [splitFriends, setSplitFriends] = useState<string[]>(['Rahul']);
  const [splitPreviewMode, setSplitPreviewMode] = useState<'equal' | 'percent' | 'multi'>('equal');
  const [playedSplit, setPlayedSplit] = useState(false);

  // Slide 3: Playable Swipe-to-Settle state
  const [demoSettled, setDemoSettled] = useState(false);
  const dragX = useMotionValue(0);
  const swipeHintOpacity = useTransform(dragX, [0, 88], [0.25, 1]);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setDir(1);
    setSplitIncludesMe(true);
    setSplitFriends(['Rahul']);
    setSplitPreviewMode('equal');
    setPlayedSplit(false);
    setDemoSettled(false);
    dragX.set(0);
  }, [open, dragX]);

  if (!open) return null;

  const totalBill = 1200;
  const splitHeadcount = Math.max(1, splitFriends.length + (splitIncludesMe ? 1 : 0));
  const perPerson = Math.round(totalBill / splitHeadcount);
  const myMonthlySpend = splitIncludesMe ? perPerson : 0;

  const toggleSplitFriend = (name: string) => {
    triggerHaptic('tick');
    setPlayedSplit(true);
    setSplitFriends((prev) => {
      if (prev.includes(name)) {
        if (prev.length === 1 && !splitIncludesMe) return prev;
        return prev.filter((n) => n !== name);
      }
      return [...prev, name];
    });
  };

  const toggleSplitMe = () => {
    triggerHaptic('tick');
    setPlayedSplit(true);
    setSplitIncludesMe((prev) => {
      if (prev && splitFriends.length === 0) return prev;
      return !prev;
    });
  };

  const triggerDemoSettle = () => {
    if (demoSettled) return;
    triggerHaptic('confirm');
    setDemoSettled(true);
    dragX.set(0);
  };

  const goStep = (next: number) => {
    if (next < 0 || next > 4) return;
    triggerHaptic('tick');
    setDir(next >= step ? 1 : -1);
    setStep(next);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to expend"
      className="fixed inset-0 z-[200] flex justify-center bg-[var(--md-surface)] overflow-hidden"
    >
      <div
        className="w-full max-w-[430px] h-[100dvh] flex flex-col px-6"
        style={{
          paddingTop: 'max(1rem, var(--safe-top))',
          paddingBottom: 'max(1.25rem, var(--safe-bottom))',
        }}
      >
        {/* Top Row: Segmented Progress Pills & Skip */}
        <div className="flex items-center justify-between gap-4 pt-2 pb-4 shrink-0">
          <div className="flex items-center gap-1.5 flex-1 max-w-[180px]" aria-label={`Step ${step + 1} of 5`}>
            {[0, 1, 2, 3, 4].map((idx) => {
              const active = idx === step;
              const passed = idx < step;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => goStep(idx)}
                  aria-label={`Go to step ${idx + 1}`}
                  className="h-1.5 rounded-full transition-all duration-300 cursor-pointer"
                  style={{
                    flex: active ? 2.2 : 1,
                    backgroundColor:
                      active || passed
                        ? 'var(--md-primary)'
                        : 'var(--md-surface-container-high)',
                    opacity: active ? 1 : passed ? 0.55 : 0.7,
                  }}
                />
              );
            })}
          </div>

          {step < 4 ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tick');
                onComplete();
              }}
              className="min-h-[36px] px-3 -mr-2 rounded-full text-[13px] font-semibold text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)] cursor-pointer"
            >
              Skip
            </button>
          ) : (
            <span className="h-[36px]" aria-hidden="true" />
          )}
        </div>

        {/* Interactive Stage Area */}
        <div className="flex-1 min-h-0 flex flex-col justify-center overflow-y-auto overflow-x-hidden no-scrollbar py-2">
          <AnimatePresence mode="popLayout" custom={dir} initial={false}>
            {step === 0 && (
              <motion.div
                key="onboard-0"
                custom={dir}
                variants={SLIDE_VARIANTS}
                initial="enter"
                animate="center"
                exit="exit"
                transition={SPRING_SNAPPY}
                className="space-y-8 w-full"
              >
                {/* Animated Split-Loop Emblem Card */}
                <div className="hero-matte-card rounded-[32px] p-7 flex flex-col items-center text-center space-y-5">
                  <motion.div
                    initial={{ scale: 0.85, rotate: -6 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={SPRING_EXPRESSIVE}
                    className="w-24 h-24 rounded-[28px] flex items-center justify-center"
                    style={{ backgroundColor: '#0B0F0C' }}
                  >
                    <svg viewBox="0 0 512 512" className="w-16 h-16" aria-hidden="true">
                      <circle cx="256" cy="256" r="212" fill="#142118" />
                      <motion.path
                        d="M 142 222 C 152 154 200 120 258 120 C 326 120 370 166 370 232 C 370 248 358 258 342 258 L 226 258"
                        fill="none"
                        stroke="#B8F296"
                        strokeWidth="60"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                      />
                      <motion.path
                        d="M 144 294 C 156 354 202 392 264 392 C 306 392 338 376 358 352"
                        fill="none"
                        stroke="#6CE4AF"
                        strokeWidth="60"
                        strokeLinecap="round"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 0.55, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </svg>
                  </motion.div>

                  <div className="space-y-1.5">
                    <div className="font-display font-extrabold text-[34px] tracking-[-0.04em] leading-none">
                      expend
                    </div>
                    <p className="text-[14px] opacity-80 font-medium m-0">
                      Personal spend &amp; friend tabs, simplified.
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5 px-1">
                  <h1 className="font-display font-extrabold text-[28px] leading-[1.15] tracking-[-0.03em] text-[var(--md-on-surface)] m-0">
                    One tap to track both you and friends.
                  </h1>
                  <p className="text-[14.5px] leading-relaxed text-[var(--md-on-surface-variant)] m-0">
                    Friends never need an account or app install. Tag a name once, keep your monthly spend honest, and settle tabs smoothly.
                  </p>
                </div>
              </motion.div>
            )}

            {step === 1 && (
              <motion.div
                key="onboard-1"
                custom={dir}
                variants={SLIDE_VARIANTS}
                initial="enter"
                animate="center"
                exit="exit"
                transition={SPRING_SNAPPY}
                className="space-y-6 w-full"
              >
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-semibold matte-well text-[var(--md-primary)]">
                    Try it live · Tap friends below
                  </div>
                  <h2 className="font-display font-extrabold text-[26px] leading-[1.15] tracking-[-0.03em] text-[var(--md-on-surface)] m-0">
                    Only your share counts as spend.
                  </h2>
                  <p className="text-[13.5px] leading-relaxed text-[var(--md-on-surface-variant)] m-0">
                    Cover a {formatCurrency(1200, currency)} dinner and expend splits the bill cleanly without inflating your monthly budget.
                  </p>
                </div>

                {/* Playable Split Sandbox Card */}
                <div className="card-surface rounded-[28px] p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[12px] text-[var(--md-on-surface-variant)]">
                        You paid at dinner
                      </div>
                      <div className="font-display font-bold text-[22px] tabular-nums text-[var(--md-on-surface)]">
                        {formatCurrency(totalBill, currency)}
                      </div>
                    </div>
                    <span
                      className="px-3 py-1 rounded-full text-[12px] font-semibold tabular-nums"
                      style={{
                        backgroundColor: 'var(--md-primary-container)',
                        color: 'var(--md-on-primary-container)',
                      }}
                    >
                      Split ×{splitHeadcount}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {(['equal', 'percent', 'multi'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          setPlayedSplit(true);
                          setSplitPreviewMode(m);
                        }}
                        className="h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer"
                        style={{
                          backgroundColor:
                            splitPreviewMode === m ? 'var(--md-primary-container)' : 'var(--md-surface-container-high)',
                          color:
                            splitPreviewMode === m ? 'var(--md-on-primary-container)' : 'var(--md-on-surface-variant)',
                        }}
                      >
                        {m === 'equal' ? 'Equal' : m === 'percent' ? '% Ratio' : 'Multi-payer'}
                      </button>
                    ))}
                  </div>

                  {/* Interactive Tappable Friend Chips */}
                  <div className="flex flex-wrap gap-2">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      transition={SPRING_SNAPPY}
                      onClick={toggleSplitMe}
                      className="min-h-[38px] px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                      style={{
                        backgroundColor: splitIncludesMe
                          ? 'var(--md-primary)'
                          : 'var(--md-surface-container-high)',
                        color: splitIncludesMe
                          ? 'var(--md-on-primary)'
                          : 'var(--md-on-surface-variant)',
                      }}
                    >
                      {splitIncludesMe && <Check className="w-3.5 h-3.5" strokeWidth={2.8} />}
                      <span>You</span>
                    </motion.button>

                    {MINI_SPLIT_FRIENDS.map((name) => {
                      const active = splitFriends.includes(name);
                      return (
                        <motion.button
                          key={name}
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          transition={SPRING_SNAPPY}
                          onClick={() => toggleSplitFriend(name)}
                          className="min-h-[38px] px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                          style={{
                            backgroundColor: active
                              ? 'var(--md-primary)'
                              : 'var(--md-surface-container-high)',
                            color: active
                              ? 'var(--md-on-primary)'
                              : 'var(--md-on-surface-variant)',
                          }}
                        >
                          {active && <Check className="w-3.5 h-3.5" strokeWidth={2.8} />}
                          <span>{name}</span>
                        </motion.button>
                      );
                    })}
                  </div>

                  {/* Live Split Math Readout */}
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div className="matte-well rounded-[18px] p-3.5">
                      <div className="text-[11px] font-medium text-[var(--md-on-surface-variant)]">
                        Your monthly spend
                      </div>
                      <div className="font-display font-extrabold text-[22px] text-[var(--md-on-surface)] mt-0.5">
                        <AnimatedAmount value={myMonthlySpend} currency={currency} />
                      </div>
                    </div>
                    <div
                      className="rounded-[18px] p-3.5"
                      style={{ backgroundColor: 'var(--md-collect-bg)' }}
                    >
                      <div className="text-[11px] font-medium" style={{ color: 'var(--md-collect-fg)' }}>
                        Friends owe ({splitFriends.length})
                      </div>
                      <div
                        className="font-display font-extrabold text-[22px] tabular-nums mt-0.5"
                        style={{ color: 'var(--md-collect-fg)' }}
                      >
                        <AnimatedAmount
                          value={splitFriends.length > 0 ? perPerson : 0}
                          currency={currency}
                        />
                        {splitFriends.length > 1 && (
                          <span className="text-[12px] font-semibold opacity-80 ml-1">ea</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <AnimatePresence>
                    {playedSplit && (
                      <motion.div
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className="text-[12px] font-medium text-center text-[var(--md-primary)]"
                      >
                        {splitIncludesMe
                          ? `Only ${formatCurrency(myMonthlySpend, currency)} enters your monthly spend.`
                          : `Excluded yourself — ${formatCurrency(0, currency)} added to your spend!`}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="onboard-2"
                custom={dir}
                variants={SLIDE_VARIANTS}
                initial="enter"
                animate="center"
                exit="exit"
                transition={SPRING_SNAPPY}
                className="space-y-6 w-full"
              >
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-semibold matte-well text-[var(--md-primary)]">
                    Try it live · Swipe or check to settle
                  </div>
                  <h2 className="font-display font-extrabold text-[26px] leading-[1.15] tracking-[-0.03em] text-[var(--md-on-surface)] m-0">
                    Settling never double-counts.
                  </h2>
                  <p className="text-[13.5px] leading-relaxed text-[var(--md-on-surface-variant)] m-0">
                    Your share counts the moment you consume it. Clearing a friend’s tab later clears debt with zero spend spike.
                  </p>
                </div>

                {/* Live Monthly Anchor */}
                <div className="space-y-3">
                  <div className="hero-matte-card rounded-[24px] p-4 flex items-center justify-between">
                    <span className="text-[13px] font-medium opacity-80">Monthly spend</span>
                    <span className="font-display font-extrabold text-[26px] tabular-nums">
                      {formatCurrency(1140, currency)}
                    </span>
                  </div>

                  {/* Interactive Swipeable Sandbox Card */}
                  <div className="relative rounded-[22px] overflow-hidden">
                    {!demoSettled ? (
                      <>
                        <motion.div
                          style={{ opacity: swipeHintOpacity, backgroundColor: 'var(--md-collect-bg)' }}
                          className="absolute inset-0 rounded-[22px] px-4 flex items-center gap-2 pointer-events-none"
                        >
                          <Check className="w-4 h-4" style={{ color: 'var(--md-collect-fg)' }} strokeWidth={2.6} />
                          <span className="text-xs font-semibold" style={{ color: 'var(--md-collect-fg)' }}>
                            Settle
                          </span>
                        </motion.div>

                        <motion.div
                          drag="x"
                          dragConstraints={{ left: 0, right: 140 }}
                          dragElastic={0.18}
                          style={{ x: dragX }}
                          onDragEnd={(_, info) => {
                            if (info.offset.x > 68 || info.velocity.x > 300) {
                              triggerDemoSettle();
                            }
                          }}
                          className="relative card-surface rounded-[22px] p-4 flex items-center justify-between gap-3 cursor-grab active:cursor-grabbing"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <button
                              type="button"
                              onClick={triggerDemoSettle}
                              aria-label="Settle demo Rahul tab"
                              className="w-7 h-7 rounded-full border-2 flex items-center justify-center shrink-0 cursor-pointer"
                              style={{ borderColor: 'var(--md-owe-fg)' }}
                            />
                            <div className="min-w-0">
                              <div className="font-display font-semibold text-[15.5px] text-[var(--md-on-surface)]">
                                Rahul
                              </div>
                              <div className="text-[12px] text-[var(--md-on-surface-variant)]">
                                Momos &amp; tea · Swipe right →
                              </div>
                            </div>
                          </div>
                          <span
                            className="font-display font-bold text-[16px] tabular-nums shrink-0"
                            style={{ color: 'var(--md-owe-fg)' }}
                          >
                            {formatCurrency(280, currency)}
                          </span>
                        </motion.div>
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--md-on-surface-variant)] px-1 pt-2">
                          <Smartphone className="w-3.5 h-3.5 text-[var(--md-primary)]" />
                          <span>Swipe left on any open tab for 1-tap UPI &amp; Share receipt</span>
                        </div>
                      </>
                    ) : (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.96 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={SPRING_EXPRESSIVE}
                        className="card-surface rounded-[22px] p-4 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                            style={{ backgroundColor: 'var(--md-collect-bg)' }}
                          >
                            <Check className="w-4 h-4" style={{ color: 'var(--md-collect-fg)' }} strokeWidth={2.8} />
                          </div>
                          <div>
                            <div className="font-display font-semibold text-[15px] text-[var(--md-on-surface)]">
                              Tab cleared!
                            </div>
                            <div className="text-[12px] text-[var(--md-on-surface-variant)]">
                              Monthly spend stayed at {formatCurrency(1140, currency)}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('tick');
                            setDemoSettled(false);
                          }}
                          className="min-h-[34px] px-3 rounded-full matte-well text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset</span>
                        </button>
                      </motion.div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="onboard-3"
                custom={dir}
                variants={SLIDE_VARIANTS}
                initial="enter"
                animate="center"
                exit="exit"
                transition={SPRING_SNAPPY}
                className="space-y-6 w-full"
              >
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-semibold matte-well text-[var(--md-primary)]">
                    Built for real trips &amp; UPI
                  </div>
                  <h2 className="font-display font-extrabold text-[26px] leading-[1.15] tracking-[-0.03em] text-[var(--md-on-surface)] m-0">
                    Groups, FX &amp; scannable receipts.
                  </h2>
                  <p className="text-[13.5px] leading-relaxed text-[var(--md-on-surface-variant)] m-0">
                    Organize trips cleanly, lock travel currency rates offline, and share PNG breakdowns with embedded UPI QR codes.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <div className="card-surface rounded-[24px] p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                        style={{ backgroundColor: 'var(--md-primary-container)', color: 'var(--md-on-primary-container)' }}
                      >
                        <Users className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="font-display font-semibold text-[15px]">Goa Trip</div>
                        <div className="text-[11.5px] text-[var(--md-on-surface-variant)]">4 people · Simplify on</div>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-bold matte-well inline-flex items-center gap-1">
                      <Globe className="w-3 h-3 text-[var(--md-primary)]" />
                      EUR → INR
                    </span>
                  </div>

                  <div className="card-surface rounded-[24px] p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-[14px] matte-well flex items-center justify-center text-[var(--md-primary)] shrink-0">
                        <QrCode className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="font-display font-semibold text-[15px]">Receipt PNG + r.html</div>
                        <div className="text-[11.5px] text-[var(--md-on-surface-variant)]">Zero-server link &amp; UPI QR ready</div>
                      </div>
                    </div>
                    <span
                      className="text-[12px] font-display font-bold tabular-nums"
                      style={{ color: 'var(--md-collect-fg)' }}
                    >
                      +{formatCurrency(840, currency)}
                    </span>
                  </div>
                </div>
              </motion.div>
            )}

            {step === 4 && (
              <motion.div
                key="onboard-4"
                custom={dir}
                variants={SLIDE_VARIANTS}
                initial="enter"
                animate="center"
                exit="exit"
                transition={SPRING_SNAPPY}
                className="space-y-6 w-full"
              >
                <div className="space-y-2">
                  <h2 className="font-display font-extrabold text-[27px] leading-[1.15] tracking-[-0.03em] text-[var(--md-on-surface)] m-0">
                    Offline-first. Live when you want.
                  </h2>
                  <p className="text-[13.5px] leading-relaxed text-[var(--md-on-surface-variant)] m-0">
                    No accounts required, zero daily limits, zero ads. Upgrade any group to free live sync whenever friends join in.
                  </p>
                </div>

                {/* Connected Feature Cards */}
                <div className="flex flex-col gap-[3px]">
                  <div className="card-surface rounded-t-[24px] rounded-b-[6px] p-4 flex items-start gap-3.5">
                    <div className="w-10 h-10 rounded-[14px] matte-well flex items-center justify-center text-[var(--md-primary)] shrink-0">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-display font-semibold text-[14.5px] text-[var(--md-on-surface)]">
                        100% private &amp; local-first
                      </div>
                      <div className="text-[12px] text-[var(--md-on-surface-variant)] mt-0.5">
                        Works completely offline with 30-day Trash recovery and JSON/CSV exports anytime.
                      </div>
                    </div>
                  </div>

                  <div className="card-surface rounded-[6px] p-4 flex items-start gap-3.5">
                    <div className="w-10 h-10 rounded-[14px] matte-well flex items-center justify-center text-[var(--md-primary)] shrink-0">
                      <ArrowLeftRight className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-display font-semibold text-[14.5px] text-[var(--md-on-surface)]">
                        Exact debt simplification
                      </div>
                      <div className="text-[12px] text-[var(--md-on-surface-variant)] mt-0.5">
                        Minimum-transfer solver collapses multi-way loops to exact integer paise.
                      </div>
                    </div>
                  </div>

                  <div className="card-surface rounded-t-[6px] rounded-b-[24px] p-4 flex items-start gap-3.5">
                    <div className="w-10 h-10 rounded-[14px] matte-well flex items-center justify-center text-[var(--md-primary)] shrink-0">
                      <Cloud className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-display font-semibold text-[14.5px] text-[var(--md-on-surface)]">
                        Optional Google Drive &amp; Live Circles
                      </div>
                      <div className="text-[12px] text-[var(--md-on-surface-variant)] mt-0.5">
                        Sign in later inside Preferences whenever you want cloud backups or live shared groups.
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Bottom Navigation Row */}
        <div className="pt-4 shrink-0 flex items-center gap-2.5">
          {step > 0 && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING_SNAPPY}
              onClick={() => goStep(step - 1)}
              aria-label="Previous onboarding step"
              className="w-[54px] h-[54px] rounded-full matte-pill flex items-center justify-center cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </motion.button>
          )}

          <motion.button
            type="button"
            whileTap={{ scale: 0.97, borderRadius: '18px' }}
            transition={SPRING_SNAPPY}
            onClick={() => {
              if (step < 4) {
                goStep(step + 1);
              } else {
                triggerHaptic('confirm');
                onComplete();
              }
            }}
            className="primary-solid-btn flex-1 h-[54px] px-6 rounded-full font-display font-bold text-[15.5px] flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{step < 4 ? 'Continue' : 'Start tracking'}</span>
            {step < 4 ? (
              <ArrowRight className="w-4 h-4" strokeWidth={2.4} />
            ) : (
              <Check className="w-4 h-4" strokeWidth={2.7} />
            )}
          </motion.button>
        </div>
      </div>
    </motion.div>
  );
});

OnboardingOverlay.displayName = 'OnboardingOverlay';
