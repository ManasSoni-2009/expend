import React, { useEffect, useRef } from 'react';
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

/**
 * Zero-jitter GPU CSS compositor launch reveal (~0.62s).
 * Runs 100% off the JS main thread on transform + opacity only:
 * no backdrop-filter overlay, no blur() sheen, no pathLength repaints,
 * and no simultaneous root-shell scaling.
 */
export const GlassRevealSplash: React.FC<GlassRevealSplashProps> = ({ themeId, mode, onDone }) => {
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const finishedRef = useRef(false);

  const isDark = mode === 'dark';
  const isLucent = themeId === 'nothing-lucent';
  const isIosLiquid = themeId === 'ios-liquid';

  const bg = isLucent
    ? isDark
      ? '#000000'
      : '#F2F2F2'
    : isIosLiquid
      ? isDark
        ? '#000000'
        : '#F2F2F7'
      : isDark
        ? '#0B0B0D'
        : '#F6F5F8';

  const strokeColor = isLucent
    ? isDark
      ? '#FFFFFF'
      : '#0A0A0A'
    : isIosLiquid
      ? isDark
        ? '#FFFFFF'
        : '#007AFF'
      : isDark
        ? '#F5F5F8'
        : '#111114';

  const tileStyle: React.CSSProperties = isLucent
    ? {
        backgroundColor: isDark ? '#141416' : '#FFFFFF',
        border: isDark ? '1px solid rgba(255,255,255,0.12)' : '1px solid rgba(0,0,0,0.08)',
      }
    : isIosLiquid
      ? {
          backgroundColor: isDark ? '#1C1C1E' : '#FFFFFF',
          border: isDark ? '0.5px solid rgba(255,255,255,0.16)' : '0.5px solid rgba(0,0,0,0.08)',
          boxShadow: isDark
            ? '0 16px 40px rgba(0,0,0,0.45)'
            : '0 12px 32px rgba(0,0,0,0.08)',
        }
      : {
          backgroundColor: isDark ? '#141418' : '#FFFFFF',
          border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(0,0,0,0.06)',
        };

  const finish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    markLaunchRevealDone();
    doneRef.current();
  };

  useEffect(() => {
    const fallback = window.setTimeout(finish, 760);
    return () => window.clearTimeout(fallback);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      role="presentation"
      aria-label="Opening expend"
      onClick={finish}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) finish();
      }}
      className="launch-stage fixed inset-0 z-[300] flex items-center justify-center select-none cursor-pointer"
      style={{ backgroundColor: bg }}
    >
      <div
        className="launch-mark-tile relative w-[96px] h-[96px] rounded-[26px] flex items-center justify-center"
        style={tileStyle}
      >
        <svg viewBox="0 0 512 512" className="w-[62%] h-[62%]" aria-hidden="true">
          <path
            d="M 142 222 C 152 154 200 120 258 120 C 326 120 370 166 370 232 C 370 248 358 258 342 258 L 226 258"
            fill="none"
            stroke={strokeColor}
            strokeWidth="60"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M 144 294 C 156 354 202 392 264 392 C 306 392 338 376 358 352"
            fill="none"
            stroke={strokeColor}
            strokeWidth="60"
            strokeLinecap="round"
          />
        </svg>

        {isLucent && (
          <span
            aria-hidden="true"
            className="launch-lucent-dot absolute top-[12px] right-[12px] w-[6px] h-[6px] rounded-full"
            style={{ backgroundColor: '#D71921' }}
          />
        )}
      </div>
    </div>
  );
};
