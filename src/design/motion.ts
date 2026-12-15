import type { Transition } from 'framer-motion';

/**
 * Tab pill glide, segmented controls, checkboxes, and instant tactile presses.
 */
export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 36,
  mass: 0.8,
};

/**
 * Bottom sheets, drawers, background scale-back shell, and popovers.
 */
export const SPRING_SHEET: Transition = {
  type: 'spring',
  stiffness: 390,
  damping: 34,
  mass: 0.9,
};

/**
 * Hero balance digit morphs, shape radius transitions, and celebratory settles.
 */
export const SPRING_EXPRESSIVE: Transition = {
  type: 'spring',
  stiffness: 320,
  damping: 26,
  mass: 0.95,
};

/**
 * Directional horizontal cross-glide curve for Pulse <-> People <-> Ledger.
 */
export const TAB_GLIDE_TRANSITION: Transition = {
  type: 'tween',
  duration: 0.22,
  ease: [0.22, 1, 0.36, 1],
};

export const SCRIM_TRANSITION: Transition = {
  duration: 0.18,
  ease: 'easeOut',
};

/**
 * Subtree entrance stagger tuned below 260ms total so tabs feel alive with zero wait.
 */
export const SECTION_STAGGER_CONTAINER = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.035,
    },
  },
};

export const SECTION_STAGGER_ITEM = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.2,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  },
};
