"use client";

import { motion, useReducedMotion } from "motion/react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Route transition: every navigation enters with a short rise-and-fade.
 * Enter-only (App Router remounts templates, so exits can't complete).
 *
 * Mount-gated: the server and the first client render must be byte-identical
 * or hydration tears. Motion reads (useReducedMotion) happen only after
 * mount, so a reduced-motion visitor gets the same static HTML the server
 * sent instead of a regeneration flash.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);
  if (!mounted || reduceMotion) return <>{children}</>;
  return (
    <motion.div
      key={pathname}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", bounce: 0, duration: 0.45 }}
    >
      {children}
    </motion.div>
  );
}
