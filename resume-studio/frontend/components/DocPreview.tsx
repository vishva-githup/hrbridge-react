"use client";

import { useEffect, useRef, useState } from "react";

import { api, type Resume } from "@/lib/api";
import { resumeFingerprint } from "@/lib/sample";

const renderCache = new Map<string, string>();

/**
 * Mini live preview of a saved resume in a given format: the actual render,
 * scaled down in a contained frame — never a fake mock. Renders lazily when
 * scrolled into view and caches per format+theme+resume, so a changed resume
 * (or a switch from sample to yours) always re-renders instead of showing
 * a stale cached page.
 */
export function DocPreview({
  resume,
  formatId,
  themeId,
  label,
}: {
  resume: Resume;
  formatId: string;
  themeId: string;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // The resume is part of the key: without it a cached render of an older
  // (or blank) resume would be served after the content changed.
  const key = `${formatId}:${themeId}:${resumeFingerprint(resume)}`;
  // Cache-first without setState-in-effect: derive during render (the
  // official previous-value pattern); the effect below only fetches on a miss.
  const [html, setHtml] = useState<string | null>(() => renderCache.get(key) ?? null);
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setHtml(renderCache.get(key) ?? null);
  }
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (renderCache.has(key)) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      void api.render(resume, formatId, themeId).then(
        (r) => {
          renderCache.set(key, r.html);
          setHtml(r.html);
        },
        () => setFailed(true),
      );
      return;
    }
    let active = true;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        void api.render(resume, formatId, themeId).then(
          (r) => {
            renderCache.set(key, r.html);
            if (active) setHtml(r.html);
          },
          () => active && setFailed(true),
        );
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => {
      active = false;
      io.disconnect();
    };
  }, [key, formatId, themeId, resume]);

  return (
    <div ref={ref} className="relative h-44 overflow-hidden rounded-xl border border-[var(--color-line)] bg-white" aria-label={label}>
      <div className="h-full overflow-hidden" style={{ paddingTop: "14px", boxSizing: "border-box" }}>
        {html ? (
          <div
            className="pointer-events-none w-[800px] origin-top-left"
            style={{ transform: "scale(0.32)", transformOrigin: "top left" }}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : failed ? (
          <p className="flex h-full items-center justify-center px-3 text-center text-xs text-[var(--color-muted)]">Preview unavailable</p>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 bg-[var(--color-paper-deep)]" role="status" aria-label="Rendering preview">
            <div className="h-2.5 w-24 animate-pulse rounded-full bg-[var(--color-line)]" aria-hidden="true" />
            <div className="h-2.5 w-16 animate-pulse rounded-full bg-[var(--color-line)]" aria-hidden="true" />
          </div>
        )}
      </div>
    </div>
  );
}
