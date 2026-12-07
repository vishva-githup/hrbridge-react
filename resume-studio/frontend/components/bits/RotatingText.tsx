"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

export function RotatingText({
  words,
  className = "",
  intervalMs = 2400,
}: {
  words: string[];
  className?: string;
  intervalMs?: number;
}) {
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (reduce || words.length < 2) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % words.length), intervalMs);
    return () => window.clearInterval(id);
  }, [reduce, words.length, intervalMs]);
  if (reduce || words.length === 0) {
    return <span className={className}>{words[0] ?? ""}</span>;
  }
  // Sizer locks the box to the longest phrase, invisible. Animated phrases
  // overlay absolutely, so the hero can never reflow while cycling.
  const longest = words.reduce((a, b) => (b.length > a.length ? b : a), "");
  return (
    <span className={className} style={{ display: "inline-block", position: "relative", verticalAlign: "bottom" }}>
      <span aria-hidden="true" style={{ visibility: "hidden", whiteSpace: "nowrap" }}>
        {longest}
      </span>
      {words.map((w, i) => (
        <motion.span
          key={w}
          aria-hidden={i === index ? undefined : true}
          initial={false}
          animate={
            i === index
              ? { opacity: 1, y: 0, filter: "blur(0px)" }
              : { opacity: 0, y: 12, filter: "blur(6px)" }
          }
          transition={{ type: "spring", bounce: 0, duration: 0.45 }}
          style={{
            position: "absolute",
            inset: 0,
            whiteSpace: "nowrap",
            willChange: "opacity, transform, filter",
            pointerEvents: i === index ? undefined : "none",
          }}
        >
          {w}
        </motion.span>
      ))}
    </span>
  );
}
