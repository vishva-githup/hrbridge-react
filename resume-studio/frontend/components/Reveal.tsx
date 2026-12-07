"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

/**
 * Scroll-entry choreography on a real spring: critically damped by default,
 * so the settle is graceful with no overshoot. Springs animate from the
 * current on-screen value, which means a re-target mid-flight blends instead
 * of jumping — the presentation value always wins over the logical one.
 * Decorative reveals only; never wrap functional forms or sticky CTAs.
 *
 * Mount-gated: useReducedMotion reads the media query during render, which
 * would make the first client render disagree with the server HTML for
 * reduced-motion visitors (hydration tear + full tree regeneration). Until
 * mount, every visitor gets the identical static tree; motion takes over
 * one frame later, which is also why no-JS still shows content.
 */
export function Reveal({
  children,
  delay = 0,
  className = "",
  origin = "bottom",
  arc = false,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
  origin?: "bottom" | "tl" | "tr" | "bl" | "br" | "center";
  arc?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  if (!mounted || reduceMotion) {
    // Gentle cross-fade only: no travel, no blur, no springs.
    // (Pre-mount this is also the SSR-identical static tree.)
    return (
      <motion.div
        className={className}
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: true, margin: "0px 0px -8% 0px" }}
        transition={{ duration: 0.2, delay: Math.min(delay, 120) / 1000 }}
      >
        {children}
      </motion.div>
    );
  }

  const origins: Record<string, { x: number; y: number }> = {
    bottom: { x: 0, y: 64 },
    tl: { x: -32, y: -32 },
    tr: { x: 32, y: -32 },
    bl: { x: -32, y: 32 },
    br: { x: 32, y: 32 },
    center: { x: 0, y: 24 },
  };
  const from = origins[origin] ?? origins.bottom;

  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, x: arc ? from.x + 14 : from.x, y: from.y, rotate: arc ? 0.6 : 0 }}
      whileInView={{ opacity: 1, x: 0, y: 0, rotate: 0 }}
      viewport={{ once: true, margin: "0px 0px -8% 0px" }}
      transition={{ type: "spring", bounce: 0, duration: 0.7, delay: delay / 1000 }}
      exit={{ opacity: 0, y: 10, transition: { duration: 0.18 } }}
    >
      {children}
    </motion.div>
  );
}
