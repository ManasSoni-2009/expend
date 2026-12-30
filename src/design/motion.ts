import type { Transition } from 'framer-motion';

/**
 * Tab pill glide, segmented controls, checkboxes, and instant tactile presses.
 */
export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 540,
  damping: 38,
  mass: 0.72,
};

/**
 * Dual-phase liquid highlight springs: leading edge glides briskly while the
 * trailing edge eases smoothly behind, giving true velocity-conserving droplet stretch.
 */
export const SPRING_LIQUID_LEAD: Transition = {
  type: 'spring',
  stiffness: 500,
  damping: 36,
  mass: 0.72,
};

export const SPRING_LIQUID_TRAIL: Transition = {
  type: 'spring',
  stiffness: 300,
  damping: 29,
  mass: 0.9,
};

/**
 * Tactile cushioned touch-press spring (replaces non-interruptible fixed tweens).
 */
export const SPRING_PRESS: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 34,
  mass: 0.65,
};

/**
 * Bottom sheets, drawers, background scale-back shell, and popovers.
 */
export const SPRING_SHEET: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 38,
  mass: 0.8,
};

/**
 * Hero balance digit morphs, shape radius transitions, and celebratory settles.
 */
export const SPRING_EXPRESSIVE: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 30,
  mass: 0.82,
};

/**
 * Interruptible directional spatial glide for Pulse <-> People <-> Ledger.
 */
export const TAB_GLIDE_TRANSITION: Transition = {
  duration: 0.16,
  ease: [0.22, 1, 0.36, 1],
};

export const SCRIM_TRANSITION: Transition = {
  duration: 0.18,
  ease: [0.22, 1, 0.36, 1],
};

/**
 * Ultra-subtle entrance stagger (no jarring opacity dip on tab switch).
 */
export const SECTION_STAGGER_CONTAINER = {
  hidden: { opacity: 1 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.015,
    },
  },
};

export const SECTION_STAGGER_ITEM = {
  hidden: { opacity: 0.96, y: 4 },
  visible: {
    opacity: 1,
    y: 0,
    transition: SPRING_EXPRESSIVE,
  },
};
