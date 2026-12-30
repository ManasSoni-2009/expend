import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import type { ThemeId, ThemeMode } from '../types/ledger';

/**
 * Expend split-loop emblem (infinite-resolution vector mark).
 */
export const EXPEND_EMBLEM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path d="M 142 222 C 152 154 200 120 258 120 C 326 120 370 166 370 232 C 370 248 358 258 342 258 L 226 258" fill="none" stroke="#ffffff" stroke-width="64" stroke-linecap="round" stroke-linejoin="round"/><path d="M 144 294 C 156 354 202 392 264 392 C 306 392 338 376 358 352" fill="none" stroke="#ffffff" stroke-width="64" stroke-linecap="round"/></svg>`;

export const LAUNCH_REVEAL_SESSION_KEY = 'expend_launch_reveal_done_v1';

export function shouldPlayLaunchReveal(hasDeepLink: boolean): boolean {
  if (typeof window === 'undefined') return false;
  if (hasDeepLink) return false;
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    return window.sessionStorage.getItem(LAUNCH_REVEAL_SESSION_KEY) !== '1';
  } catch {
    return false;
  }
}

export function markLaunchRevealDone(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(LAUNCH_REVEAL_SESSION_KEY, '1');
  } catch {
    // Ignore storage denial
  }
}

interface GlassRevealSplashProps {
  themeId: ThemeId;
  mode: ThemeMode;
  onDone: () => void;
}

const TOTAL_DURATION_MS = 700;
const EXIT_START_MS = 400;

/**
 * Integrated 120fps vector + theme-native launch reveal (~0.70s).
 * Infinite-resolution SVG mark eliminates low-res texture scaling & shader compile lag.
 * Live Pulse renders immediately beneath and zooms smoothly in as this layer dissolves.
 */
export const GlassRevealSplash: React.FC<GlassRevealSplashProps> = ({ themeId, mode, onDone }) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const dismissedRef = useRef(false);
  const finishTimerRef = useRef<number | null>(null);

  const isDark = mode === 'dark';
  const isLucent = themeId === 'nothing-lucent';
  const isIosLiquid = themeId === 'ios-liquid';

  const bg = isLucent
    ? isDark
      ? '#000000'
      : '#F4F4F4'
    : isIosLiquid
      ? isDark
        ? 'rgba(0, 0, 0, 0.88)'
        : 'rgba(242, 242, 247, 0.88)'
      : isDark
        ? '#0B0B0D'
        : '#F6F5F8';

  const strokeColor = isLucent
    ? isDark
      ? '#FFFFFF'
      : '#0B0B0B'
    : isIosLiquid
      ? isDark
        ? '#FFFFFF'
        : '#007AFF'
      : isDark
        ? '#F5F5F8'
        : '#111114';

  const dismiss = (fadeMs = 240) => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    markLaunchRevealDone();
    const wrap = wrapRef.current;
    if (wrap) {
      wrap.style.transition = `opacity ${fadeMs}ms cubic-bezier(0.22, 1, 0.36, 1), transform ${fadeMs}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      wrap.style.opacity = '0';
      wrap.style.transform = 'scale(1.035)';
    }
    finishTimerRef.current = window.setTimeout(() => {
      doneRef.current();
    }, fadeMs);
  };

  useEffect(() => {
    const startExit = window.setTimeout(() => {
      dismiss(TOTAL_DURATION_MS - EXIT_START_MS);
    }, EXIT_START_MS);
    return () => {
      window.clearTimeout(startExit);
      if (finishTimerRef.current) window.clearTimeout(finishTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={wrapRef}
      role="presentation"
      aria-label="Opening expend"
      onClick={() => dismiss(180)}
      className="fixed inset-0 z-[300] flex items-center justify-center select-none cursor-pointer"
      style={{
        backgroundColor: bg,
        WebkitBackdropFilter: isIosLiquid ? 'blur(24px) saturate(160%)' : undefined,
        backdropFilter: isIosLiquid ? 'blur(24px) saturate(160%)' : undefined,
        willChange: 'opacity, transform',
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.84 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.72 }}
        className="relative flex items-center justify-center overflow-hidden"
        style={
          isLucent
            ? {
                width: 112,
                height: 112,
                borderRadius: 28,
                backgroundColor: isDark ? '#1B1B1B' : '#FFFFFF',
                border: isDark ? '1px solid rgba(255,255,255,0.10)' : '1px solid rgba(0,0,0,0.08)',
              }
            : {
                width: 116,
                height: 116,
                borderRadius: 30,
                backgroundColor: isDark ? 'rgba(32, 32, 36, 0.72)' : 'rgba(255, 255, 255, 0.78)',
                border: isDark
                  ? '0.5px solid rgba(255, 255, 255, 0.28)'
                  : '0.5px solid rgba(255, 255, 255, 0.92)',
                boxShadow: isDark
                  ? 'inset 0 1px 0 rgba(255,255,255,0.34), 0 18px 48px rgba(0,0,0,0.48)'
                  : '0 0 0 0.5px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,1), 0 16px 40px rgba(0,0,0,0.12)',
                WebkitBackdropFilter: 'blur(28px) saturate(190%)',
                backdropFilter: 'blur(28px) saturate(190%)',
              }
        }
      >
        {!isLucent && (
          <span
            aria-hidden="true"
            className="launch-sheen-band pointer-events-none absolute inset-y-[-20%] w-[52%]"
            style={{
              backgroundColor: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.52)',
              filter: 'blur(10px)',
            }}
          />
        )}

        <svg viewBox="0 0 512 512" className="relative z-10 w-[62%] h-[62%]" aria-hidden="true">
          <motion.path
            d="M 142 222 C 152 154 200 120 258 120 C 326 120 370 166 370 232 C 370 248 358 258 342 258 L 226 258"
            fill="none"
            stroke={strokeColor}
            strokeWidth="58"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0.15, opacity: 0.35 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
          />
          <motion.path
            d="M 144 294 C 156 354 202 392 264 392 C 306 392 338 376 358 352"
            fill="none"
            stroke={strokeColor}
            strokeWidth="58"
            strokeLinecap="round"
            initial={{ pathLength: 0.1, opacity: 0.25 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.34, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
          />
        </svg>

        {isLucent && (
          <span
            aria-hidden="true"
            className="lucent-launch-dot absolute top-[14px] right-[14px] w-[7px] h-[7px] rounded-full"
            style={{ backgroundColor: '#D71921' }}
          />
        )}
      </motion.div>
    </div>
  );
};
