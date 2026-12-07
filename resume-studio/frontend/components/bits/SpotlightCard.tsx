"use client";

import { useEffect, useRef } from "react";

export function SpotlightCard({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // One pointermove = at most one style write per frame; the glow tracks
  // the finger 1:1 without flooding the compositor between frames.
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  return (
    <div
      ref={ref}
      className={`spotlight-card ${className}`}
      onPointerMove={(e) => {
        const el = ref.current;
        if (!el) return;
        if (typeof window !== "undefined" && window.matchMedia?.("(hover: none)").matches) return;
        if (raf.current) return;
        const x = e.clientX;
        const y = e.clientY;
        raf.current = requestAnimationFrame(() => {
          raf.current = 0;
          const r = el.getBoundingClientRect();
          el.style.setProperty("--spot-x", `${x - r.left}px`);
          el.style.setProperty("--spot-y", `${y - r.top}px`);
        });
      }}
    >
      {children}
    </div>
  );
}
