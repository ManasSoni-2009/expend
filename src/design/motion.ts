import type { Transition } from 'framer-motion';

/**
 * Tab pill glide, segmented controls, checkboxes, and instant tactile presses.
 */
export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 500,
  damping: 35,
  mass: 0.8,
};

/**
 * Dual-phase liquid highlight springs: leading edge glides briskly while the
 * trailing edge eases smoothly behind, giving true velocity-conserving droplet stretch.
 */
export const SPRING_LIQUID_LEAD: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 34,
  mass: 0.78,
};

export const SPRING_LIQUID_TRAIL: Transition = {
  type: 'spring',
  stiffness: 265,
  damping: 27,
  mass: 0.96,
};

/**
 * Tactile cushioned touch-press spring (replaces non-interruptible fixed tweens).
 */
export const SPRING_PRESS: Transition = {
  type: 'spring',
  stiffness: 480,
  damping: 30,
  mass: 0.7,
};

/**
 * Bottom sheets, drawers, background scale-back shell, and popovers.
 */
export const SPRING_SHEET: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 36,
  mass: 0.85,
};

/**
 * Hero balance digit morphs, shape radius transitions, and celebratory settles.
 */
export const SPRING_EXPRESSIVE: Transition = {
  type: 'spring',
  stiffness: 350,
  damping: 28,
  mass: 0.88,
};

/**
 * Interruptible directional spatial spring for Pulse <-> People <-> Ledger.
 */
export const TAB_GLIDE_TRANSITION: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 38,
  mass: 0.78,
};

export const SCRIM_TRANSITION: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 40,
  mass: 0.65,
};

/**
 * Subtree entrance stagger tuned for immediate visibility during rapid interruptions.
 */
export const SECTION_STAGGER_CONTAINER = {
  hidden: { opacity: 0.92 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.02,
    },
  },
};

export const SECTION_STAGGER_ITEM = {
  hidden: { opacity: 0.9, y: 6 },
  visible: {
    opacity: 1,
    y: 0,
    transition: SPRING_EXPRESSIVE,
  },
};
