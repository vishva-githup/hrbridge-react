"use client";

import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";

export function BlurText({
  text,
  className = "",
  delay = 0,
}: {
  text: string;
  className?: string;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  // Release the compositor hint once every word has settled — will-change
  // is for the flight, not for resting text.
  const [settled, setSettled] = useState(false);
  const words = text.split(" ");
  if (reduce) return <span className={className}>{text}</span>;
  return (
    <span className={className} style={{ display: "inline-block" }}>
      {words.map((w, i) => (
        <motion.span
          key={`${w}-${i}`}
          initial={{ opacity: 0, filter: "blur(8px)" }}
          whileInView={{ opacity: 1, filter: "blur(0px)" }}
          viewport={{ once: true, margin: "0px 0px -8% 0px" }}
          transition={{ type: "spring", bounce: 0, duration: 0.55, delay: delay / 1000 + i * 0.045 }}
          onAnimationComplete={() => {
            if (i === words.length - 1) setSettled(true);
          }}
          style={settled ? { display: "inline-block" } : { display: "inline-block", willChange: "opacity, filter" }}
        >
          {w}
          {i < words.length - 1 ? "\u00A0" : ""}
        </motion.span>
      ))}
    </span>
  );
}
