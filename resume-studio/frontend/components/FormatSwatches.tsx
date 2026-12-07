"use client";

import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";

import { DocPreview } from "@/components/DocPreview";
import { useRovingRadio } from "@/components/useRovingRadio";
import { UI_SPRING } from "@/lib/motion";
import type { FormatInfo, Resume } from "@/lib/api";

/**
 * Visual format picker for the editor sidebar: every format as a live
 * miniature render of the current resume — never a blind dropdown.
 * Thumbnails render lazily as they scroll into view (DocPreview owns the
 * IntersectionObserver + fingerprinted cache), so all 60+ formats can sit
 * in one grid without 60+ upfront renders. A filter narrows by name or
 * use-case; arrow keys move and select per the APG radiogroup pattern.
 */
export function FormatSwatches({
  formats,
  themeId,
  resume,
  selectedId,
  onPick,
}: {
  formats: FormatInfo[];
  themeId: string;
  resume: Resume;
  selectedId: string;
  onPick: (formatId: string) => void;
}) {
  const reduceMotion = useReducedMotion();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = useMemo(() => {
    const list = q
      ? formats.filter(
          (f) =>
            f.name.toLowerCase().includes(q) ||
            (f.best_for ?? "").toLowerCase().includes(q) ||
            (f.description ?? "").toLowerCase().includes(q),
        )
      : formats;
    // ATS-safe first: the safe default should win the visual scan, with
    // Creative formats clearly badged rather than hidden.
    return [...list].sort((a, b) => Number(b.ats_safe) - Number(a.ats_safe));
  }, [formats, q]);
  const ids = useMemo(() => shown.map((f) => f.id), [shown]);
  const [groupRef, onGroupKeys, tabIndexFor] = useRovingRadio(ids, onPick);

  return (
    <div>
      <label htmlFor="format-filter" className="text-xs font-semibold text-[var(--color-muted)]">
        Format — {formats.length || 20}, ATS-safe unless marked as Creative
      </label>
      <input
        id="format-filter"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Filter formats…"
        autoComplete="off"
        className="field-input mt-1"
      />
      <div
        ref={groupRef}
        role="radiogroup"
        aria-label="Resume format"
        tabIndex={-1}
        onKeyDown={onGroupKeys}
        className="mt-2 grid max-h-96 grid-cols-2 gap-2 overflow-y-auto pr-1"
      >
        {shown.map((format) => {
          const selected = format.id === selectedId;
          return (
            <button
              key={format.id}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={tabIndexFor(format.id, selectedId)}
              onClick={() => onPick(format.id)}
              className="relative overflow-hidden rounded-2xl border bg-white text-left transition-colors"
              style={
                selected
                  ? { borderColor: "var(--color-pine)", boxShadow: "0 0 0 2px var(--color-pine)" }
                  : { borderColor: "var(--color-line)" }
              }
            >
              {/* The live thumbnail carries mailto:/tel: links — inert keeps
                  them out of the tab order and the radio's name, exactly
                  like the builder gallery. */}
              <div inert>
                <DocPreview
                  resume={resume}
                  formatId={format.id}
                  themeId={themeId}
                  label={`Preview of ${format.name}`}
                />
              </div>
              <span className="block px-2 pt-1.5 text-xs font-bold leading-tight">
                {format.name}
              </span>
              <span
                className="mx-2 mt-1 mb-2 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                style={
                  format.ats_safe
                    ? { background: "var(--color-pine)" }
                    : { background: "var(--color-marigold-deep)" }
                }
              >
                {format.ats_safe ? "ATS-safe" : "Creative"}
              </span>
              {selected ? (
                reduceMotion ? (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-2xl"
                    style={{ outline: "3px solid var(--color-pine)", outlineOffset: -3 }}
                  />
                ) : (
                  <motion.span
                    aria-hidden="true"
                    layoutId="editor-format-ring"
                    className="pointer-events-none absolute inset-0 rounded-2xl"
                    style={{ outline: "3px solid var(--color-pine)", outlineOffset: -3 }}
                    transition={UI_SPRING}
                  />
                )
              ) : null}
            </button>
          );
        })}
      </div>
      {shown.length === 0 ? (
        <p className="mt-2 text-xs text-[var(--color-muted)]">
          No formats match “{query}”. Try “tech”, “fresher”, or “banking”.
        </p>
      ) : null}
    </div>
  );
}
