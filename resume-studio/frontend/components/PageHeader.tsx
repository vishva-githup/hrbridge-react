"use client";

import type { ReactNode } from "react";

/**
 * One page header across the studio: title, plain-language description,
 * optional flow step, and right-aligned actions. Deliberately not a card —
 * the accent rule is the landmark, so pages read as chapters, not forms.
 */
export function PageHeader({
  eyebrow,
  title,
  description,
  step,
  actions,
  accent = "pine",
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  step?: string;
  actions?: ReactNode;
  accent?: "pine" | "ember" | "amber" | "rose" | "ink";
}) {
  const accents = {
    pine: "var(--color-pine)",
    ember: "var(--color-ember)",
    amber: "var(--color-marigold-deep)",
    rose: "var(--color-rose)",
    ink: "var(--color-ink)",
  };
  return (
    <header
      className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 border-b-[3px] pb-5"
      style={{ borderColor: accents[accent] }}
    >
      <div className="min-w-0 max-w-3xl flex-1">
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-balance sm:text-4xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-[var(--color-ink-soft)]">
            {description}
          </p>
        ) : null}
      </div>
      {/* Actions may wrap below the title on narrow screens — min-w-0 lets
          this group shrink to the header width so its own wrap can work. */}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {step ? (
          <span className="chip bg-[var(--color-ink)] text-white">{step}</span>
        ) : null}
        {actions}
      </div>
    </header>
  );
}
