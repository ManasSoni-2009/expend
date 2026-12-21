import React, { memo } from 'react';
import { motion } from 'framer-motion';
import { SPRING_SNAPPY } from '../design/motion';

interface AccordionSectionProps {
  open: boolean;
  className?: string;
  innerClassName?: string;
  children: React.ReactNode;
}

/**
 * Smooth, zero-snap M3E accordion using CSS grid-template-rows (0fr <-> 1fr)
 * paired with subtle opacity/translate reveal so sibling rows glide cleanly.
 */
export const AccordionSection: React.FC<AccordionSectionProps> = memo(({
  open,
  className = '',
  innerClassName = '',
  children,
}) => (
  <div
    aria-hidden={!open}
    className={`grid transition-[grid-template-rows] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
      open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
    } ${className}`}
  >
    <div className="overflow-hidden min-h-0">
      <motion.div
        initial={false}
        animate={{
          opacity: open ? 1 : 0,
          y: open ? 0 : -6,
        }}
        transition={SPRING_SNAPPY}
        className={innerClassName}
      >
        {children}
      </motion.div>
    </div>
  </div>
));

AccordionSection.displayName = 'AccordionSection';
