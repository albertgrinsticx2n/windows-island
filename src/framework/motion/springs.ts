import type { Transition } from 'framer-motion';

/**
 * Apple Dynamic Island & iOS 26 Liquid Glass physical spring choreography.
 *
 * Key Apple Fluid Interface principles implemented here:
 * 1. Asymmetric expand vs collapse: expanding uses a slightly underdamped,
 *    lush liquid bloom (width leads height slightly like surface-tension mercury),
 *    while collapsing uses a tighter, decisive elastic snap-back.
 * 2. Continuous velocity preservation & full mid-flight interruptibility.
 * 3. Volume-preserving gel tap squash-and-stretch (`scaleX`/`scaleY`).
 */

/** Lush Apple Dynamic Island top-down unfold bloom (fast, silky, zero overshoot lag) */
export const SPRING_ISLAND_EXPAND: Transition = {
  width: { type: 'spring', stiffness: 460, damping: 32, mass: 0.78, restDelta: 0.01 },
  height: { type: 'spring', stiffness: 390, damping: 27, mass: 0.84, restDelta: 0.01 },
  borderRadius: { type: 'spring', stiffness: 420, damping: 30, mass: 0.8, restDelta: 0.01 },
  scaleX: { type: 'spring', stiffness: 580, damping: 26, mass: 0.56 },
  scaleY: { type: 'spring', stiffness: 580, damping: 26, mass: 0.56 },
};

/** Snappy, tight Apple upward snap-back on collapse */
export const SPRING_ISLAND_COLLAPSE: Transition = {
  width: { type: 'spring', stiffness: 510, damping: 35, mass: 0.72, restDelta: 0.01 },
  height: { type: 'spring', stiffness: 460, damping: 32, mass: 0.76, restDelta: 0.01 },
  borderRadius: { type: 'spring', stiffness: 470, damping: 33, mass: 0.74, restDelta: 0.01 },
  scaleX: { type: 'spring', stiffness: 600, damping: 28, mass: 0.55 },
  scaleY: { type: 'spring', stiffness: 600, damping: 28, mass: 0.55 },
};

/** Silky magnetic swell on hover peek (smooth zero-jitter glide) */
export const SPRING_ISLAND_PEEK: Transition = {
  width: { type: 'spring', stiffness: 420, damping: 28, mass: 0.72, restDelta: 0.001 },
  height: { type: 'spring', stiffness: 380, damping: 27, mass: 0.74, restDelta: 0.001 },
  borderRadius: { type: 'spring', stiffness: 400, damping: 27.5, mass: 0.73, restDelta: 0.001 },
  scaleX: { type: 'spring', stiffness: 560, damping: 26, mass: 0.58 },
  scaleY: { type: 'spring', stiffness: 560, damping: 26, mass: 0.58 },
};

/** General island morph fallback (used by satellite, floating bar, etc.) */
export const SPRING_ISLAND_MORPH: Transition = {
  type: 'spring',
  stiffness: 360,
  damping: 24,
  mass: 0.86,
  restDelta: 0.001,
};

/** Liquid droplet budding off the main pill for detached Live Activity satellite */
export const SPRING_SATELLITE_BUD: Transition = {
  type: 'spring',
  stiffness: 350,
  damping: 20.5,
  mass: 0.82,
  restDelta: 0.001,
};

/** Volume-preserving viscous gel tap compression */
export const SPRING_GEL_TAP: Transition = {
  type: 'spring',
  stiffness: 640,
  damping: 22,
  mass: 0.54,
};

/** Apple top-down content glide inside the unfolding glass (pure GPU transform+opacity) */
export const SPRING_CONTENT_BLUR: Transition = {
  type: 'spring',
  stiffness: 430,
  damping: 32,
  mass: 0.72,
};

export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 510,
  damping: 30,
  mass: 0.66,
};

export const SPRING_DRILLDOWN: Transition = {
  type: 'spring',
  stiffness: 375,
  damping: 28,
  mass: 0.82,
};

export const SPRING_SHEET: Transition = {
  type: 'spring',
  stiffness: 350,
  damping: 27,
  mass: 0.84,
};

export const SPRING_POPOVER: Transition = {
  type: 'spring',
  stiffness: 500,
  damping: 27,
  mass: 0.64,
};

export const SPRING_TOAST: Transition = {
  type: 'spring',
  stiffness: 410,
  damping: 21.5,
  mass: 0.78,
};

export const SPRING_TAP: Transition = {
  type: 'spring',
  stiffness: 640,
  damping: 23,
  mass: 0.55,
};
