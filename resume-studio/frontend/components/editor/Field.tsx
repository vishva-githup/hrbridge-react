"use client";

import type { ReactNode } from "react";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-[var(--color-muted)]">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}
