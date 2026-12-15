import React, { memo, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type { CurrencySymbol } from '../types/ledger';
import { formatCurrencyParts } from '../engine/currency';
import { SPRING_EXPRESSIVE } from '../design/motion';

interface AnimatedAmountProps {
  value: number;
  currency: CurrencySymbol;
  showPlus?: boolean;
  showMinus?: boolean;
  className?: string;
  symbolClassName?: string;
}

/**
 * GPU-composited staggered vertical digit ticker with optically coupled
 * top-mid currency symbol (2px gap, 0.55em, 48% opacity).
 */
export const AnimatedAmount: React.FC<AnimatedAmountProps> = memo(({
  value,
  currency,
  showPlus = false,
  showMinus = true,
  className = '',
  symbolClassName = 'opacity-[0.48] text-[0.55em] font-medium leading-none self-start mt-[0.16em]',
}) => {
  const parts = formatCurrencyParts(value, currency, {
    showPlus,
    showMinus,
  });
  const chars = parts.numberText.split('');

  const prevValueRef = useRef<number>(value);
  const prevTextRef = useRef<string>(parts.numberText);
  const versionRef = useRef(0);

  const [rollState, setRollState] = useState<{
    version: number;
    direction: 1 | -1;
    prevChars: string[];
  }>({
    version: 0,
    direction: 1,
    prevChars: chars,
  });

  useEffect(() => {
    const prevVal = prevValueRef.current;
    const prevText = prevTextRef.current;
    if (Math.abs(prevVal - value) >= 0.01 || prevText !== parts.numberText) {
      versionRef.current += 1;
      setRollState({
        version: versionRef.current,
        direction: value > prevVal ? -1 : 1,
        prevChars: prevText.split(''),
      });
      prevValueRef.current = value;
      prevTextRef.current = parts.numberText;
    }
  }, [value, parts.numberText]);

  const shouldAnimate = rollState.version > 0;

  return (
    <span className={`tabular-nums inline-flex items-baseline gap-[2px] ${className}`}>
      {parts.sign && <span>{parts.sign}</span>}
      <span className={symbolClassName}>{parts.symbol}</span>
      <span className="inline-flex items-baseline overflow-hidden">
        {chars.map((char, idx) => {
          const fromEnd = chars.length - 1 - idx;
          const prevChar =
            rollState.prevChars.length > 0
              ? rollState.prevChars[rollState.prevChars.length - 1 - fromEnd]
              : char;
          const changed = shouldAnimate && prevChar !== char;
          const key = changed ? `${fromEnd}-${rollState.version}-${char}` : `static-${fromEnd}`;

          if (!changed) {
            return (
              <span key={key} className="inline-block">
                {char}
              </span>
            );
          }

          return (
            <motion.span
              key={key}
              initial={{ y: rollState.direction * 12, opacity: 0.25 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{
                ...SPRING_EXPRESSIVE,
                delay: Math.min(0.08, idx * 0.018),
              }}
              className="inline-block will-change-transform"
            >
              {char}
            </motion.span>
          );
        })}
      </span>
    </span>
  );
});

AnimatedAmount.displayName = 'AnimatedAmount';
