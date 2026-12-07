"use client";

import { motion, useReducedMotion, useSpring } from "motion/react";
import { useEffect, useRef, useState } from "react";

export function Magnet({
  children,
  className = "",
  strength = 18,
}: {
  children: React.ReactNode;
  className?: string;
  strength?: number;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  // Mount-gated: first client render must match the SSR HTML exactly, so the
  // fine-pointer check only runs after hydration. Before mount this renders
  // the plain fallback, identical to the server.
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (reduce) return;
    // rAF, not sync setState: the lint rule bans setState in effect bodies.
    const id = requestAnimationFrame(() => {
      if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
        setEnabled(window.matchMedia("(hover: hover) and (pointer: fine)").matches);
      }
    });
    return () => cancelAnimationFrame(id);
  }, [reduce]);
  const x = useSpring(0, { bounce: 0, duration: 0.35 });
  const y = useSpring(0, { bounce: 0, duration: 0.35 });

  if (reduce || !enabled) return <div className={className}>{children}</div>;

  return (
    <motion.div
      ref={ref}
      className={className}
      style={{ x, y, display: "inline-block" }}
      onPointerMove={(e) => {
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        x.set(((e.clientX - (r.left + r.width / 2)) / r.width) * strength);
        y.set(((e.clientY - (r.top + r.height / 2)) / r.height) * strength);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      {children}
    </motion.div>
  );
}
