"use client";

import { useReducedMotion } from "motion/react";

/**
 * The house motion vocabulary: one critically-damped spring (no bounce,
 * graceful and non-distracting) plus the reduced-motion cross-fade.
 * Declared once so menus, dialogs, cards and thumbs all settle the same
 * way — a second spring definition anywhere else is drift.
 */
export const UI_SPRING = { type: "spring", bounce: 0, duration: 0.35 } as const;
export const UI_FADE = { duration: 0.15 } as const;

/** Pick the spring, or the fade when the visitor asked for less motion. */
export function useHouseTransition(): typeof UI_SPRING | typeof UI_FADE {
  const reduceMotion = useReducedMotion();
  return reduceMotion ? UI_FADE : UI_SPRING;
}
