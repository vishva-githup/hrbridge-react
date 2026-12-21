"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { UI_SPRING } from "@/lib/motion";
import { useEffect, useRef, useState } from "react";

import { api, type Resume } from "@/lib/api";
import { beaconEvent } from "@/lib/api-storage";

export type ExportKind = "docx" | "pdf" | "markdown";

const KIND_LABEL: Record<ExportKind, string> = {
  docx: "Word (.docx)",
  pdf: "PDF (print)",
  markdown: "Markdown (.md)",
};

const LAST_KEY = "hrbridge.last_export";
const FIRST_EXPORT_KEY = "hrbridge.first_export_done";

function rememberKind(kind: ExportKind) {
  try {
    localStorage.setItem(LAST_KEY, kind);
  } catch {
    /* private mode: default back to Word next visit */
  }
}

function lastKind(): ExportKind {
  try {
    const saved = localStorage.getItem(LAST_KEY);
    if (saved === "pdf" || saved === "markdown" || saved === "docx") return saved;
  } catch {
    /* ignore */
  }
  return "docx";
}

/**
 * One Download button for every export format. Main click repeats the last
 * format used (Word the first time); the chevron lists Word / PDF /
 * Markdown. Saving, sharing and backups live elsewhere on purpose — this
 * menu is exports only, so it never makes the user guess.
 */
export function DownloadMenu({
  resume,
  formatId,
  themeId,
  jd = "",
  targetPages = null,
  pageSize = "A4",
  hiddenSections = [],
  sectionOrder = [],
  onError,
  disabledReason,
  onExported,
}: {
  resume: Resume | null;
  formatId: string;
  themeId: string;
  jd?: string;
  targetPages?: number | null;
  pageSize?: string;
  hiddenSections?: string[];
  sectionOrder?: string[];
  onError: (message: string) => void;
  disabledReason?: string;
  onExported?: (kind: ExportKind) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<ExportKind>("docx");
  const [doneNote, setDoneNote] = useState<string | null>(null);
  const chevronRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLButtonElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  // House spring lives in lib/motion so every surface settles the same way.

  // The remembered format is read on the next frame, not during render —
  // localStorage isn't available while the server renders this tree.
  useEffect(() => {
    const id = requestAnimationFrame(() => setKind(lastKind()));
    return () => cancelAnimationFrame(id);
  }, []);

  // The confirmation toast dismisses itself — certainty, not clutter.
  useEffect(() => {
    if (!doneNote) return;
    const id = setTimeout(() => setDoneNote(null), 6000);
    return () => clearTimeout(id);
  }, [doneNote]);

  // Click-outside closes; Escape closes and returns focus to the chevron.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open ]);

  const downloadFile = (url: string, filename: string) => {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  };
  const stem = (resume?.name || "resume").replace(/\s+/g, "_").toLowerCase();

  const run = async (next: ExportKind) => {
    if (!resume || busy) return;
    setOpen(false);
    setKind(next);
    rememberKind(next);
    if (next === "pdf") {
      beaconEvent("export_print");
      window.print();
      // window.print() blocks until the dialog closes in Chrome, so the
      // confirmation lands right after: PDF never silently "did nothing".
      setDoneNote("Print dialog closed. Choose “Save as PDF” there to keep the file.");
      onExported?.("pdf");
      requestAnimationFrame(() => mainRef.current?.focus());
      return;
    }
    setBusy(true);
    try {
      if (next === "markdown") {
        const out = await api.exportMarkdown(resume, hiddenSections, sectionOrder);
        const url = URL.createObjectURL(new Blob([out.markdown], { type: "text/markdown" }));
        downloadFile(url, `${stem}.md`);
      } else {
        const blob = await api.exportDocx(resume, formatId, themeId, targetPages, jd, null, pageSize, hiddenSections, sectionOrder);
        downloadFile(URL.createObjectURL(blob), `${stem}_${formatId}.docx`);
      }
      // Confirm the handoff: every export says where the file went, and the
      // very first one names the milestone — a finished, tailored resume.
      // Local-only flag, once per device; certainty afterwards, never noise.
      let first = false;
      try {
        first = localStorage.getItem(FIRST_EXPORT_KEY) !== "1";
        if (first) localStorage.setItem(FIRST_EXPORT_KEY, "1");
      } catch {
        /* private mode: every export reads like the first */
        first = true;
      }
      setDoneNote(
        first
          ? `First one out the door. ${KIND_LABEL[next]} saved to your downloads. Good luck in there.`
          : `${KIND_LABEL[next]} saved to your downloads.`,
      );
      onExported?.(next);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Export failed. Please try again in a moment.");
    } finally {
      setBusy(false);
      // Menu selection unmounts the focused item; land focus back on the
      // main Download button instead of dropping it on <body>.
      requestAnimationFrame(() => mainRef.current?.focus());
    }
  };

  const onMenuKeys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setOpen(false);
      chevronRef.current?.focus();
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const items = Array.from(
        wrapRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [],
      );
      if (items.length === 0) return;
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = e.key === "ArrowDown" ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
      items[next].focus();
    }
  };

  const disabled = !resume || busy;
  const title = !resume ? (disabledReason ?? "Add your details first. There is nothing to download yet.") : undefined;

  return (
    <div ref={wrapRef} className="relative inline-flex" onKeyDown={onMenuKeys}>
      <button
        ref={mainRef}
        type="button"
        onClick={() => void run(kind)}
        disabled={disabled}
        title={title}
        className="btn-primary px-5 py-2.5 text-sm disabled:opacity-50"
        style={{ borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
      >
        {busy ? "Exporting…" : `Download ${KIND_LABEL[kind]}`}
      </button>
      <button
        ref={chevronRef}
        type="button"
        onClick={() => {
          setOpen((v) => {
            const opening = !v;
            if (opening) {
              // Land keyboard focus on the first format so arrows work at once.
              requestAnimationFrame(() => {
                wrapRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')[0]?.focus();
              });
            }
            return opening;
          });
        }}
        disabled={disabled}
        title={title}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Choose download format"
        className="btn-primary px-3 py-2.5 text-sm disabled:opacity-50"
        style={{ borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderLeft: "1px solid rgb(255 255 255 / 0.35)" }}
      >
        <motion.span
          aria-hidden="true"
          className="inline-block"
          animate={{ rotate: open ? 180 : 0 }}
          transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
        >
          ▾
        </motion.span>
      </button>
      <AnimatePresence>
      {open ? (
        <motion.div
          role="menu"
          aria-label="Download format"
          className="absolute right-0 z-50 mt-2 w-56 origin-top-right p-2"
          style={{ top: "100%", background: "var(--color-card)", borderRadius: 16, boxShadow: "inset 0 0 0 1px rgb(30 41 59 / 0.1), 0 24px 48px -20px rgb(30 41 59 / 0.4)", transformOrigin: "top right" }}
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -6 }}
          animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -6 }}
          transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
        >
          {(Object.keys(KIND_LABEL) as ExportKind[]).map((k) => (
            <button
              key={k}
              type="button"
              role="menuitemradio"
              aria-checked={kind === k}
              onClick={() => void run(k)}
              className="menu-hover block w-full rounded px-3 py-2 text-left text-sm font-semibold"
            >
              {kind === k ? "✓ " : <span className="inline-block w-4" aria-hidden="true" />}{KIND_LABEL[k]}
            </button>
          ))}
          <p className="px-3 pt-1 pb-2 text-[11px] leading-snug text-[var(--color-muted)]">
            Main button repeats “{KIND_LABEL[kind]}” next time.
          </p>
        </motion.div>
      ) : null}
      </AnimatePresence>
      {/* Export confirmation: every download says where the file went; the
          first one names the milestone. Floats below the buttons so toolbar
          rows never shift, announces via live region, dismisses itself. */}
      <AnimatePresence>
        {doneNote ? (
          <motion.div
            key="export-done"
            role="status"
            className="absolute right-0 z-50 mt-2 w-64 origin-top-right rounded-2xl border border-[var(--color-line)] bg-white p-3 text-xs leading-relaxed shadow-xl"
            style={{ top: "100%", transformOrigin: "top right" }}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -6 }}
            transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
          >
            <span aria-hidden="true">✓ </span>{doneNote}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
