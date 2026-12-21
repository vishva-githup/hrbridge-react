"use client";

import React, { memo } from "react";

import { SECTION_LABELS, type FitPlanSummary } from "@/lib/api";
import { HIDEABLE_SECTIONS } from "./editorTypes";

type DroppedEntry = { section?: string; label?: string; reason?: string; score?: number; chars?: number };

export const OverflowPanel = memo(function OverflowPanel({
  plan,
  targetPages,
  hiddenSections,
  onHide,
}: {
  plan: FitPlanSummary;
  targetPages: number | null;
  hiddenSections: string[];
  onHide: (section: string) => void;
}) {
  const dropped = (Array.isArray(plan.dropped) ? (plan.dropped as DroppedEntry[]) : []).filter((d) => d && (d.label || d.section));
  const fits = plan.fits !== false;
  const overBy = typeof plan.chars_after === "number" && typeof plan.budget_chars === "number"
    ? (plan.chars_after as number) - (plan.budget_chars as number)
    : 0;
  if (fits && dropped.length === 0) return null;
  const hideable = Array.from(
    new Set(dropped.map((d) => String(d.section ?? "")).filter((s) => HIDEABLE_SECTIONS.includes(s) && !hiddenSections.includes(s))),
  );
  return (
    <div className="no-print card border-2 p-4" role="status" style={{ borderColor: "var(--color-marigold-deep)" }}>
      <p className="text-sm font-bold text-[var(--color-ink)]">
        {overBy > 0
          ? `Still over budget by ~${overBy.toLocaleString()} characters after safe cuts`
          : `✂ Trimmed to fit ${targetPages ?? "the"} page${(targetPages ?? 1) > 1 ? "s" : ""}. ${dropped.length} item${dropped.length === 1 ? "" : "s"} cut`}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-[var(--color-muted)]">
        {overBy > 0
          ? "The fitter kept every job non-empty and protected JD-matched lines. Hide a whole section below, raise the page budget, or switch to a bigger paper size."
          : "Cuts are JD-priority: low-overlap lines went first, matched lines stayed. Hide a section to reclaim more room, or unhide sections above to spend it."}
      </p>
      {dropped.length > 0 ? (
        <ul className="mt-2 space-y-1.5 text-[13px]">
          {dropped.slice(0, 8).map((d, i) => (
            <li key={i} className="rounded-xl bg-[var(--color-paper)] p-2.5">
              <span className="font-semibold">{SECTION_LABELS[String(d.section ?? "")] ?? d.section ?? "Item"}: </span>
              <span className="text-[var(--color-ink-soft)]">{String(d.label ?? "").slice(0, 110)}</span>
              {d.reason ? <span className="block text-xs text-[var(--color-muted)]">{String(d.reason).slice(0, 160)}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {hideable.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-[var(--color-muted)]">Hide a whole section instead:</span>
          {hideable.map((section) => (
            <button key={section} type="button" onClick={() => onHide(section)} className="chip border-2 border-[var(--color-marigold-deep)] bg-white text-[var(--color-marigold-deep)] transition-colors">
              Hide {SECTION_LABELS[section] ?? section}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
});
