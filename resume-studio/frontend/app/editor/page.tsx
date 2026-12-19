"use client";

import Link from "next/link";
import { useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  api,
  blankResume,
  KNOWN_NETWORKS,
  listVersions,
  loadLocal,
  markMilestone,
  newLocalId,
  normalizeResume,
  nowIso,
  profileUrl,
  rememberResume,
  saveLocal,
  saveToLibrary,
  setEditorDocumentId,
  SECTION_LABELS,
  snapshotVersion,
  todayLabel,
  type ATSScore,
  type ClarityResponse,
  type FitPlanSummary,
  type FormatInfo,
  type PageSizeInfo,
  type RenderResponse,
  type Resume,
  type ResumeVersion,
  type RewriteResponse,
  type TailorApplyResponse,
  type ThemeInfo,
} from "@/lib/api";
import { resumeFingerprint } from "@/lib/sample";
import { Icon } from "@/components/Icon";
import { DownloadMenu } from "@/components/DownloadMenu";
import { AiCopilot } from "@/components/AiCopilot";
import { AuthGateFallback, useRequireAuth } from "@/components/RequireAuth";
import { ShareRow } from "@/components/ShareRow";
import { usePreviewEditing, applyFieldEdit, isRichField } from "@/components/usePreviewEditing";
import { FormatSwatches } from "@/components/FormatSwatches";

const HIDEABLE_SECTIONS = [
  "summary", "skills", "experience", "projects", "education",
  "certs", "courses", "publications", "awards", "languages", "scholar",
];

function useDebounced<T>(value: T, delay: number): T {
  const [current, setCurrent] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setCurrent(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return current;
}

/** Human-readable failure copy. Raw status codes stay in the console via
 * the original error; the banner offers recovery instead of a dead end. */
function friendlyError(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : String(err ?? "");
  if (/500|failed to fetch|network|load failed/i.test(message)) {
    return "Something went wrong loading the preview. Check the backend is running, then retry.";
  }
  if (/tailor/i.test(fallback)) return "Tailoring could not finish. Check the job post, then try again.";
  if (/clarity/i.test(fallback)) return "The clarity check could not finish. Try again in a moment.";
  return fallback;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-[var(--color-muted)]">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

/** One document block: title, status, hint, body, and a section mini menu. */
type SectionKey = "contact" | "summary" | "skills" | "experience" | "education" | "projects" | "publications" | "more";
const DEFAULT_ORDER: SectionKey[] = ["contact", "summary", "skills", "experience", "education", "projects", "publications", "more"];

/** Backend section keys (as rendered in the sheet's data-section anchors)
 * mapped onto the editor's eight sections. Scholar has no editor section
 * and gets no menu. */
const BACKEND_TO_EDITOR: Record<string, SectionKey> = {
  summary: "summary",
  skills: "skills",
  experience: "experience",
  experience_federal: "experience",
  education: "education",
  projects: "projects",
  publications: "publications",
  certs: "more",
  courses: "more",
  awards: "more",
  languages: "more",
  contact: "contact",
};

/** The ⋮ mini menu pinned next to one rendered section on the sheet.
 * Reorder, hide, ask, and add live here now that the form cards are gone. */
function SheetSectionMenu({
  sectionKey, title, top, visible, open, onToggle, onClose,
  canUp, canDown, onMoveUp, onMoveDown,
  hideable, hidden = false, onHide, onShow = () => {}, onAsk,
  actions,
}: {
  sectionKey: SectionKey;
  title: string;
  top: number;
  visible: boolean;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  canUp: boolean;
  canDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  hideable: boolean;
  hidden?: boolean;
  onHide: () => void;
  onShow?: () => void;
  onAsk: () => void;
  actions: { label: string; run: () => void }[];
}) {
  const items: { label: string; run: () => void; disabled?: boolean }[] = [
    { label: "Move up", run: onMoveUp, disabled: !canUp },
    { label: "Move down", run: onMoveDown, disabled: !canDown },
    hideable ? (hidden ? { label: "Show section", run: onShow } : { label: "Hide section", run: onHide }) : null,
    { label: `Ask AI about ${title}`, run: onAsk },
    ...actions.map((a) => ({ ...a, disabled: false as const })),
  ].filter(Boolean) as { label: string; run: () => void; disabled?: boolean }[];
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeAndRefocus = () => {
    onClose();
    triggerRef.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!open) return;
    const first = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])');
    first?.focus({ preventScroll: true });
  }, [open]);
  const onMenuKeys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeAndRefocus();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const nodes = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? []);
    if (nodes.length === 0) return;
    const at = nodes.indexOf(document.activeElement as HTMLElement);
    let next: HTMLElement;
    if (e.key === "Home") next = nodes[0];
    else if (e.key === "End") next = nodes[nodes.length - 1];
    else if (e.key === "ArrowDown") next = nodes[(at + 1) % nodes.length];
    else next = nodes[(at - 1 + nodes.length) % nodes.length];
    next.focus();
  };
  return (
    <div data-sheet-menu data-key={sectionKey} className="absolute right-2 z-20 no-print" style={{ top: top + 8 }}>
      <button
        ref={triggerRef}
        type="button"
        onClick={onToggle}
        onKeyDown={(e) => { if (e.key === "Escape") closeAndRefocus(); }}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Options for ${title} section`}
        title={`Options for ${title}`}
        className={`flex h-11 w-11 items-center justify-center rounded-full border border-[var(--color-line)] bg-white text-lg font-bold shadow-md transition-opacity ${visible || open ? "opacity-100" : "opacity-70 hover:opacity-100 focus-visible:opacity-100"}`}
      >
        <span aria-hidden="true">⋮</span>
      </button>
      {open ? (
        <div
          ref={menuRef}
          role="menu"
          tabIndex={-1}
          aria-label={`${title} options`}
          onKeyDown={onMenuKeys}
          className="sheet-menu-pop absolute right-0 top-full z-30 mt-1 w-60 p-1"
          style={{ background: "var(--color-card)", borderRadius: 6, boxShadow: "inset 0 0 0 1px rgb(30 41 59 / 0.1), 0 24px 48px -20px rgb(30 41 59 / 0.4)" }}
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => { item.run(); closeAndRefocus(); }}
              className="menu-hover block min-h-[44px] w-full px-3 py-2 text-left text-sm font-semibold disabled:opacity-50"
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

type DroppedEntry = { section?: string; label?: string; reason?: string; score?: number; chars?: number };

function OverflowPanel({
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
}

const inputCls = "field-input";

type EditorUiPrefs = { formatId?: string; themeId?: string; targetPages?: number | null; pageSize?: string; hiddenSections?: string[] };

function readEditorUi(): EditorUiPrefs {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem("hrbridge.editor_ui");
    const parsed = raw ? (JSON.parse(raw) as EditorUiPrefs) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export default function EditorPage() {
  const [initial] = useState(() => (typeof window === "undefined" ? null : loadLocal()));
  const [resume, setResume] = useState<Resume | null>(() =>
    initial?.resume ? normalizeResume(initial.resume) : blankResume(),
  );
  const [jd, setJd] = useState(initial?.jd ?? "");
  const [company, setCompany] = useState(initial?.company ?? "");
  const [role, setRole] = useState(initial?.role ?? "");
  const [formats, setFormats] = useState<FormatInfo[]>([]);
  const [themes, setThemes] = useState<ThemeInfo[]>([]);
  const [formatId, setFormatId] = useState(() => readEditorUi().formatId || "bridge");
  const [themeId, setThemeId] = useState(() => readEditorUi().themeId || "hrbridge");
  const [targetPages, setTargetPages] = useState<number | null>(() => {
    const v = readEditorUi().targetPages;
    return v === null ? null : typeof v === "number" ? v : 1;
  });
  const [pageSize, setPageSize] = useState(() => readEditorUi().pageSize || "A4");
  const [pageSizes, setPageSizes] = useState<PageSizeInfo[]>([]);
  const [hiddenSections, setHiddenSections] = useState<string[]>(() => {
    const v = readEditorUi().hiddenSections;
    return Array.isArray(v) ? v.filter((s) => typeof s === "string") : [];
  });
  const [rendered, setRendered] = useState<RenderResponse | null>(null);
  // Sheet editing state: which rendered field is being typed in (drives the
  // contextual assist panel), and which section mini menus are placed.
  const [editingPath, setEditingPath] = useState<string | null>(null);
  const [hoverSection, setHoverSection] = useState<SectionKey | null>(null);
  const [menuAnchors, setMenuAnchors] = useState<{ key: SectionKey; top: number }[]>([]);
  const [showLinks, setShowLinks] = useState(false);
  const [fmtBar, setFmtBar] = useState<{ top: number; left: number; path: string; text: string; multi?: boolean; caret?: boolean } | null>(null);
  const [askPanel, setAskPanel] = useState<{ top: number; left: number; path: string; text: string; task: string | null } | null>(null);
  const [clarityPanel, setClarityPanel] = useState<{ top: number; left: number } | null>(null);
  const [clarityBusy, setClarityBusy] = useState(false);
  const [showTailor, setShowTailor] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [showIdentity, setShowIdentity] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [undoToast, setUndoToast] = useState<{ label: string; resume: Resume; tailor?: TailorApplyResponse | null } | null>(null);
  const [scoredForJd, setScoredForJd] = useState("");
  const [scoredForResume, setScoredForResume] = useState("");
  const editPathTokenRef = useRef(0);
  const editPathFromRef = useRef<string | null>(null);
  const [tailorReopen, setTailorReopen] = useState(false);
  const [clarityMiss, setClarityMiss] = useState<string | null>(null);
  const [libraryDocId, setLibraryDocId] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    try {
      return window.localStorage.getItem("hrbridge.editor_library_id") || "";
    } catch {
      return "";
    }
  });
  const {
    previewRef, editingRef, endPreviewEdit, readPendingEdit, peekPendingEdit, onPreviewMouseDown, onPreviewDoubleClick, onPreviewKeyDown, onPreviewPaste, onPreviewBlur, onPreviewFocus,
  } = usePreviewEditing({ setResume, previewActive: true, hasHtml: true, onEditStart: (path) => setEditingPath(path) });
  const [score, setScore] = useState<ATSScore | null>(null);
  const [scoreError, setScoreError] = useState<string | null>(null);
  const [metaTick, setMetaTick] = useState(0);
  const [rewrites, setRewrites] = useState<RewriteResponse | null>(null);
  const [dismissedRewrites, setDismissedRewrites] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [renderTick, setRenderTick] = useState(0);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [sharePassword, setSharePassword] = useState("");
  const [shareProtected, setShareProtected] = useState(false);
  // (Share-link invalidation effect lives below renderOrder: it depends on
  // design state declared there.)
  // Transient button confirmations: the Save button answers in place
  // ("Saved ✓") instead of failing silently.
  const [justSaved, setJustSaved] = useState(false);
  const [versions, setVersions] = useState<ResumeVersion[]>(() =>
    typeof window === "undefined" ? [] : listVersions(),
  );
  const [clarity, setClarity] = useState<ClarityResponse | null>(null);
  const [clarityError, setClarityError] = useState<string | null>(null);
  const [tailor, setTailor] = useState<TailorApplyResponse | null>(null);
  const [tailoring, setTailoring] = useState(false);
  const [versionLabel, setVersionLabel] = useState("");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  // Document order: every content block lives in one scrolling sheet and is
  // reordered from its own mini menu. Tools (clarity, tailor, ask)
  // stay fixed below the content. Order persists per browser.
  const [sectionOrder, setSectionOrder] = useState<SectionKey[]>(() => {
    if (typeof window === "undefined") return DEFAULT_ORDER;
    try {
      const raw = window.localStorage.getItem("hrbridge.editor_order");
      if (!raw) return DEFAULT_ORDER;
      const parsed = (JSON.parse(raw) as string[]).filter((k): k is SectionKey => (DEFAULT_ORDER as string[]).includes(k));
      if (parsed.length === 0) return DEFAULT_ORDER;
      return [...parsed, ...DEFAULT_ORDER.filter((k) => !parsed.includes(k))];
    } catch {
      return DEFAULT_ORDER;
    }
  });
  const [menuSection, setMenuSection] = useState<string | null>(null);
  // Reorder the preview only when the user actually moved something: the
  // default order defers to the format so custom designs never shift.
  // Memoized: a fresh array identity every render would refire the render
  // effect into a request loop.
  const renderOrder = useMemo(
    () => (sectionOrder.some((k, i) => k !== DEFAULT_ORDER[i]) || sectionOrder.length !== DEFAULT_ORDER.length ? [...sectionOrder] : []),
    [sectionOrder],
  );
  // A share link snapshots resume + design at creation. Any later content
  // or design edit makes the presented "Share link ready" row stale.
  useEffect(() => {
    const id = requestAnimationFrame(() => { setShareUrl(null); setShareProtected(false); });
    return () => cancelAnimationFrame(id);
  }, [resume, formatId, themeId, pageSize, targetPages, hiddenSections, renderOrder]);
  const [showBlueprint, setShowBlueprint] = useState(() => {
    if (typeof window === "undefined") return true;
    try {
      const raw = window.localStorage.getItem("hrbridge.editor_blueprint");
      return raw === null ? false : raw === "on";
    } catch {
      return true;
    }
  });
  const [showFormats, setShowFormats] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const reduceMotion = useReducedMotion();
  const fileRef = useRef<HTMLInputElement>(null);
  const selectionFreshRef = useRef(0);
  const caretShownRef = useRef(0);
  const pendingRenderRef = useRef<RenderResponse | null>(null);
  const structuralPendingRef = useRef(false);
  // Subset of More keys hidden individually before a group hide, restored
  // verbatim on group show instead of silently unhiding everything.
  const moreRestoreRef = useRef<string[] | null>(null);
  const loaded = useRef(false);
  const formatIdRef = useRef(formatId);
  const themeIdRef = useRef(themeId);
  const [mounted, setMounted] = useState(false);
  const authed = useRequireAuth();

  // Initial load: formats/themes/recommendation. Resume itself comes from
  // the lazy useState initializer above, so no cascading setState here.
  useEffect(() => {
    if (!authed) return;
    const local = initial;
    loaded.current = true;
    let active = true;
    void (async () => {
      try {
        const [f, t, p] = await Promise.all([api.formats(), api.themes(), api.pageSizes()]);
        if (!active) return;
        setFormats(f.formats);
        setThemes(t.themes);
        setPageSizes(p.page_sizes);
        if (local?.resume) {
          try {
            const rec = await api.recommend(local.resume, local.jd, local.company || undefined, local.role || undefined);
            if (!active) return;
            // Only steer untouched defaults: a persisted/explicit choice
            // must survive reload instead of being replaced every visit.
            if (formatIdRef.current === "bridge") setFormatId(rec.format_id);
            if (themeIdRef.current === "hrbridge") setThemeId(rec.theme_id);
          } catch {
            /* recommendation is a nice-to-have */
          }
        }
      } catch (err: unknown) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load formats");
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial is a mount-once snapshot; metaTick is the explicit retry signal
  }, [authed, metaTick]);

  // No local work yet: stay and explain instead of bouncing to upload.
  // The identity strip and this notice give the fresh-browser user a path.

  // Mount gate: resume/JD come from localStorage, which the server never
  // sees — first paint must match the prerender exactly, then hydrate.
  // (rAF, not sync setState: the lint rule bans setState in effect bodies.)
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  // Persist document order + blueprint preference per browser.
  useEffect(() => {
    try {
      window.localStorage.setItem("hrbridge.editor_order", JSON.stringify(sectionOrder));
      window.localStorage.setItem("hrbridge.editor_blueprint", showBlueprint ? "on" : "off");
    } catch {
      /* private mode: preferences just don't stick */
    }
  }, [sectionOrder, showBlueprint]);

  // Persist design + fit choices with the draft, so a reload keeps the
  // format, theme, page size/budget, and hidden sections the user set.
  useEffect(() => {
    formatIdRef.current = formatId;
    themeIdRef.current = themeId;
    try {
      window.localStorage.setItem("hrbridge.editor_ui", JSON.stringify({ formatId, themeId, targetPages, pageSize, hiddenSections } satisfies EditorUiPrefs));
    } catch {
      /* private mode: preferences just don't stick */
    }
  }, [formatId, themeId, targetPages, pageSize, hiddenSections]);

  // Deep links from the fix list land on the sheet via data-section
  // markers. #review opens the review dialog instead of scrolling.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const hash = window.location.hash.replace("#", "");
    if (!hash) return;
    if (hash === "review") {
      const id = requestAnimationFrame(() => setShowReview(true));
      return () => cancelAnimationFrame(id);
    }
    let attempts = 0;
    const id = window.setInterval(() => {
      attempts += 1;
      let node: HTMLElement | null = null;
      if (hash.startsWith("eg-")) {
        const editorKey = hash.slice(3);
        const backendKeys = Object.keys(BACKEND_TO_EDITOR).filter((k) => BACKEND_TO_EDITOR[k] === editorKey);
        const sel = backendKeys.map((k) => `[data-section="${k}"]`).join(",");
        node = (previewRef.current?.querySelector(sel) ?? document.querySelector(sel)) as HTMLElement | null;
      } else {
        node = document.getElementById(hash);
      }
      if (node) {
        window.clearInterval(id);
        node.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
        if (!node.hasAttribute("tabindex")) node.setAttribute("tabindex", "-1");
        node.focus({ preventScroll: true });
      } else if (attempts > 25) {
        window.clearInterval(id);
        // The section renders nothing while empty (or hidden): land on the
        // sheet instead of the page top. The sections bar above it holds the
        // matching toggle and add button.
        previewRef.current?.scrollIntoView({ block: "start" });
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [previewRef, reduceMotion]);

  // Mini-menu anchors: one ⋮ per rendered section, positioned from the
  // backend's data-section markers. First node wins when a layout repeats
  // a key (sidebar rails mirror the main column). These effects sit above
  // every early return: hooks must run unconditionally.
  useEffect(() => {
    const update = () => {
      const root = previewRef.current;
      if (!root) {
        setMenuAnchors([]);
        return;
      }
      const seen = new Set<string>();
      const out: { key: SectionKey; top: number }[] = [];
      root.querySelectorAll("[data-section]").forEach((node) => {
        const backend = (node as HTMLElement).dataset.section || "";
        const ek = BACKEND_TO_EDITOR[backend];
        if (!ek || seen.has(ek)) return;
        seen.add(ek);
        out.push({ key: ek, top: (node as HTMLElement).offsetTop });
      });
      // Bail out when nothing moved: the menus themselves live inside the
      // observed root, so an unconditional set would loop forever.
      setMenuAnchors((prev) => (
        prev.length === out.length && prev.every((a, i) => a.key === out[i].key && a.top === out[i].top) ? prev : out
      ));
    };
    const id = requestAnimationFrame(update);
    window.addEventListener("resize", update);
    // Typing wraps lines and moves every section below the caret: observe
    // the sheet's own resizes/mutations so anchors never go stale mid-edit.
    const observedRoot = previewRef.current;
    const ro = typeof ResizeObserver !== "undefined" && observedRoot ? new ResizeObserver(() => update()) : null;
    if (ro && observedRoot) ro.observe(observedRoot);
    const mo = typeof MutationObserver !== "undefined" && observedRoot
      ? new MutationObserver(() => update())
      : null;
    if (mo && observedRoot) mo.observe(observedRoot, { childList: true, subtree: true, characterData: true });
    try {
      const fonts = (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts;
      fonts?.ready.then(update).catch(() => undefined);
    } catch {
      /* layout still settles on render + resize */
    }
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("resize", update);
      ro?.disconnect();
      mo?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- previewRef is a stable ref object
  }, [rendered?.html]);

  // Dismiss an open sheet menu on outside tap; the ⋮ button itself carries
  // the marker so toggling never instantly closes.
  useEffect(() => {
    if (!menuSection || menuSection.startsWith("eg-")) return;
    const onPointer = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest?.("[data-sheet-menu]")) setMenuSection(null);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [menuSection]);

  // Dialogs and floating panels: Escape closes, Tab stays inside modal
  // dialogs, focus lands inside on open and returns on close. The scrim
  // close button is skipped so focus starts on real content.
  const anyModal = showFormats || showHistory || showLinks || showTailor || showReview;
  const anyFloating = Boolean(askPanel || clarityPanel);
  useEffect(() => {
    if (!anyModal && !anyFloating) return;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusables = (root: HTMLElement): HTMLElement[] => Array.from(
      root.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'),
    ).filter((el) => !el.className.includes("absolute") && el.getClientRects().length > 0);
    const raf = requestAnimationFrame(() => {
      const root = document.querySelector<HTMLElement>('[role="dialog"]');
      if (!root) return;
      if (root.getAttribute("aria-modal") === "true") {
        const items = focusables(root);
        // Land on meaningful content first (a field), not the header Done
        // button that happens to be first in DOM order.
        const preferred =
          items.find((el) => ["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName)) ??
          items.find((el) => !/^(done|close)$/i.test((el.textContent ?? "").trim())) ??
          items[0];
        preferred?.focus({ preventScroll: true });
      } else {
        root.focus({ preventScroll: true });
      }
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (showTailor) setShowTailor(false);
        else if (showReview) setShowReview(false);
        else if (showFormats) setShowFormats(false);
        else if (showLinks) setShowLinks(false);
        else if (showHistory) setShowHistory(false);
        else if (askPanel) setAskPanel(null);
        else if (clarityPanel) setClarityPanel(null);
        return;
      }
      if (e.key !== "Tab" || !anyModal) return;
      const root = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
      if (!root) return;
      const items = focusables(root);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey, true);
      try {
        trigger?.focus({ preventScroll: true });
      } catch {
        /* trigger may be gone; body focus is fine */
      }
    };
  }, [anyModal, anyFloating, showFormats, showHistory, showLinks, showTailor, showReview, askPanel, clarityPanel]);

  // Notices explain themselves away.
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(id);
  }, [notice]);

  // In-flight sheet typing lives in the DOM until commit. Flush it into
  // state when the tab hides; on unload, write the folded resume to local
  // storage SYNCHRONOUSLY (a state update alone races the browser teardown
  // and the just-typed text was lost on refresh/close).
  useEffect(() => {
    const flushHide = () => {
      if (document.visibilityState === "hidden") endPreviewEdit(true);
    };
    const flushUnload = () => {
      const pending = readPendingEdit();
      if (pending && resume) {
        const folded = applyFieldEdit(resume, pending.path, pending.value);
        if (folded) saveLocal(folded, jd, company, role);
        return;
      }
      endPreviewEdit(true);
    };
    document.addEventListener("visibilitychange", flushHide);
    window.addEventListener("beforeunload", flushUnload);
    window.addEventListener("pagehide", flushUnload);
    return () => {
      document.removeEventListener("visibilitychange", flushHide);
      window.removeEventListener("beforeunload", flushUnload);
      window.removeEventListener("pagehide", flushUnload);
    };
  }, [resume, jd, company, role, endPreviewEdit, readPendingEdit]);

  // Ctrl/Cmd+Z undoes the last toast-backed change when not mid-edit.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Native undo wins inside real form controls and dialogs: hijacking
      // Ctrl+Z there would restore a resume snapshot instead of the text
      // the user just typed in the JD box or a link field.
      const target = e.target as HTMLElement | null;
      const inFormControl = Boolean(target?.closest?.("input, textarea, select, [role='dialog']"));
      if (!inFormControl && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && undoToast && !editingRef.current && !e.shiftKey) {
        e.preventDefault();
        setResume(undoToast.resume);
        if (undoToast.tailor !== undefined) setTailor(undoToast.tailor);
        setUndoToast(null);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [undoToast, editingRef]);

  // Word-style mini toolbar: follows the text selection on the sheet. Every
  // data-rf field is formattable except section headings, name included.
  // Multi-field selections still show section actions plus Ask AI. Plain
  // mouseup keeps it cheap; no observers.
  useEffect(() => {
    const atNode = (n: Node | null): HTMLElement | null => {
      const el = n instanceof Element ? n : n?.parentElement ?? null;
      return (el?.closest?.("[data-rf]") as HTMLElement | null) ?? null;
    };
    const update = (viaMouse = false) => {
      const root = previewRef.current;
      const sel = typeof window === "undefined" ? null : window.getSelection();
      if (!root || !sel || sel.rangeCount === 0) {
        setFmtBar(null);
        return;
      }
      const a = atNode(sel.anchorNode);
      if (!a || !root.contains(a)) {
        setFmtBar(null);
        return;
      }
      const pathA = a.getAttribute("data-rf") || "";
      if (!pathA) {
        setFmtBar(null);
        return;
      }
      // Caret click (no selection): offer field-scoped actions for the
      // field under the caret. Keyboard/selectionchange updates stay
      // quiet so typing never pops the bar up.
      if (sel.isCollapsed) {
        if (!viaMouse) {
          // The selectionchange echoing our own caret click must not hide
          // the bar it just summoned.
          if (Date.now() - caretShownRef.current < 400) return;
          setFmtBar(null);
          return;
        }
        try {
          if (document.querySelector('[role="dialog"]')) {
            setFmtBar(null);
            return;
          }
        } catch {
          /* DOM probe is advisory */
        }
        let caretRect: DOMRect;
        try {
          caretRect = sel.getRangeAt(0).getBoundingClientRect();
        } catch {
          setFmtBar(null);
          return;
        }
        // An empty field gives a 0x0 caret rect; anchor to the field box,
        // falling back to its parent for empty inline spans (blank titles).
        if (caretRect.width === 0 && caretRect.height === 0) {
          const fieldRect = a.getBoundingClientRect();
          const anchorRect = fieldRect.width > 0 || fieldRect.height > 0 ? fieldRect : (a.parentElement?.getBoundingClientRect() ?? fieldRect);
          if (anchorRect.width === 0 && anchorRect.height === 0) {
            setFmtBar(null);
            return;
          }
          caretRect = new DOMRect(anchorRect.x, anchorRect.y, Math.min(anchorRect.width, 1), anchorRect.height || 1);
        }
        selectionFreshRef.current = Date.now();
        caretShownRef.current = Date.now();
        const cTop = caretRect.top < 112 ? caretRect.bottom + 8 : Math.max(8, caretRect.top - 60);
        const cLeft = Math.max(8, Math.min(caretRect.left + caretRect.width / 2 - 140, window.innerWidth - 280));
        const fieldText = (a.innerText || "").slice(0, 1200);
        setFmtBar((cur) => (cur && cur.path === pathA && cur.caret && Math.abs(cur.top - cTop) < 24 ? cur : { top: cTop, left: cLeft, path: pathA, text: fieldText, caret: true }));
        return;
      }
      const f = atNode(sel.focusNode);
      if (!f || !root.contains(f)) {
        setFmtBar(null);
        return;
      }
      const pathF = f.getAttribute("data-rf") || "";
      if (!pathF) {
        setFmtBar(null);
        return;
      }
      const multi = a !== f;
      const path = pathA;
      let rect: DOMRect;
      try {
        rect = sel.getRangeAt(0).getBoundingClientRect();
      } catch {
        setFmtBar(null);
        return;
      }
      if (rect.width === 0 && rect.height === 0) {
        setFmtBar(null);
        return;
      }
      const text = (sel.toString() || "").slice(0, 1200);
      selectionFreshRef.current = Date.now();
      // A modal flow owns the pointer: never resurrect the toolbar under
      // an open dialog (scrolling the Ask panel would otherwise pop the
      // toolbar back and steal the click in a reposition loop).
      try {
        if (document.querySelector('[role="dialog"]')) {
          setFmtBar(null);
          return;
        }
      } catch {
        /* DOM probe is advisory */
      }
      const top = rect.top < 112 ? rect.bottom + 8 : Math.max(8, rect.top - 60);
      const left = Math.max(8, Math.min(rect.left + rect.width / 2 - 140, window.innerWidth - 280));
      setFmtBar((cur) => (cur && cur.path === path && cur.text === text && Math.abs(cur.top - top) < 24 ? cur : { top, left, path, text, multi }));
    };
    const onSelChange = () => update(false);
    const onMouseUp = () => update(true);
    const onScroll = () => update(false);
    const onResize = () => update(false);
    document.addEventListener("selectionchange", onSelChange);
    document.addEventListener("mouseup", onMouseUp);
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("selectionchange", onSelChange);
      document.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- previewRef is a stable ref object
  }, []);

  const moveSection = (key: SectionKey, dir: -1 | 1) => {
    endPreviewEdit(true);
    setSectionOrder((order) => {
      const at = order.indexOf(key);
      const to = at + dir;
      if (at < 0 || to < 0 || to >= order.length) return order;
      const next = [...order];
      [next[at], next[to]] = [next[to], next[at]];
      return next;
    });
    setMenuSection(null);
    window.setTimeout(() => flashSectionNode(key), 80);
    setNotice(`${key === "more" ? "More" : key.charAt(0).toUpperCase() + key.slice(1)} moved ${dir < 0 ? "up" : "down"}.`);
  };

  const HIDE_KEYS: Record<SectionKey, string[]> = {
    contact: [], summary: ["summary"], skills: ["skills"], experience: ["experience"],
    education: ["education"], projects: ["projects"], publications: ["publications"],
    more: ["certs", "courses", "awards", "languages"],
  };

  const debouncedResume = useDebounced(resume, 600);
  const debouncedJd = useDebounced(jd, 800);
  const debouncedRole = useDebounced(role, 600);

  // Clarity is on demand from the toolbar into a floating panel. No auto
  // run, so the sheet stays quiet until asked. Clamped into the viewport
  // so the flags never land below the fold.
  const runClarity = () => {
    if (!resume || clarityBusy) return;
    const current = foldPending() ?? resume;
    const rawTop = (fmtBar?.top ?? 120) + 56;
    const top = Math.max(8, Math.min(rawTop, Math.max(8, window.innerHeight - 320)));
    const left = Math.max(8, Math.min(fmtBar?.left ?? 16, Math.max(8, window.innerWidth - 376)));
    setClarityBusy(true);
    setClarityError(null);
    setClarityPanel({ top, left });
    void api
      .clarity(current)
      .then((result) => setClarity(result))
      .catch((err: unknown) => {
        setClarity(null);
        setClarityError(friendlyError(err, "Clarity check failed"));
        setError(friendlyError(err, "Clarity check failed"));
      })
      .finally(() => setClarityBusy(false));
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      /* panel owns the pointer now */
    }
    setFmtBar(null);
  };

  // Autosave — the editor never loses work, even offline. Every typed
  // value is also remembered for dropdown suggestions on new resumes.
  useEffect(() => {
    if (!loaded.current || !resume) return;
    const savedRes = saveLocal(resume, jd, company, role);
    if (!savedRes.ok) {
      const message = savedRes.error ?? "Autosave failed on this device. Export a JSON backup from Review before closing.";
      requestAnimationFrame(() => setError(message));
    }
    rememberResume(resume);
    markMilestone("edited", resumeFingerprint(resume));
    setSavedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
  }, [resume, jd, company, role]);

  // Live preview: debounced render, always full (null budget) so every line
  // is present while the user edits in place, and field paths line up with
  // the resume exactly. The preview updates in the async callback below,
  // never sync here.
  useEffect(() => {
    if (!authed || !resume || formats.length === 0) return;
    let active = true;
    void api
      .render(resume, formatId, themeId, null, jd, null, pageSize, hiddenSections, renderOrder)
      .then((result) => {
        if (!active) return;
        // A fresh render replaces the preview DOM. If the user is
        // mid-keystroke, defer this render instead of wiping their edit —
        // their commit or cancel fires a newer render with the final state.
        // Toolbar selections are short-lived and re-created on the fresh
        // DOM by the next selection event; blocking renders on them would
        // stall structural updates (numbered toggle, adds, hides) whenever
        // a selection lingers, so renders always win here.
        if (editingRef.current) return;
        // A just-made word selection keeps its DOM for a beat so the
        // toolbar can act on it; the pending render applies itself once
        // the selection is no longer fresh (retrying while it is).
        if (Date.now() - selectionFreshRef.current < 1500) {
          pendingRenderRef.current = result;
          const applyPending = () => {
            if (!pendingRenderRef.current) return;
            if (Date.now() - selectionFreshRef.current >= 1400) {
              const pending = pendingRenderRef.current;
              pendingRenderRef.current = null;
              // No active-flag gate: in dev, StrictMode cleanup flips the
              // scheduling effect inactive while its timer is the one that
              // must land the latest pending render.
              setRendered(pending);
              structuralPendingRef.current = false;
              setError(null);
            } else {
              window.setTimeout(applyPending, 700);
            }
          };
          window.setTimeout(applyPending, 1600);
          return;
        }
        setRendered(result);
        structuralPendingRef.current = false;
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        structuralPendingRef.current = false;
        setError(friendlyError(err, "Preview failed"));
      });
    return () => {
      active = false;
    };
  }, [debouncedResume, formatId, themeId, renderOrder, pageSize, hiddenSections, debouncedJd, formats.length, authed, renderTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live ATS strip: re-score whenever the debounced resume or JD moves.
  // When the JD is empty there is nothing to score — the display layer
  // hides the strip instead of sync-clearing state here.
  useEffect(() => {
    if (!authed || !resume || !jd.trim()) return;
    let active = true;
    const jdAtFetch = jd;
    void api
      .score(resume, jd)
      .then((result) => {
        if (active) {
          setScore(result);
          setScoredForJd(jdAtFetch);
          setScoredForResume(resumeFingerprint(resume));
          setScoreError(null);
        }
      })
      .catch((err: unknown) => {
        // A swallowed failure left the chip on "Scoring…" forever. Surface it.
        if (active) setScoreError(friendlyError(err, "Scoring failed"));
      });
    return () => {
      active = false;
    };
  }, [debouncedResume, debouncedJd, authed, renderTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Inline AI: one batched rewrite call per debounced resume.
  useEffect(() => {
    if (!authed || !resume) return;
    let active = true;
    void api
      .rewrite(resume, role)
      .then((result) => {
        if (active) setRewrites(result);
      })
      .catch(() => {
        /* AI panel hides itself when unavailable */
      });
    return () => {
      active = false;
    };
  }, [debouncedResume, debouncedRole, authed]); // eslint-disable-line react-hooks/exhaustive-deps

  const rewriteByOriginal = useMemo(() => {
    const map = new Map<string, RewriteResponse["bullets"][number]>();
    for (const item of rewrites?.bullets ?? []) map.set(item.original, item);
    return map;
  }, [rewrites]);

  if (!resume) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="card h-24 animate-pulse" />
        <div className="card h-96 animate-pulse" />
      </div>
    );
  }

  const patch = (next: Partial<Resume>) => setResume((current) => (current ? { ...current, ...next } : current));

  /** Structural writes go through here: any half-typed field is folded in
   * first (read once, outside the updater so StrictMode stays pure), then
   * the change applies functionally on the latest state. Nothing typed is
   * ever silently dropped, whatever the click order was. */
  const structuralUpdate = (apply: (base: Resume) => Resume) => {
    structuralPendingRef.current = true;
    const pending = readPendingEdit();
    setResume((current) => {
      if (!current) return current;
      const base = pending ? (applyFieldEdit(current, pending.path, pending.value) ?? current) : current;
      return apply(base);
    });
    // Structural changes (add/remove/reorder) must paint now, not after
    // the typing debounce: bump the render tick so the effect refires
    // with the new state immediately instead of 600ms later.
    setRenderTick((t) => t + 1);
  };

  /** Fold a half-typed sheet field into state before a panel action, so
   * formatting the user just applied cannot vanish on the next render.
   * Returns the folded resume so callers can act on the CURRENT text instead
   * of the stale render closure snapshot. */
  const foldPending = (): Resume | null => {
    const pending = readPendingEdit();
    if (!pending) return resume;
    const folded = resume ? applyFieldEdit(resume, pending.path, pending.value) : null;
    if (folded && folded !== resume) setResume(folded);
    return folded ?? resume;
  };

  /** Remember the pre-change resume so destructive or AI-applied changes
   * can be undone from the toast (or Ctrl/Cmd+Z) without opening History.
   * The snapshot peeks (never consumes) any half-typed field, so undoing a
   * removal restores the text exactly as typed, folded pending included. */
  const pushUndo = (label: string, tailorSnapshot?: TailorApplyResponse | null) => {
    if (!resume) return;
    const pending = peekPendingEdit();
    const snapshot = pending ? (applyFieldEdit(resume, pending.path, pending.value) ?? resume) : resume;
    setUndoToast({ label, resume: snapshot, tailor: tailorSnapshot });
  };

  const undoLast = () => {
    if (!undoToast) return;
    setResume(undoToast.resume);
    if (undoToast.tailor !== undefined) setTailor(undoToast.tailor);
    setUndoToast(null);
  };

  /** Flash the actual section node (not the whole sheet) after a move. */
  const flashSectionNode = (key: SectionKey) => {
    const backendKeys = Object.keys(BACKEND_TO_EDITOR).filter((k) => BACKEND_TO_EDITOR[k] === key);
    const sel = backendKeys.map((k) => `[data-section="${k}"]`).join(",");
    const node = (sel ? previewRef.current?.querySelector(sel) : null) as HTMLElement | null;
    if (!node) return;
    node.classList.remove("flash-section");
    void node.offsetWidth;
    node.classList.add("flash-section");
    window.setTimeout(() => node.classList.remove("flash-section"), 1150);
  };


  const acceptVariant = (jobIndex: number, bulletIndex: number, style: string, text: string, original: string) => {
    // Detach the active sheet edit first (restoring its pre-edit text):
    // otherwise the next blur would commit the stale DOM back over the
    // accepted rewrite.
    endPreviewEdit(false);
    pushUndo("Rewrite undone");
    setResume((current) => {
      if (!current) return current;
      const experience = current.experience.map((job, ji) => {
        if (ji !== jobIndex) return job;
        const bullets = job.bullets.map((b, bi) => (bi === bulletIndex ? text : b));
        return { ...job, bullets };
      });
      return { ...current, experience };
    });
    setVersions(snapshotVersion(resume, `Before accepting a rewrite`));
    void api.feedback("rewrite_accepted", original.slice(0, 120)).catch(() => undefined);
    void api.feedback("rewrite_style", style).catch(() => undefined);
  };

  const dismissVariant = (original: string) => {
    // Dismiss keeps the user's own words: commit first, then record it —
    // and remember it, so the same suggestion does not reappear next click.
    endPreviewEdit(true);
    setDismissedRewrites((prev) => new Set(prev).add(original));
    void api.feedback("rewrite_rejected", original.slice(0, 120)).catch(() => undefined);
  };

  const askAbout = (title: string, text: string) => {
    // Fold first so the panel works on what is actually on the sheet now,
    // and position viewport-relative (the panel is position: fixed — adding
    // scrollY here parked it a full scroll-height below the fold).
    const folded = foldPending() ?? resume;
    const key = (Object.entries(SECTION_META).find(([, m]) => m.title === title)?.[0] ?? null) as SectionKey | null;
    const source = folded ?? resume;
    const excerptFrom = (r: Resume): string => {
      switch (key) {
        case "contact": return [r.name, r.email, r.phone, r.location].filter(Boolean).join(" · ");
        case "summary": return r.summary;
        case "skills": return r.skills.join(", ");
        case "experience": return r.experience.flatMap((j) => j.bullets).slice(0, 3).join(" ");
        case "education": return r.education.map((e) => `${e.degree} ${e.school}`).join("; ");
        case "projects": return r.projects.map((p) => `${p.name}: ${p.detail}`).join(" ");
        case "publications": return r.publications.map((p) => p.title).join("; ");
        case "more": return [...r.certifications, ...r.courses, ...r.awards, ...r.languages].join(", ");
        default: return text || "";
      }
    };
    const clean = ((source ? excerptFrom(source) : text) || "").slice(0, 1200);
    setMenuSection(null);
    setFmtBar(null);
    if (!clean.trim()) {
      setNotice("That section is empty. Add some text first, then Ask AI can work on it.");
      return;
    }
    const backendKeys = key ? Object.keys(BACKEND_TO_EDITOR).filter((k) => BACKEND_TO_EDITOR[k] === key) : [];
    const sel = backendKeys.map((k) => `[data-section="${k}"]`).join(",");
    const rect = sel ? (previewRef.current?.querySelector(sel) as HTMLElement | null)?.getBoundingClientRect() : undefined;
    const top = Math.max(8, Math.min(rect ? rect.top : 120, Math.max(8, window.innerHeight - 320)));
    const left = Math.max(8, Math.min(window.innerWidth - 360, window.innerWidth / 2 - 170));
    setAskPanel({ top, left, path: key ?? title, text: clean, task: null });
  };

  /** Ask AI about the current text selection, optionally with the task the
   * section calls for (strengthen a bullet, polish the summary). Opens a
   * floating panel near the selection with Keep, Edit and Discard. Clamped
   * into the viewport so the footer never lands below the fold. */
  const askAboutSelection = (task: string | null) => {
    foldPending();
    const text = (fmtBar?.text.trim() ?? "").slice(0, 1200);
    if (!text) {
      // An empty caret panel auto-ran nothing and offered no way to run:
      // say what is needed instead of opening a dead panel.
      setNotice("Type or select some text first. Ask AI works on the words you pick.");
      return;
    }
    const rawTop = (fmtBar?.top ?? 120) + 56;
    const top = Math.max(8, Math.min(rawTop, Math.max(8, window.innerHeight - 320)));
    const left = Math.max(8, Math.min(fmtBar?.left ?? 16, Math.max(8, window.innerWidth - 376)));
    const path = fmtBar?.path ?? "selection";
    setAskPanel({ top, left, path, text, task });
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      /* panel owns the pointer now */
    }
    setFmtBar(null);
  };

  const execFormatCommand = (command: "bold" | "italic" | "underline" | "removeFormat") => {
    // styleWithCSS off so the output is the backend's exact <b>/<i>/<u> set.
    // execCommand is deprecated and can fail silently; fall back to wrapping
    // the selection in the same sanitized tag so the click always does work.
    try {
      document.execCommand("styleWithCSS", false, "false");
      if (document.execCommand(command, false, undefined)) return;
    } catch {
      /* fall through to the manual wrap */
    }
    const tag = command === "bold" ? "b" : command === "italic" ? "i" : command === "underline" ? "u" : null;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
    try {
      const range = sel.getRangeAt(0);
      if (!tag) {
        // removeFormat fallback: replace the selection with its plain text
        // so Clear still does visible work when execCommand declines.
        const holder = document.createElement("div");
        holder.appendChild(range.extractContents());
        range.insertNode(document.createTextNode(holder.textContent ?? ""));
        return;
      }
      const el = document.createElement(tag);
      el.appendChild(range.extractContents());
      range.insertNode(el);
      sel.selectAllChildren(el);
    } catch {
      /* nested selection cannot wrap cleanly; leave text untouched */
    }
  };

  const onPhotoFile = (file: File | null) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) {
      setNotice("Photos must be JPG, PNG, or WebP.");
      return;
    }
    if (file.size > 4_000_000) {
      setNotice("That photo is over 4 MB. Choose a smaller file.");
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const side = Math.min(img.width, img.height);
        const S = 512;
        const canvas = document.createElement("canvas");
        canvas.width = S;
        canvas.height = S;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("no canvas");
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
        pushUndo("Photo change undone");
        patch({ photo: canvas.toDataURL("image/jpeg", 0.85) });
        setError(null);
        const hiddenByDesign = !activeFormat ? null : activeFormat.ats_safe ? "ats" : activeFormat.layout === "academic" ? "academic" : null;
        if (hiddenByDesign === "ats") {
          setNotice("Photo added, but this ATS-safe design hides photos. Open Change design and pick a sidebar or columns design to show it.");
        } else if (hiddenByDesign === "academic") {
          setNotice("Photo added, but academic designs omit photos by convention.");
        } else {
          setNotice("Photo added to your resume header.");
        }
      } catch {
        setNotice("That photo could not be read. Try a JPG or PNG.");
      } finally {
        URL.revokeObjectURL(url);
        if (photoInputRef.current) photoInputRef.current.value = "";
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setNotice("That photo could not be read. Try a JPG or PNG.");
      if (photoInputRef.current) photoInputRef.current.value = "";
    };
    img.src = url;
  };

  // Sheet structure controls: every ⋮ menu on the rendered resume funnels
  // through these. Mutations commit any half-typed field first so typing is
  // never silently discarded by a re-render.
  const hideSheetSection = (key: SectionKey) => {
    const keys = HIDE_KEYS[key];
    if (keys.length === 0) return;
    endPreviewEdit(true);
    if (key === "more") moreRestoreRef.current = hiddenSections.filter((k) => keys.includes(k));
    setHiddenSections((prev) => Array.from(new Set([...prev, ...keys])));
    setMenuSection(null);
    setNotice("Section hidden everywhere. Use Show in Sections to bring it back.");
  };

  /** Sections-bar toggle with More preservation: hiding the More group
   * remembers individually-hidden subsections; showing restores them. */
  const toggleSheetSection = (key: SectionKey) => {
    const keys = HIDE_KEYS[key];
    if (keys.length === 0) return;
    const allHidden = keys.every((k) => hiddenSections.includes(k));
    if (allHidden) {
      if (key === "more" && moreRestoreRef.current) {
        const restore = moreRestoreRef.current;
        moreRestoreRef.current = null;
        setHiddenSections((prev) => [...prev.filter((k) => !keys.includes(k)), ...restore]);
      } else {
        setHiddenSections((prev) => prev.filter((k) => !keys.includes(k)));
      }
    } else {
      if (key === "more") moreRestoreRef.current = hiddenSections.filter((k) => keys.includes(k));
      setHiddenSections((prev) => Array.from(new Set([...prev, ...keys])));
    }
  };

  const isSectionEmpty = (key: SectionKey): boolean => {
    if (!resume) return false;
    switch (key) {
      case "contact": return false;
      case "summary": return resume.summary.trim().length === 0;
      case "skills": return resume.skills.length === 0;
      case "experience": return resume.experience.length === 0;
      case "education": return resume.education.length === 0;
      case "projects": return resume.projects.length === 0;
      case "publications": return resume.publications.length === 0;
      case "more": return resume.certifications.length + resume.courses.length + resume.awards.length + resume.languages.length === 0;
    }
  };

  const addSummaryStarter = () => {
    structuralUpdate((base) => ({ ...base, summary: "Title with years in field. Skilled in two things the job asks for." }));
    setNotice("Starter added. Replace it with your own two lines before exporting.");
    editPath("summary", true);
  };

  const showSheetSection = (key: SectionKey) => {
    const keys = HIDE_KEYS[key];
    if (key === "more" && moreRestoreRef.current && keys.every((k) => hiddenSections.includes(k))) {
      const restore = moreRestoreRef.current;
      moreRestoreRef.current = null;
      setHiddenSections((prev) => [...prev.filter((k) => !keys.includes(k)), ...restore]);
    } else {
      setHiddenSections((prev) => prev.filter((k) => !keys.includes(k)));
    }
    setMenuSection(null);
    window.setTimeout(() => flashSectionNode(key), 80);
    setNotice("Section shown.");
  };

  /** Focus a rendered field for in-place editing, retrying until the fresh
   * render carrying it arrives. selectAll presets the caret for renames. */
  const editPath = (path: string, selectAll = false, tries = 0, token = 0): void => {
    const myToken = tries === 0 ? ++editPathTokenRef.current : token;
    if (tries === 0) {
      const from = (document.activeElement as HTMLElement | null)?.closest?.("[data-rf]") as HTMLElement | null;
      editPathFromRef.current = from?.getAttribute("data-rf") ?? null;
    }
    // A newer navigation supersedes this retry chain. Mid-retry, abort only
    // if the user moved into a DIFFERENT field than the one focused when
    // the jump began (focus legitimately starts in the previous field for
    // Add-below style moves, which must not abort the jump).
    if (myToken !== editPathTokenRef.current) return;
    if (tries > 0) {
      const activeField = (document.activeElement as HTMLElement | null)?.closest?.("[data-rf]") as HTMLElement | null;
      const activePath = activeField?.getAttribute("data-rf") ?? null;
      if (activePath && activePath !== path && activePath !== editPathFromRef.current) return;
    }
    const root = previewRef.current;
    const node = root?.querySelector(`[data-rf="${CSS.escape(path)}"]`) as HTMLElement | null;
    if (node) {
      // A structural render (add/remove/move) is still in flight: this node
      // may be the OLD DOM (e.g. the surviving bullet after a removal).
      // Focusing it now would block that render indefinitely (the render
      // effect defers while a field is tracked), so wait for it to land.
      if (structuralPendingRef.current && tries < 25) {
        window.setTimeout(() => editPath(path, selectAll, tries + 1, myToken), 150);
        return;
      }
      endPreviewEdit(true);
      node.setAttribute("data-rf-original", node.innerText);
      node.setAttribute("contenteditable", "true");
      node.focus({ preventScroll: false });
      node.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      if (selectAll) {
        const range = document.createRange();
        range.selectNodeContents(node);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
      editingRef.current = node;
      setEditingPath(path);
      return;
    }
    if (tries < 25) {
      window.setTimeout(() => editPath(path, selectAll, tries + 1, myToken), 150);
    } else if (myToken === editPathTokenRef.current) {
      setNotice("Added, but this design does not show that field yet. Try showing the section or another design.");
    }
  };

  /** Jump from a clarity/tailor finding to the exact field it names.
   * Returns false when nothing matches (hidden section, trimmed away). */
  const jumpToBulletText = (text: string): boolean => {
    const plain = (s: string) => s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().toLowerCase();
    const needle = plain(text);
    if (!needle || !resume) return false;
    const hit = (hay: string) => {
      const h = plain(hay);
      return h.length > 0 && (h.includes(needle) || needle.includes(h.slice(0, 40)));
    };
    // Only claim a jump when the rendered node exists right now: hidden
    // sections keep their text in state, so a state-only match must fall
    // through to the caller's "could not find" notice instead of success.
    const jump = (path: string): boolean => {
      if (!previewRef.current?.querySelector(`[data-rf="${CSS.escape(path)}"]`)) return false;
      editPath(path, true);
      return true;
    };
    if (hit(resume.summary) && jump("summary")) return true;
    for (let i = 0; i < resume.skills.length; i += 1) {
      if (hit(resume.skills[i]) && jump(`skills.${i}`)) return true;
    }
    for (let ji = 0; ji < resume.experience.length; ji += 1) {
      const bullets = resume.experience[ji]?.bullets ?? [];
      for (let bi = 0; bi < bullets.length; bi += 1) {
        if (hit(bullets[bi]) && jump(`experience.${ji}.bullets.${bi}`)) return true;
      }
    }
    for (let i = 0; i < resume.projects.length; i += 1) {
      if (hit(resume.projects[i].name) && jump(`projects.${i}.name`)) return true;
      if (hit(resume.projects[i].detail) && jump(`projects.${i}.detail`)) return true;
    }
    for (let i = 0; i < resume.education.length; i += 1) {
      if (hit(resume.education[i].degree) && jump(`education.${i}.degree`)) return true;
      if (hit(resume.education[i].school) && jump(`education.${i}.school`)) return true;
    }
    return false;
  };

  const addJob = () => {
    const at = resume?.experience.length ?? 0;
    structuralUpdate((base) => ({
      ...base,
      experience: [...base.experience, { title: "", company: "", dates: "", bullets: [""] }],
    }));
    editPath(`experience.${at}.title`);
  };

  const removeLastJob = () => {
    pushUndo("Job removed");
    structuralUpdate((base) => ({ ...base, experience: base.experience.slice(0, -1) }));
    setMenuSection(null);
  };

  const addBulletBelow = (jobIndex: number, bulletIndex: number) => {
    structuralUpdate((base) => {
      const job = base.experience[jobIndex];
      if (!job) return base;
      const bullets = [...job.bullets.slice(0, bulletIndex + 1), "", ...job.bullets.slice(bulletIndex + 1)];
      return { ...base, experience: base.experience.map((j, k) => (k === jobIndex ? { ...j, bullets } : j)) };
    });
    editPath(`experience.${jobIndex}.bullets.${bulletIndex + 1}`);
  };

  const removeBulletAt = (jobIndex: number, bulletIndex: number) => {
    pushUndo("Bullet removed");
    const remaining = (resume?.experience[jobIndex]?.bullets.length ?? 1) - 1;
    structuralUpdate((base) => {
      const job = base.experience[jobIndex];
      if (!job) return base;
      const kept = job.bullets.filter((_, k) => k !== bulletIndex);
      const bullets = kept.length > 0 ? kept : [""];
      return { ...base, experience: base.experience.map((j, k) => (k === jobIndex ? { ...j, bullets } : j)) };
    });
    // Land on the nearest surviving bullet instead of dropping focus.
    editPath(`experience.${jobIndex}.bullets.${remaining > 0 ? Math.min(bulletIndex, remaining - 1) : 0}`);
  };

  const toggleListStyle = (jobIndex: number) => {
    structuralUpdate((base) => {
      const job = base.experience[jobIndex];
      if (!job) return base;
      const next = (job.list_style ?? "bullets") === "numbers" ? "bullets" : "numbers";
      return { ...base, experience: base.experience.map((j, k) => (k === jobIndex ? { ...j, list_style: next } : j)) };
    });
    setFmtBar(null);
  };

  const runTailor = () => {
    if (!resume || !jd.trim() || tailoring) return;
    if (jd.trim().length < 80) {
      setNotice("Paste the full job post first. Tailor needs the actual requirements to propose honest changes.");
      const jdEl = document.getElementById("editor-jd");
      jdEl?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      (jdEl as HTMLTextAreaElement | null)?.focus({ preventScroll: true });
      return;
    }
    const current = foldPending() ?? resume;
    setUndoToast(null);
    setClarityPanel(null);
    setAskPanel(null);
    setTailoring(true);
    setTailor(null);
    setShowTailor(true);
    void api
      .tailorApply(current, jd, company, role)
      .then((result) => {
        setTailor(result);
        setVersions(snapshotVersion(current, "Before one-click tailor"));
      })
      .catch((err: unknown) => setError(friendlyError(err, "Tailoring failed")))
      .finally(() => setTailoring(false));
  };

  const addBulletToLast = () => {
    const count = resume?.experience.length ?? 0;
    if (count === 0) {
      structuralUpdate((base) => ({
        ...base,
        experience: [{ title: "", company: "", dates: "", bullets: [""] }],
      }));
      editPath("experience.0.bullets.0");
      return;
    }
    const ji = count - 1;
    const at = resume?.experience[ji].bullets.length ?? 0;
    structuralUpdate((base) => {
      const job = base.experience[ji];
      if (!job) return base;
      const experience = base.experience.map((j, k) => (k === ji ? { ...j, bullets: [...j.bullets, ""] } : j));
      return { ...base, experience };
    });
    editPath(`experience.${ji}.bullets.${at}`);
  };

  const addSkill = () => {
    const at = resume?.skills.length ?? 0;
    structuralUpdate((base) => ({ ...base, skills: [...base.skills, "New skill"] }));
    editPath(`skills.${at}`, true);
  };

  const addBlankItem = (kind: "education" | "projects" | "publications") => {
    if (kind === "education") {
      const at = resume?.education.length ?? 0;
      structuralUpdate((base) => ({ ...base, education: [...base.education, { degree: "", school: "", dates: "" }] }));
      editPath(`education.${at}.degree`);
    } else if (kind === "projects") {
      const at = resume?.projects.length ?? 0;
      structuralUpdate((base) => ({ ...base, projects: [...base.projects, { name: "", detail: "" }] }));
      editPath(`projects.${at}.name`);
    } else {
      const at = resume?.publications.length ?? 0;
      structuralUpdate((base) => ({ ...base, publications: [...base.publications, { title: "", venue: "", year: "", url: "" }] }));
      editPath(`publications.${at}.title`);
    }
  };

  const addMoreItem = (list: "certifications" | "courses" | "awards" | "languages") => {
    const at = resume ? resume[list].length : 0;
    structuralUpdate((base) => ({ ...base, [list]: [...(base[list] as string[]), ""] }));
    // Languages render as ONE comma-separated field (data-rf="languages");
    // an indexed path never exists on the sheet, so focus the singular field.
    editPath(list === "languages" ? "languages" : `${list}.${at}`);
  };

  type SheetList = "skills" | "education" | "projects" | "publications" | "certifications" | "courses" | "awards" | "languages";

  const insertListItemAt = (list: SheetList, index: number) => {
    if (list === "skills") {
      structuralUpdate((base) => {
        const v = [...base.skills];
        v.splice(index, 0, "New skill");
        return { ...base, skills: v };
      });
      editPath(`skills.${index}`, true);
      return;
    }
    if (list === "education") {
      structuralUpdate((base) => {
        const v = [...base.education];
        v.splice(index, 0, { degree: "", school: "", dates: "" });
        return { ...base, education: v };
      });
      editPath(`education.${index}.degree`);
    } else if (list === "projects") {
      structuralUpdate((base) => {
        const v = [...base.projects];
        v.splice(index, 0, { name: "", detail: "" });
        return { ...base, projects: v };
      });
      editPath(`projects.${index}.name`);
    } else if (list === "publications") {
      structuralUpdate((base) => {
        const v = [...base.publications];
        v.splice(index, 0, { title: "", venue: "", year: "", url: "" });
        return { ...base, publications: v };
      });
      editPath(`publications.${index}.title`);
    } else {
      structuralUpdate((base) => {
        const v = [...(base[list] as string[])];
        v.splice(index, 0, "");
        return { ...base, [list]: v };
      });
      editPath(list === "languages" ? "languages" : `${list}.${index}`);
    }
  };

  const removeListItemAt = (list: SheetList, index: number) => {
    pushUndo("Item removed");
    const remaining = resume ? (resume[list] as unknown[]).length - 1 : 0;
    structuralUpdate((base) => {
      if (list === "education") return { ...base, education: base.education.filter((_, k) => k !== index) };
      if (list === "projects") return { ...base, projects: base.projects.filter((_, k) => k !== index) };
      if (list === "publications") return { ...base, publications: base.publications.filter((_, k) => k !== index) };
      return { ...base, [list]: (base[list] as string[]).filter((_, k) => k !== index) };
    });
    // Land on the nearest surviving item instead of dropping focus to body.
    if (remaining > 0) focusListField(list, Math.min(index, remaining - 1));
  };

  const focusListField = (list: SheetList, index: number) => {
    if (list === "skills") editPath(`skills.${index}`, true);
    else if (list === "education") editPath(`education.${index}.degree`);
    else if (list === "projects") editPath(`projects.${index}.name`);
    else if (list === "publications") editPath(`publications.${index}.title`);
    else if (list === "languages") editPath("languages");
    else editPath(`${list}.${index}`);
  };

  const removeJobAt = (jobIndex: number) => {
    pushUndo("Job removed");
    const remaining = resume ? resume.experience.length - 1 : 0;
    structuralUpdate((base) => ({ ...base, experience: base.experience.filter((_, k) => k !== jobIndex) }));
    if (remaining > 0) editPath(`experience.${Math.min(jobIndex, remaining - 1)}.title`);
  };

  const moveJob = (jobIndex: number, dir: 1 | -1, field: string) => {
    const target = jobIndex + dir;
    if (!resume || target < 0 || target >= resume.experience.length) return;
    structuralUpdate((base) => {
      const experience = [...base.experience];
      [experience[jobIndex], experience[target]] = [experience[target], experience[jobIndex]];
      return { ...base, experience };
    });
    editPath(`experience.${target}.${field}`);
  };

  const moveBullet = (jobIndex: number, bulletIndex: number, dir: 1 | -1) => {
    const job = resume?.experience[jobIndex];
    const target = bulletIndex + dir;
    if (!job || target < 0 || target >= job.bullets.length) return;
    structuralUpdate((base) => {
      const experience = base.experience.map((j, k) => {
        if (k !== jobIndex) return j;
        const bullets = [...j.bullets];
        [bullets[bulletIndex], bullets[target]] = [bullets[target], bullets[bulletIndex]];
        return { ...j, bullets };
      });
      return { ...base, experience };
    });
    editPath(`experience.${jobIndex}.bullets.${target}`);
  };

  const moveListItem = (list: SheetList, index: number, dir: 1 | -1) => {
    const len = resume ? (resume[list] as unknown[]).length : 0;
    const target = index + dir;
    if (target < 0 || target >= len) return;
    structuralUpdate((base) => {
      if (list === "education") { const v = [...base.education]; [v[index], v[target]] = [v[target], v[index]]; return { ...base, education: v }; }
      if (list === "projects") { const v = [...base.projects]; [v[index], v[target]] = [v[target], v[index]]; return { ...base, projects: v }; }
      if (list === "publications") { const v = [...base.publications]; [v[index], v[target]] = [v[target], v[index]]; return { ...base, publications: v }; }
      const v = [...(base[list] as string[])]; [v[index], v[target]] = [v[target], v[index]]; return { ...base, [list]: v };
    });
    focusListField(list, target);
  };


  // Contextual assist: while a field is being edited on the sheet, the one
  // panel that applies to it appears below the document. Leaving the field
  // dismisses the panel; accepting applies and resends for a fresh render.
  // Plain render helper, not a component: defining it here would remount on
  // every keystroke and steal the caret from the field being typed in.
  const renderAssistPanel = () => {
    if (!editingPath || !resume) return null;
    const bulletMatch = editingPath.match(/^experience\.(\d+)\.bullets\.(\d+)$/);
    if (bulletMatch) {
      const ji = Number(bulletMatch[1]);
      const bi = Number(bulletMatch[2]);
      const original = resume.experience[ji]?.bullets[bi];
      const suggestion = original && !dismissedRewrites.has(original) ? rewriteByOriginal.get(original) : undefined;
      if (!suggestion) return null;
      return (
        <div className="no-print card fixed bottom-4 left-4 z-40 max-h-[45vh] w-[min(380px,calc(100vw-32px))] overflow-auto border-2 p-4" role="region" aria-label="AI rewrite options" style={{ borderColor: "var(--color-pine)" }} onMouseDown={(e) => e.preventDefault()}>
          <p className="text-sm font-bold">AI rewrite options <span className="font-normal text-[var(--color-muted)]">for this bullet</span></p>
          <div className="mt-2 space-y-2">
            {suggestion.variants.map((v) => (
              <div key={v.style} className="rounded-lg bg-[var(--color-paper)] p-2.5 text-[13px]">
                <p><span className="mr-1 rounded bg-black/5 px-1.5 py-0.5 text-[11px] font-bold">{v.style}</span>{v.text}</p>
                <div className="mt-1.5 flex gap-2">
                  <button type="button" onClick={() => acceptVariant(ji, bi, v.style, v.text, original)} className="btn-primary min-h-[44px] px-2.5 py-1 text-xs">Accept</button>
                  <button type="button" onClick={() => dismissVariant(original)} className="btn-secondary min-h-[44px] px-2.5 py-1 text-xs">Dismiss</button>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-2 border-t border-[var(--color-line)] pt-2">
            <button type="button" onClick={() => addBulletBelow(ji, bi)} className="btn-secondary min-h-[44px] px-2.5 py-1 text-xs">Add bullet below</button>
            <button type="button" onClick={() => removeBulletAt(ji, bi)} className="btn-secondary min-h-[44px] px-2.5 py-1 text-xs">Remove bullet</button>
          </div>
        </div>
      );
    }
    if (editingPath === "summary" && rewrites?.summary && rewrites.summary !== resume.summary && !dismissedRewrites.has(rewrites.summary)) {
      return (
        <div className="no-print card fixed bottom-4 left-4 z-40 max-h-[45vh] w-[min(380px,calc(100vw-32px))] overflow-auto border-2 p-4" role="region" aria-label="AI summary suggestion" style={{ borderColor: "var(--color-pine)" }} onMouseDown={(e) => e.preventDefault()}>
          <p className="text-sm font-bold">AI summary suggestion</p>
          <p className="mt-2 rounded-xl bg-[var(--color-paper)] p-3 text-sm">{rewrites.summary}</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => { endPreviewEdit(false); pushUndo("Summary change undone"); patch({ summary: rewrites.summary }); void api.feedback("rewrite_accepted", "summary").catch(() => undefined); }}
              className="btn-primary min-h-[44px] px-3 py-1.5 text-xs"
            >
              Accept
            </button>
            <button
              type="button"
              onClick={() => dismissVariant(rewrites.summary)}
              className="btn-secondary min-h-[44px] px-3 py-1.5 text-xs"
            >
              Dismiss
            </button>
          </div>
        </div>
      );
    }
    if ((editingPath === "skills" || editingPath.startsWith("skills.")) && visibleScore && visibleScore.missing_keywords.length + visibleScore.missing_skills.length > 0) {
      const missing = Array.from(new Set([...visibleScore.missing_skills, ...visibleScore.missing_keywords])).slice(0, 12);
      return (
        <div className="no-print card fixed bottom-4 left-4 z-40 max-h-[45vh] w-[min(380px,calc(100vw-32px))] overflow-auto border-2 p-4" role="region" aria-label="Missing skills you can add" style={{ borderColor: "var(--color-pine)" }} onMouseDown={(e) => e.preventDefault()}>
          <p className="text-xs font-bold tracking-wide text-[var(--color-muted)] uppercase">Missing: tap to add to skills</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {missing.map((kw) => (
              <button
                key={kw}
                type="button"
                onClick={() => {
                  if (!resume.skills.some((s) => s.toLowerCase() === kw.toLowerCase())) {
                    patch({ skills: [...resume.skills, kw] });
                    void api.feedback("keyword_added", kw).catch(() => undefined);
                  }
                }}
                className="chip min-h-[44px] border-2 border-[var(--color-pine)] bg-white text-[var(--color-pine-deep)] transition-colors hover:bg-[var(--color-paper)]"
              >
                + {kw}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-[var(--color-muted)]">Only add terms you can defend in an interview. Stuffed keywords fail the human round even when they pass the parser.</p>
        </div>
      );
    }
    return null;
  };

  const createShare = async () => {
    if (!resume) return;
    try {
      const out = await api.share(resume, formatId, themeId, sharePassword.trim(), {
        hidden_sections: hiddenSections,
        section_order: renderOrder,
        page_size: pageSize,
        target_pages: targetPages,
      });
      setShareProtected(Boolean(sharePassword.trim()));
      setShareUrl(`${window.location.origin}/share/${out.token}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Share failed");
    }
  };

  const saveDoc = () => {
    if (!resume) return;
    const id = libraryDocId || newLocalId();
    if (!libraryDocId) {
      setLibraryDocId(id);
      setEditorDocumentId(id);
    }
    try {
      saveToLibrary({
        id,
        name: resume.name || `Resume ${todayLabel()}`,
        updated_at: nowIso(),
        company, role, resume, jd,
        formatId, themeId, targetPages, pageSize, hiddenSections,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save to the device library.");
      return;
    }
    setError(null);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 2000);
  };

  const exportJSON = () => {
    const blob = new Blob([JSON.stringify({ resume, jd, company, role, formatId, themeId, pageSize, hiddenSections, targetPages, sectionOrder }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${(resume.name || "resume").replace(/\s+/g, "_").toLowerCase()}.rxresume.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const importJSON = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as { resume?: Resume; jd?: string; company?: string; role?: string; formatId?: string; themeId?: string; pageSize?: string; hiddenSections?: string[]; targetPages?: number | null; sectionOrder?: string[] };
      if (!parsed.resume) throw new Error("Not a resume JSON file.");
      pushUndo("Import undone");
      setResume(normalizeResume(parsed.resume));
      if (typeof parsed.jd === "string") setJd(parsed.jd);
      if (typeof parsed.company === "string") setCompany(parsed.company);
      if (typeof parsed.role === "string") setRole(parsed.role);
      if (typeof parsed.formatId === "string" && parsed.formatId) setFormatId(parsed.formatId);
      if (typeof parsed.themeId === "string" && parsed.themeId) setThemeId(parsed.themeId);
      if (typeof parsed.pageSize === "string" && parsed.pageSize) setPageSize(parsed.pageSize);
      if (Array.isArray(parsed.hiddenSections)) setHiddenSections(parsed.hiddenSections.filter((s): s is string => typeof s === "string"));
      if (parsed.targetPages === null || typeof parsed.targetPages === "number") setTargetPages(parsed.targetPages);
      if (Array.isArray(parsed.sectionOrder)) {
        const valid = parsed.sectionOrder.filter((s): s is SectionKey => typeof s === "string" && (DEFAULT_ORDER as string[]).includes(s));
        if (valid.length > 0) setSectionOrder([...valid, ...DEFAULT_ORDER.filter((k) => !valid.includes(k))]);
      }
      setVersions(snapshotVersion(normalizeResume(parsed.resume), `Import ${file.name}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    }
  };

  const visibleScore = jd.trim().length >= 80 ? score : null;
  const scoreStale = Boolean(visibleScore && (scoredForJd !== jd || (scoredForResume !== "" && scoredForResume !== resumeFingerprint(resume))));
  const scoreColor = !visibleScore ? "var(--color-muted)" : visibleScore.verdict === "strong" ? "var(--color-pine)" : visibleScore.verdict === "fair" ? "var(--color-marigold-deep)" : "var(--color-ember)";

  // Status lines: every section communicates, so nothing hides silently.
  const contactStatus = !resume ? "" : [resume.name.trim(), resume.email.trim(), resume.phone.trim()].filter(Boolean).join(" · ") || "Missing name, email and phone";
  const summaryWords = !resume ? 0 : resume.summary.trim().split(/\s+/).filter(Boolean).length;
  const summaryStatus = summaryWords === 0 ? "Empty. Two lines is all it takes" : `${summaryWords} words`;
  const skillsStatus = !resume || resume.skills.length === 0 ? "Empty" : `${resume.skills.length} skills`;
  const roleCount = resume?.experience.length ?? 0;
  const bulletCount = (resume?.experience ?? []).reduce((n, j) => n + (j.bullets?.length ?? 0), 0);
  const expStatus = roleCount === 0 ? "No roles yet" : `${roleCount} role${roleCount === 1 ? "" : "s"} · ${bulletCount} bullets`;
  const eduStatus = !resume || resume.education.length === 0 ? "Empty" : `${resume.education.length} entr${resume.education.length === 1 ? "y" : "ies"}`;
  const projStatus = !resume || resume.projects.length === 0 ? "Empty" : `${resume.projects.length} project${resume.projects.length === 1 ? "" : "s"}`;
  const extraCount = (resume?.certifications.length ?? 0) + (resume?.courses.length ?? 0) + (resume?.awards.length ?? 0) + (resume?.languages.length ?? 0);
  const moreStatus = extraCount === 0 ? "Nothing added" : `${extraCount} items`;

  const SECTION_META: Record<SectionKey, { id: string; title: string; status: string; hint: string }> = {
    contact: { id: "eg-contact", title: "Contact", status: contactStatus, hint: "Parsers and ATS read exactly these fields." },
    summary: { id: "eg-summary", title: "Summary", status: summaryStatus, hint: "Two lines, facts only." },
    skills: { id: "eg-skills", title: "Skills", status: skillsStatus, hint: "Comma or one per line. Changes appear in the preview right away." },
    experience: { id: "eg-experience", title: "Experience", status: expStatus, hint: "One result per bullet. AI suggestions never change anything until you accept them." },
    education: { id: "eg-education", title: "Education", status: eduStatus, hint: "" },
    projects: { id: "eg-projects", title: "Projects", status: projStatus, hint: "Outcomes with numbers beat descriptions." },
    publications: { id: "eg-publications", title: "Publications", status: (resume?.publications.length ?? 0) === 0 ? "None added" : `${resume?.publications.length ?? 0} listed`, hint: "Shown on academic designs." },
    more: { id: "eg-more", title: "More", status: moreStatus, hint: "Certifications, courses, awards, languages." },
  };

  const activeFormat = formats.find((f) => f.id === formatId);
  // Photo visibility mirrors the backend renderer exactly: hidden in
  // ATS-safe designs and academic layouts, shown everywhere else.
  const photoHiddenReason: null | "ats" | "academic" =
    !resume.photo ? null
    : !activeFormat ? null
    : activeFormat.ats_safe ? "ats"
    : activeFormat.layout === "academic" ? "academic"
    : null;

  const askExcerpt: Record<SectionKey, string> = {
    contact: [resume.name, resume.email, resume.phone, resume.location].filter(Boolean).join(" · "),
    summary: resume.summary,
    skills: resume.skills.join(", "),
    experience: resume.experience.flatMap((j) => j.bullets).slice(0, 3).join(" "),
    education: resume.education.map((e) => `${e.degree} ${e.school}`).join("; "),
    projects: resume.projects.map((p) => `${p.name}: ${p.detail}`).join(" "),
    publications: resume.publications.map((p) => p.title).join("; "),
    more: [...resume.certifications, ...resume.courses, ...resume.awards, ...resume.languages].join(", "),
  };

  // Tailor changes grouped by section for a scannable results dialog.
  const tailorGroups: Array<{ key: string; items: Array<{ change: TailorApplyResponse["changes"][number]; i: number }> }> = [];
  if (tailor) {
    const grouped = new Map<string, Array<{ change: TailorApplyResponse["changes"][number]; i: number }>>();
    tailor.changes.forEach((change, i) => {
      const key = (change.where.split(/[·:]/)[0] || "").trim() || "Changes";
      const bucket = grouped.get(key) ?? [];
      bucket.push({ change, i });
      grouped.set(key, bucket);
    });
    for (const [key, items] of grouped.entries()) tailorGroups.push({ key, items });
  }
  const planDroppedCount = Array.isArray(rendered?.plan?.dropped) ? (rendered.plan.dropped as unknown[]).length : 0;


  if (!mounted || !authed) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading editor">
        <div className="card h-32 animate-pulse" />
        <div className="card h-64 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="no-print sticky top-3 z-30 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--color-line)] bg-white/95 px-3 py-2 shadow-sm backdrop-blur">
        <div className="min-w-0">
          <h1 className="truncate font-[family-name:var(--font-display)] text-lg font-bold tracking-tight">Edit your resume</h1>
          <p className="truncate text-xs text-[var(--color-muted)]">
            {editingPath
              ? "Editing sheet text. Enter saves, Esc cancels."
              : <>Click sheet text to edit. Autosaves locally{savedAt ? <> · <Icon name="check" /> {savedAt}</> : ""}.</>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {visibleScore ? (
            <span
              className="chip font-bold tabular-nums"
              style={{ background: `${scoreColor}1a`, color: scoreColor }}
              role="status"
              aria-live="polite"
            >
              {`ATS ${visibleScore.score}/100 · ${visibleScore.verdict === "strong" ? "Strong" : visibleScore.verdict === "fair" ? "Fair" : "Needs work"}${scoreStale ? " · Updating…" : ""}`}
            </span>
          ) : jd.trim().length >= 80 ? (
            <button
              type="button"
              className="chip min-h-[44px] font-bold tabular-nums"
              style={{ background: `${scoreColor}1a`, color: scoreColor }}
              role="status"
              aria-live="polite"
              title={scoreError ?? undefined}
              onClick={() => setRenderTick((t) => t + 1)}
            >
              {scoreError ? "Score failed · tap to retry" : "Scoring…"}
            </button>
          ) : (
            <button
              type="button"
              className="chip min-h-[44px] font-bold tabular-nums"
              style={{ background: `${scoreColor}1a`, color: scoreColor }}
              onClick={() => {
                const el = document.getElementById("editor-jd");
                el?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
                (el as HTMLTextAreaElement | null)?.focus({ preventScroll: true });
              }}
            >
              {jd.trim() ? "Paste the full job post to score" : "Add a job post to score"}
            </button>
          )}
          <button type="button" onClick={saveDoc} className="btn-secondary min-h-[44px] px-4 py-2 text-sm">
            {justSaved ? "Saved ✓" : "Save to library"}
          </button>
          <button type="button" onClick={() => setShowHistory(true)} className="btn-secondary min-h-[44px] px-4 py-2 text-sm">
            History
          </button>
          <button type="button" onClick={() => setShowFormats(true)} className="btn-secondary min-h-[44px] px-4 py-2 text-sm">
            Change design
          </button>
          <button type="button" onClick={() => setShowReview(true)} className={`${jd.trim() ? "btn-secondary" : "btn-primary"} min-h-[44px] px-4 py-2 text-sm`}>
            Review and export
          </button>
        </div>
      </div>

      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[var(--color-ember)] bg-white px-4 py-3 text-sm text-[var(--color-ember-deep)]">
          <span>{error}</span>
          <span className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => { setError(null); setRenderTick((t) => t + 1); setMetaTick((t) => t + 1); }}
              className="btn-secondary min-h-[44px] px-4 py-2 text-xs"
            >
              Retry preview
            </button>
            <button type="button" onClick={() => setError(null)} aria-label="Dismiss error" className="min-h-[44px] min-w-[44px] rounded-lg px-2 text-sm hover:bg-[var(--color-paper)]">✕</button>
          </span>
        </div>
      ) : null}

      <div className="no-print card grid gap-2 p-3" aria-label="What you're applying to">
        <div>
          <Field label="Job description (drives score + fit)">
            <textarea id="editor-jd" value={jd} onChange={(e) => setJd(e.target.value)} rows={3} placeholder="Paste the full job post…" className={inputCls} />
          </Field>
          {jd.trim() && jd.trim().length < 80 ? (
            <p className="mt-1 text-xs font-semibold text-[var(--color-marigold-deep)]">
              This looks too short to score. Paste the full job post for a meaningful score and tailor suggestions.
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => runTailor()} disabled={!jd.trim() || tailoring} className={`${jd.trim() ? "btn-primary" : "btn-secondary"} min-h-[44px] px-5 py-2.5 text-sm disabled:opacity-50`}>
              {tailoring ? "Tailoring…" : tailor ? `Tailor to this job (${tailor.changes.length})` : "Tailor to this job"}
            </button>
            {!jd.trim() ? <span className="text-xs text-[var(--color-muted)]">Add a job post to unlock tailoring.</span> : null}
          </div>
        </div>
        <details>
          <summary className="flex min-h-[44px] cursor-pointer items-center text-xs font-semibold text-[var(--color-muted)]">Company, role and fit</summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <Field label="Company"><input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="TCS, Infosys, a startup you like…" className={inputCls} /></Field>
            <Field label="Role"><input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Software Engineer (Fresher)" className={inputCls} /></Field>
            <Field label="Fit to pages">
              <select value={targetPages === null ? "free" : String(targetPages)} onChange={(e) => setTargetPages(e.target.value === "free" ? null : Number(e.target.value))} className={inputCls}>
                <option value="1">1 page (recruiter standard)</option>
                <option value="2">2 pages (experienced)</option>
                <option value="3">3 pages (federal / academic)</option>
                <option value="free">Free (no trimming)</option>
              </select>
            </Field>
          </div>
        </details>
      </div>

      <section aria-label="Sections" className="no-print card px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-1 text-xs font-bold tracking-widest text-[var(--color-muted)] uppercase">Sections</h2>
          {sectionOrder.map((key) => {
            const meta = SECTION_META[key];
            const keys = HIDE_KEYS[key];
            const hideable = keys.length > 0;
            const hidden = hideable && keys.every((k) => hiddenSections.includes(k));
            const empty = !hidden && isSectionEmpty(key);
            return (
              <span key={key} className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-[var(--color-line)] bg-white p-1">
              <button
                type="button"
                disabled={!hideable && key !== "contact"}
                title={key === "contact" ? "Edit contact details" : hideable ? (hidden ? `Show ${meta.title}` : `Hide ${meta.title}`) : `${meta.title} always shows`}
                aria-pressed={key === "contact" ? showIdentity : hideable ? !hidden : true}
                aria-label={key === "contact" ? "Edit contact details" : undefined}
                onClick={() => {
                  if (key === "contact") {
                    setShowIdentity((v) => !v);
                    requestAnimationFrame(() => document.getElementById("identity-name")?.focus());
                    return;
                  }
                  if (!hideable) return;
                  toggleSheetSection(key);
                }}
                className={`chip min-h-[44px] border-2 px-3 text-xs font-bold transition-colors disabled:cursor-default ${hidden ? "border-[var(--color-line)] bg-white text-[var(--color-muted)]" : key === "contact" ? "border-[var(--color-line)] bg-white text-[var(--color-ink)]" : "border-[var(--color-pine)] bg-[var(--color-paper)] text-[var(--color-pine-deep)]"}`}
              >
                {key === "contact" ? meta.title : hideable && hidden ? `Show ${meta.title}` : hideable ? `Hide: ${meta.title}` : meta.title}
                {key !== "contact" ? (
                  <span className="ml-1 font-normal">{hidden ? "hidden" : meta.status}</span>
                ) : null}
              </button>
              {empty ? (
                key === "more" ? (
                  <>
                    <button type="button" onClick={() => addMoreItem("certifications")} title="Add a certification" aria-label="Add certification" className="chip inline-flex min-h-[44px] items-center gap-1 border border-dashed border-[var(--color-pine)] bg-transparent px-2 text-xs font-semibold text-[var(--color-pine)]"><Icon name="add" />Certification</button>
                    <button type="button" onClick={() => addMoreItem("courses")} title="Add a course" aria-label="Add course" className="chip inline-flex min-h-[44px] items-center gap-1 border border-dashed border-[var(--color-pine)] bg-transparent px-2 text-xs font-semibold text-[var(--color-pine)]"><Icon name="add" />Course</button>
                    <button type="button" onClick={() => addMoreItem("awards")} title="Add an award" aria-label="Add award" className="chip inline-flex min-h-[44px] items-center gap-1 border border-dashed border-[var(--color-pine)] bg-transparent px-2 text-xs font-semibold text-[var(--color-pine)]"><Icon name="add" />Award</button>
                    <button type="button" onClick={() => addMoreItem("languages")} title="Add a language" aria-label="Add language" className="chip inline-flex min-h-[44px] items-center gap-1 border border-dashed border-[var(--color-pine)] bg-transparent px-2 text-xs font-semibold text-[var(--color-pine)]"><Icon name="add" />Language</button>
                  </>
                ) : (
                  <button
                    type="button"
                    title={key === "summary" ? "Start a two-line summary" : key === "skills" ? "Add your first skill" : key === "experience" ? "Add your first role" : `Add ${meta.title.toLowerCase()}`}
                    onClick={() => {
                      if (key === "summary") addSummaryStarter();
                      else if (key === "skills") addSkill();
                      else if (key === "experience") addJob();
                      else if (key === "education" || key === "projects" || key === "publications") addBlankItem(key);
                    }}
                    className="chip inline-flex min-h-[44px] items-center gap-1 border border-dashed border-[var(--color-pine)] bg-transparent px-2 text-xs font-semibold text-[var(--color-pine)]"
                  >
                    <Icon name="add" />{key === "experience" ? "Role" : key === "summary" ? "Summary" : key === "skills" ? "Skill" : meta.title}
                  </button>
                )
              ) : null}
              </span>
            );
          })}
        </div>
        <p className="mt-1 text-xs text-[var(--color-muted)]">
          Solid buttons show or hide a section everywhere: preview, download, and share. Dashed buttons with + add the first item to an empty section. Reorder from the ⋮ menu on the sheet.{" "}
          <button
            type="button"
            onClick={() => setShowBlueprint((v) => !v)}
            aria-pressed={showBlueprint}
            title="Layout guides over the preview. Edit mode only, never exported."
            className="min-h-[44px] font-semibold text-[var(--color-pine-deep)] underline underline-offset-2"
          >
            Blueprint {showBlueprint ? "on" : "off"}
          </button>
        </p>
        <input
          ref={photoInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          aria-label="Upload profile photo"
          onChange={(e) => { onPhotoFile(e.target.files?.[0] ?? null); }}
        />
      </section>

      {!initial?.resume && !(initial?.jd || "").trim() ? (
        <p role="status" className="no-print rounded-xl bg-[var(--color-paper)] p-3 text-xs leading-relaxed">
          No resume in this browser yet. Add your details below, or{" "}
          <Link href="/upload?need=resume" className="font-semibold underline underline-offset-2">load a resume</Link>
          {" "}or <Link href="/dashboard" className="font-semibold underline underline-offset-2">open your library</Link>.
        </p>
      ) : null}

      {showIdentity || [resume.name, resume.email, resume.phone].some((v) => !v.replace(/<[^>]*>/g, "").trim()) ? (
        <form
          className="no-print card grid gap-2 p-3 sm:grid-cols-4"
          aria-label="Your details"
          onSubmit={(e) => e.preventDefault()}
        >
          <p className="text-xs font-semibold sm:col-span-4">
            Your contact details. They appear at the top of the sheet.
          </p>
          <Field label="Name (required)">
            <input id="identity-name" required value={resume.name.replace(/<[^>]*>/g, "")} onChange={(e) => patch({ name: e.target.value })} placeholder="Your full name" autoComplete="name" className={inputCls} />
          </Field>
          <Field label="Email (required)">
            <input type="email" required value={resume.email.replace(/<[^>]*>/g, "")} onChange={(e) => patch({ email: e.target.value })} placeholder="you@example.com" autoComplete="email" className={inputCls} />
          </Field>
          <Field label="Phone (required)">
            <input required value={resume.phone.replace(/<[^>]*>/g, "")} onChange={(e) => patch({ phone: e.target.value })} placeholder="+91 90000 00001" autoComplete="tel" className={inputCls} />
          </Field>
          <Field label="Location (optional)">
            <input value={resume.location.replace(/<[^>]*>/g, "")} onChange={(e) => patch({ location: e.target.value })} placeholder="City, Country" autoComplete="address-level2" className={inputCls} />
          </Field>
          <Field label="LinkedIn (optional)">
            <input value={resume.linkedin.replace(/<[^>]*>/g, "")} onChange={(e) => patch({ linkedin: e.target.value })} placeholder="linkedin.com/in/you" autoComplete="url" className={inputCls} />
          </Field>
          <Field label="Website / portfolio (optional)">
            <input value={resume.website.replace(/<[^>]*>/g, "")} onChange={(e) => patch({ website: e.target.value })} placeholder="https://yourportfolio.com" autoComplete="url" className={inputCls} />
          </Field>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-4">
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              title={photoHiddenReason ? "This design hides photos after upload" : undefined}
              className="btn-secondary min-h-[44px] px-4 py-2 text-xs"
            >
              {resume.photo ? "Replace photo" : "Add photo"}
            </button>
            {resume.photo ? (
              <button type="button" onClick={() => { pushUndo("Photo change undone"); patch({ photo: "" }); }} className="btn-secondary min-h-[44px] px-4 py-2 text-xs text-[var(--color-ember-deep)]">
                Remove photo
              </button>
            ) : null}
            <button type="button" onClick={() => setShowLinks(true)} className="btn-secondary min-h-[44px] px-4 py-2 text-xs">
              Links & profiles
            </button>
            {resume.photo && photoHiddenReason ? (
              <>
                <span className="text-xs text-[var(--color-muted)]">
                  {photoHiddenReason === "ats" ? "Photo is hidden in this ATS-safe design." : "Academic designs omit photos."}
                </span>
                <button type="button" onClick={() => setShowFormats(true)} className="min-h-[44px] px-2 text-xs font-semibold text-[var(--color-pine-deep)] underline underline-offset-2">
                  Choose a photo design
                </button>
              </>
            ) : null}
          </div>
        </form>
      ) : null}

      {showIdentity || [resume.name, resume.email, resume.phone].some((v) => !v.replace(/<[^>]*>/g, "").trim()) ? null : (
        <div className="no-print card flex flex-wrap items-center gap-2 p-3">
          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            title={photoHiddenReason ? "This design hides photos after upload" : undefined}
            className="btn-secondary min-h-[44px] px-4 py-2 text-xs"
          >
            {resume.photo ? "Replace photo" : "Add photo"}
          </button>
          {resume.photo ? (
            <button type="button" onClick={() => { pushUndo("Photo change undone"); patch({ photo: "" }); }} className="btn-secondary min-h-[44px] px-4 py-2 text-xs text-[var(--color-ember-deep)]">
              Remove photo
            </button>
          ) : null}
          <button type="button" onClick={() => setShowLinks(true)} className="btn-secondary min-h-[44px] px-4 py-2 text-xs">
            Links & profiles{(resume.profiles?.length ?? 0) > 0 ? ` (${resume.profiles.length})` : ""}
          </button>
          <span className="text-xs text-[var(--color-muted)]">Your contact details are complete. Photo and social links live here.</span>
        </div>
      )}

      <div className="mx-auto mt-3 w-full max-w-4xl space-y-5">
        {showFormats ? (
          <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Change design">
            <button type="button" aria-label="Close design picker" onClick={() => setShowFormats(false)} className="absolute inset-0 cursor-default bg-[var(--color-ink)] opacity-40" />
            <div className="relative max-h-[85vh] w-full max-w-3xl overflow-auto rounded-[20px] bg-white p-5 shadow-xl">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-[family-name:var(--font-display)] text-base font-bold">Change design</h2>
                  <p className="mt-0.5 text-xs text-[var(--color-muted)]">The preview updates instantly and shows every line. Page-fit trimming (if set) applies when you download Word; print-to-PDF prints this full preview.</p>
                </div>
                <button type="button" onClick={() => setShowFormats(false)} className="btn-secondary shrink-0 px-3 py-2 text-xs">Done</button>
              </div>
              <div className="mt-4 space-y-4">
                <FormatSwatches
                  formats={formats}
                  themeId={themeId}
                  resume={resume}
                  selectedId={formatId}
                  onPick={(id) => { setFormatId(id); void api.feedback("format_chosen", id).catch(() => undefined); }}
                />
                <Field label="Theme">
                  <select value={themeId} onChange={(e) => { setThemeId(e.target.value); void api.feedback("theme_chosen", e.target.value).catch(() => undefined); }} className={inputCls}>
                    {themes.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Paper size: preview + download">
                  <select value={pageSize} onChange={(e) => setPageSize(e.target.value)} className={inputCls}>
                    {(pageSizes.length > 0 ? pageSizes : [{ id: "A4", label: "A4 (210 × 297 mm)" }]).map((p) => (
                      <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                  </select>
                </Field>
                <Link href="/builder" className="btn-secondary block px-4 py-2 text-center text-sm">
                  Open the design gallery <Icon name="arrow_forward" />
                </Link>
              </div>
            </div>
          </div>
        ) : null}

        <div className="editor-preview-col">
          <section aria-label="Live resume preview" className="card resume-sheet preview-editing relative overflow-visible">
            {showBlueprint ? (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 no-print">
                <div className="absolute inset-0" style={{ backgroundImage: "linear-gradient(var(--color-line) 1px, transparent 1px), linear-gradient(90deg, var(--color-line) 1px, transparent 1px)", backgroundSize: "28px 28px", opacity: 0.22 }} />
                <div className="absolute inset-3 rounded-xl border-2 border-dashed" style={{ borderColor: "var(--color-pine)" }} />
                <span className="absolute top-5 left-6 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--color-muted)] shadow-sm">Design blueprint · edit only, never exported</span>
              </div>
            ) : null}
            <div
              ref={previewRef}
              className="relative bg-white p-5 sm:p-8"
              onMouseDown={onPreviewMouseDown}
              onDoubleClick={onPreviewDoubleClick}
              onFocus={onPreviewFocus}
              onBlur={onPreviewBlur}
              onKeyDown={onPreviewKeyDown}
              onPaste={onPreviewPaste}
              onMouseOver={(e) => {
                const t = e.target as HTMLElement;
                const menuEl = t.closest?.("[data-sheet-menu]");
                if (menuEl) {
                  // Hovering the ⋮ button or its open menu keeps that menu's
                  // own section hot — otherwise the button vanishes as the
                  // cursor travels onto it.
                  const k = (menuEl as HTMLElement).dataset.key as SectionKey | undefined;
                  if (k) {
                    setHoverSection((cur) => (cur === k ? cur : k));
                    return;
                  }
                }
                const node = t.closest?.("[data-section]") as HTMLElement | null;
                const k = node?.dataset.section ? BACKEND_TO_EDITOR[node.dataset.section] : undefined;
                setHoverSection((cur) => (cur === (k ?? null) ? cur : (k ?? null)));
              }}
              onMouseLeave={() => setHoverSection(null)}
            >
              {menuAnchors.map(({ key, top }) => (
                <SheetSectionMenu
                  key={key}
                  sectionKey={key}
                  title={SECTION_META[key].title}
                  top={top}
                  visible={hoverSection === key || menuSection === key}
                  open={menuSection === key}
                  onToggle={() => setMenuSection((cur) => (cur === key ? null : key))}
                  onClose={() => setMenuSection(null)}
                  canUp={sectionOrder.indexOf(key) > 0}
                  canDown={sectionOrder.indexOf(key) < sectionOrder.length - 1}
                  onMoveUp={() => { moveSection(key, -1); }}
                  onMoveDown={() => { moveSection(key, 1); }}
                  onHide={() => hideSheetSection(key)}
                  onAsk={() => { askAbout(SECTION_META[key].title, askExcerpt[key] || ""); setMenuSection(null); }}
                  actions={[
                    ...(key === "experience"
                      ? [
                          { label: "Add job", run: addJob },
                          { label: "Add bullet to last role", run: addBulletToLast },
                          ...(resume.experience.length > 0 ? [{ label: "Remove last job", run: removeLastJob }] : []),
                        ]
                      : []),
                    ...(key === "education" ? [{ label: "Add education", run: () => addBlankItem("education") }] : []),
                    ...(key === "projects" ? [{ label: "Add project", run: () => addBlankItem("projects") }] : []),
                    ...(key === "publications" ? [{ label: "Add publication", run: () => addBlankItem("publications") }] : []),
                    ...(key === "skills" ? [{ label: "Add skill", run: addSkill }] : []),
                    ...(key === "more"
                      ? [
                          { label: "Add certification", run: () => addMoreItem("certifications") },
                          { label: "Add course", run: () => addMoreItem("courses") },
                          { label: "Add award", run: () => addMoreItem("awards") },
                          { label: "Add language", run: () => addMoreItem("languages") },
                        ]
                      : []),
                    ...(key === "contact"
                      ? [
                          { label: "Upload photo", run: () => photoInputRef.current?.click() },
                          ...(resume.photo ? [{ label: "Remove photo", run: () => { pushUndo("Photo change undone"); patch({ photo: "" }); } }] : []),
                          { label: "Links & profiles…", run: () => { setMenuSection(null); setShowLinks(true); } },
                        ]
                      : []),
                  ]}
                  hideable={HIDE_KEYS[key].length > 0}
                />
              ))}
              {rendered?.html ? (
                <div dangerouslySetInnerHTML={{ __html: rendered.html }} />
              ) : (
                <div aria-label="Resume text (offline editing)" className="space-y-4 text-[13px] leading-relaxed">
                  <p role="status" className="rounded-xl bg-[var(--color-paper)] p-3 text-xs">
                    Preview is loading or unavailable. You can still edit your resume text here; it saves in this browser.
                  </p>
                  <div data-section="contact">
                    <h1 data-rf="name" className="text-2xl font-bold">{resume.name.replace(/<[^>]*>/g, "") || "Your Name"}</h1>
                    <p className="mt-1 text-[#555]">
                      <span data-rf="email">{resume.email.replace(/<[^>]*>/g, "")}</span>
                      {resume.phone ? <> · <span data-rf="phone">{resume.phone.replace(/<[^>]*>/g, "")}</span></> : <span data-rf="phone"></span>}
                      {resume.location ? <> · <span data-rf="location">{resume.location.replace(/<[^>]*>/g, "")}</span></> : <span data-rf="location"></span>}
                    </p>
                  </div>
                  {!hiddenSections.includes("summary") ? (
                    <div data-section="summary">
                      <h2 className="text-sm font-bold tracking-widest text-[var(--color-pine-deep)] uppercase">Summary</h2>
                      <p data-rf="summary" className="mt-1">{resume.summary}</p>
                    </div>
                  ) : null}
                  {resume.skills.length > 0 && !hiddenSections.includes("skills") ? (
                    <div data-section="skills">
                      <h2 className="text-sm font-bold tracking-widest text-[var(--color-pine-deep)] uppercase">Skills</h2>
                      <p className="mt-1">
                        {resume.skills.map((s, i) => (
                          <span key={i}>{i > 0 ? ", " : ""}<span data-rf={`skills.${i}`}>{s}</span></span>
                        ))}
                      </p>
                    </div>
                  ) : null}
                  {resume.experience.length > 0 && !hiddenSections.includes("experience") ? (
                    <div data-section="experience">
                      <h2 className="text-sm font-bold tracking-widest text-[var(--color-pine-deep)] uppercase">Experience</h2>
                      {resume.experience.map((job, ji) => (
                        <div key={ji} className="mt-2">
                          <p className="font-bold">
                            <span data-rf={`experience.${ji}.title`}>{job.title}</span>
                            {job.company ? <> · <span data-rf={`experience.${ji}.company`}>{job.company}</span></> : <span data-rf={`experience.${ji}.company`}></span>}
                            {job.dates ? <> · <span data-rf={`experience.${ji}.dates`}>{job.dates}</span></> : <span data-rf={`experience.${ji}.dates`}></span>}
                          </p>
                          <ul className="mt-1 list-disc pl-5">
                            {job.bullets.map((b, bi) => (
                              <li key={bi} data-rf={`experience.${ji}.bullets.${bi}`}>{b}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {resume.education.length > 0 && !hiddenSections.includes("education") ? (
                    <div data-section="education">
                      <h2 className="text-sm font-bold tracking-widest text-[var(--color-pine-deep)] uppercase">Education</h2>
                      {resume.education.map((e, i) => (
                        <p key={i} className="mt-1">
                          <span data-rf={`education.${i}.degree`}>{e.degree}</span>
                          {e.school ? <> · <span data-rf={`education.${i}.school`}>{e.school}</span></> : <span data-rf={`education.${i}.school`}></span>}
                          {e.dates ? <> · <span data-rf={`education.${i}.dates`}>{e.dates}</span></> : <span data-rf={`education.${i}.dates`}></span>}
                        </p>
                      ))}
                    </div>
                  ) : null}
                  {resume.projects.length > 0 && !hiddenSections.includes("projects") ? (
                    <div data-section="projects">
                      <h2 className="text-sm font-bold tracking-widest text-[var(--color-pine-deep)] uppercase">Projects</h2>
                      {resume.projects.map((p, i) => (
                        <p key={i} className="mt-1">
                          <span className="font-bold" data-rf={`projects.${i}.name`}>{p.name}</span>
                          {p.detail ? <> · <span data-rf={`projects.${i}.detail`}>{p.detail}</span></> : <span data-rf={`projects.${i}.detail`}></span>}
                        </p>
                      ))}
                    </div>
                  ) : null}
                  {resume.publications.length > 0 && !hiddenSections.includes("publications") ? (
                    <div data-section="publications">
                      <h2 className="text-sm font-bold tracking-widest text-[var(--color-pine-deep)] uppercase">Publications</h2>
                      {resume.publications.map((p, i) => (
                        <p key={i} className="mt-1">
                          <span className="font-bold" data-rf={`publications.${i}.title`}>{p.title}</span>
                          {p.venue ? <> · <span data-rf={`publications.${i}.venue`}>{p.venue}</span></> : <span data-rf={`publications.${i}.venue`}></span>}
                          {p.year ? <> · <span data-rf={`publications.${i}.year`}>{p.year}</span></> : <span data-rf={`publications.${i}.year`}></span>}
                          {p.url ? <> · <span data-rf={`publications.${i}.url`}>{p.url}</span></> : <span data-rf={`publications.${i}.url`}></span>}
                        </p>
                      ))}
                    </div>
                  ) : null}
                  {resume.certifications.length > 0 && !hiddenSections.includes("certs") ? (
                    <div data-section="certs">
                      <h2 className="text-sm font-bold tracking-widest text-[var(--color-pine-deep)] uppercase">Certifications</h2>
                      <ul className="mt-1 list-disc pl-5">
                        {resume.certifications.map((c, i) => (
                          <li key={i} data-rf={`certifications.${i}`}>{c}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {resume.courses.length > 0 && !hiddenSections.includes("courses") ? (
                    <div data-section="courses">
                      <h2 className="text-sm font-bold tracking-widest text-[var(--color-pine-deep)] uppercase">Courses</h2>
                      <ul className="mt-1 list-disc pl-5">
                        {resume.courses.map((c, i) => (
                          <li key={i} data-rf={`courses.${i}`}>{c}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {resume.awards.length > 0 && !hiddenSections.includes("awards") ? (
                    <div data-section="awards">
                      <h2 className="text-sm font-bold tracking-widest text-[var(--color-pine-deep)] uppercase">Awards</h2>
                      <ul className="mt-1 list-disc pl-5">
                        {resume.awards.map((a, i) => (
                          <li key={i} data-rf={`awards.${i}`}>{a}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {resume.languages.length > 0 && !hiddenSections.includes("languages") ? (
                    <div data-section="languages">
                      <h2 className="text-sm font-bold tracking-widest text-[var(--color-pine-deep)] uppercase">Languages</h2>
                      <p className="mt-1" data-rf="languages">{resume.languages.join(", ")}</p>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </section>
          {resume.photo && photoHiddenReason ? (
            <p role="status" className="no-print rounded-xl bg-[var(--color-paper)] p-2.5 text-xs text-[var(--color-muted)]">
              {photoHiddenReason === "ats"
                ? "This ATS-safe design hides your photo, and it is never scored. Pick a sidebar or columns design to show it."
                : "Academic designs omit photos by convention. Pick another design to show it."}
            </p>
          ) : null}
          {rendered?.plan ? (
            <OverflowPanel
              plan={rendered.plan}
              targetPages={targetPages}
              hiddenSections={hiddenSections}
              onHide={(section) => setHiddenSections((prev) => (prev.includes(section) ? prev : [...prev, section]))}
            />
          ) : null}
          {editingPath ? renderAssistPanel() : null}
        </div>

        <div hidden aria-hidden="true">
          {null}
        </div>
      </div>

      {showLinks ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Links and profiles">
          <button type="button" aria-label="Close links and profiles" onClick={() => { setShowLinks(false); patch({ profiles: (resume?.profiles ?? []).filter((p) => p.handle?.trim() || p.url?.trim()) }); }} className="absolute inset-0 cursor-default bg-[var(--color-ink)] opacity-40" />
          <div className="relative max-h-[85vh] w-full max-w-lg overflow-auto rounded-[20px] bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-base font-bold">Links and profiles</h2>
                <p className="mt-0.5 text-xs text-[var(--color-muted)]">LinkedIn, GitHub, your portfolio, Scholar, ORCID, and your socials. One link beats three. They render in the header of every format.</p>
              </div>
              <button type="button" onClick={() => { setShowLinks(false); patch({ profiles: (resume?.profiles ?? []).filter((p) => p.handle?.trim() || p.url?.trim()) }); }} className="btn-secondary shrink-0 px-3 py-2 text-xs">Done</button>
            </div>
            <p className="mt-3 text-xs font-semibold text-[var(--color-muted)]">Quick add</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {["LinkedIn", "GitHub", "Portfolio", "Google Scholar", "ORCID", "YouTube", "Instagram", "TikTok", "Snapchat", "X", "Facebook"].map((network) => {
                const dedicated = network === "LinkedIn" ? Boolean(resume?.linkedin?.trim()) : network === "Portfolio" ? Boolean(resume?.website?.trim()) : false;
                return (
                  <button
                    key={network}
                    type="button"
                    disabled={!resume || dedicated || resume.profiles.some((p) => p.network === network)}
                    title={dedicated ? (network === "LinkedIn" ? "Your LinkedIn already shows from the contact field" : "Your website already shows from the contact field") : undefined}
                    onClick={() => {
                      patch({ profiles: [...(resume?.profiles ?? []), { network, handle: "", url: "" }] });
                      // Land straight in the new row's handle input.
                      window.setTimeout(() => {
                        document.querySelector<HTMLInputElement>(`input[aria-label="${network} handle or URL"]`)?.focus();
                      }, 60);
                    }}
                    className="chip border border-[var(--color-line)] bg-white transition-colors hover:border-[var(--color-ink)] disabled:opacity-40"
                  >
                    + {network}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-xs text-[var(--color-muted)]">Coding and design profiles (LeetCode, HackerRank, Dribbble…) live in each row&apos;s dropdown.</p>
            <div className="mt-2 space-y-2">
              {(resume?.profiles ?? []).map((profile, i) => (
                <div key={i} className="flex gap-2">
                  <select
                    value={KNOWN_NETWORKS.some((n) => n.id === profile.network) ? profile.network : "Other"}
                    onChange={(e) => {
                      const profiles = [...(resume?.profiles ?? [])];
                      const nextNetwork = e.target.value;
                      let nextProfile = { ...profile, network: nextNetwork };
                      // Switching networks recomputes the URL from the handle
                      // (or moves it into the URL slot for Other) so the old
                      // network's link never silently stays in place.
                      if (nextNetwork === "Other") {
                        nextProfile = { ...nextProfile, handle: "", url: profile.url || profile.handle || "" };
                      } else if (profile.handle) {
                        nextProfile = { ...nextProfile, url: profileUrl(nextNetwork, profile.handle) };
                      }
                      profiles[i] = nextProfile;
                      patch({ profiles });
                    }}
                    aria-label="Profile network"
                    className={`${inputCls} max-w-40`}
                  >
                    {KNOWN_NETWORKS.map((n) => (
                      <option key={n.id} value={n.id}>{n.label}</option>
                    ))}
                  </select>
                  <input
                    value={profile.handle || profile.url}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const profiles = [...(resume?.profiles ?? [])];
                      if (/^https?:\/\//i.test(raw.trim()) || profile.network === "Other") {
                        profiles[i] = { ...profile, handle: "", url: raw.trim() };
                      } else {
                        profiles[i] = { ...profile, handle: raw.trim().replace(/^@/, ""), url: profileUrl(profile.network, raw) };
                      }
                      patch({ profiles });
                    }}
                    placeholder={KNOWN_NETWORKS.find((n) => n.id === profile.network)?.placeholder ?? "username or full URL"}
                    aria-label={`${profile.network || "Profile"} handle or URL`}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    aria-label="Remove profile"
                    onClick={() => patch({ profiles: (resume?.profiles ?? []).filter((_, j) => j !== i) })}
                    className="btn-secondary shrink-0 px-3 text-sm"
                  >
                    <Icon name="close" />
                  </button>
                </div>
              ))}
            </div>
            {(resume?.profiles ?? []).length === 0 ? (
              <p className="mt-2 text-xs text-[var(--color-muted)]">No links yet. Add the one that proves your field.</p>
            ) : null}
          </div>
        </div>
      ) : null}

      {fmtBar ? (
        (() => {
          const rich = isRichField(fmtBar.path) && !fmtBar.multi && !fmtBar.caret;
          const bulletMatch = fmtBar.path.match(/^experience\.(\d+)\.bullets\.(\d+)$/);
          const jobMatch = fmtBar.path.match(/^experience\.(\d+)\./);
          const jobIndex = bulletMatch ? Number(bulletMatch[1]) : jobMatch ? Number(jobMatch[1]) : -1;
          const listStyle = jobIndex >= 0 ? (resume.experience[jobIndex]?.list_style ?? "bullets") : "bullets";
          const jobFieldMatch = fmtBar.path.match(/^experience\.(\d+)\.(title|company|dates)$/);
          const jobFieldName = jobFieldMatch?.[2] ?? "title";
          const genericItemMatch = fmtBar.path.match(/^(education|projects|publications|certifications|courses|awards|languages)\.(\d+)(?:\..+)?$/);
          const skillItemMatch = fmtBar.path.match(/^skills\.(\d+)$/);
          const itemList = genericItemMatch
            ? (genericItemMatch[1] as "education" | "projects" | "publications" | "certifications" | "courses" | "awards" | "languages")
            : skillItemMatch ? "skills" : null;
          const itemListName = itemList;
          const itemIndex = genericItemMatch ? Number(genericItemMatch[2]) : skillItemMatch ? Number(skillItemMatch[1]) : -1;
          const stop = (e: React.SyntheticEvent) => e.preventDefault();
          const btn = "flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-2 text-sm transition-colors hover:bg-[var(--color-paper)]";
          return (
            <div
              role="toolbar"
              aria-label="Text formatting and section actions"
              className="toolbar-pop no-print fixed z-40 flex max-w-[calc(100vw-16px)] flex-wrap items-center gap-0.5 rounded-2xl border border-[var(--color-line)] bg-white p-1.5 shadow-xl"
              style={{ top: fmtBar.top, left: fmtBar.left }}
              onMouseDown={stop}
            >
              {rich ? (
                <>
                  <button type="button" aria-label="Bold" title="Bold" onMouseDown={stop} onClick={() => execFormatCommand("bold")} className={btn}><strong>B</strong></button>
                  <button type="button" aria-label="Italic" title="Italic" onMouseDown={stop} onClick={() => execFormatCommand("italic")} className={btn}><em>I</em></button>
                  <button type="button" aria-label="Underline" title="Underline" onMouseDown={stop} onClick={() => execFormatCommand("underline")} className={btn}><span className="underline">U</span></button>
                  <button type="button" aria-label="Clear formatting" title="Clear formatting" onMouseDown={stop} onClick={() => execFormatCommand("removeFormat")} className={`${btn} text-xs font-semibold`}>Clear</button>
                  <span aria-hidden="true" className="mx-0.5 h-6 w-px bg-[var(--color-line)]" />
                </>
              ) : null}
              {fmtBar.path === "summary" && !fmtBar.multi ? (
                <button type="button" onMouseDown={stop} onClick={() => askAboutSelection("summary")} className={`${btn} text-xs font-semibold whitespace-nowrap`}>Polish summary</button>
              ) : null}
              {bulletMatch && !fmtBar.multi ? (
                <>
                  <button type="button" onMouseDown={stop} onClick={() => askAboutSelection("rewrite_bullets")} className={`${btn} text-xs font-semibold whitespace-nowrap`}>Strengthen</button>
                  <button type="button" disabled={Number(bulletMatch[2]) === 0} onMouseDown={stop} onClick={() => { moveBullet(Number(bulletMatch[1]), Number(bulletMatch[2]), -1); setFmtBar(null); }} className={`${btn} text-xs font-semibold whitespace-nowrap disabled:opacity-40`}>Move up</button>
                  <button type="button" disabled={Number(bulletMatch[2]) >= (resume.experience[Number(bulletMatch[1])]?.bullets.length ?? 1) - 1} onMouseDown={stop} onClick={() => { moveBullet(Number(bulletMatch[1]), Number(bulletMatch[2]), 1); setFmtBar(null); }} className={`${btn} text-xs font-semibold whitespace-nowrap disabled:opacity-40`}>Move down</button>
                  <button type="button" onMouseDown={stop} onClick={() => { addBulletBelow(Number(bulletMatch[1]), Number(bulletMatch[2])); setFmtBar(null); }} className={`${btn} text-xs font-semibold whitespace-nowrap`}>Add below</button>
                  <button type="button" onMouseDown={stop} onClick={() => { removeBulletAt(Number(bulletMatch[1]), Number(bulletMatch[2])); setFmtBar(null); }} className={`${btn} text-xs font-semibold text-[var(--color-ember-deep)] whitespace-nowrap`}>Remove</button>
                </>
              ) : null}
              {jobIndex >= 0 ? (
                <button
                  type="button"
                  onMouseDown={stop}
                  onClick={() => toggleListStyle(jobIndex)}
                  aria-pressed={listStyle === "numbers"}
                  title={listStyle === "numbers" ? "Use bullets" : "Use numbered list"}
                  className={`${btn} text-xs font-semibold whitespace-nowrap`}
                >
                  {listStyle === "numbers" ? "Bullets" : "Numbers"}
                </button>
              ) : null}
              {jobFieldMatch && !fmtBar.multi ? (
                <>
                  {/* eslint-disable-next-line react-hooks/refs -- moveJob runs on click only, never during render */}
                  <button type="button" disabled={jobIndex === 0} onMouseDown={stop} onClick={() => { moveJob(jobIndex, -1, jobFieldName); setFmtBar(null); }} className={`${btn} text-xs font-semibold whitespace-nowrap disabled:opacity-40`}>Move job up</button>
                  <button type="button" disabled={jobIndex >= resume.experience.length - 1} onMouseDown={stop} onClick={() => { moveJob(jobIndex, 1, jobFieldName); setFmtBar(null); }} className={`${btn} text-xs font-semibold whitespace-nowrap disabled:opacity-40`}>Move job down</button>
                  <button type="button" onMouseDown={stop} onClick={() => { removeJobAt(jobIndex); setFmtBar(null); }} className={`${btn} text-xs font-semibold text-[var(--color-ember-deep)] whitespace-nowrap`}>Remove job</button>
                </>
              ) : null}
              {fmtBar.path.startsWith("skills.") && !fmtBar.multi ? (
                <button type="button" onMouseDown={stop} onClick={() => askAboutSelection("review")} className={`${btn} text-xs font-semibold whitespace-nowrap`}>Check match</button>
              ) : null}
              {itemList && !fmtBar.multi ? (
                <>
                  {/* eslint-disable-next-line react-hooks/refs -- moveListItem runs on click only, never during render */}
                  <button type="button" disabled={itemIndex === 0} onMouseDown={stop} onClick={() => { if (itemListName) moveListItem(itemListName, itemIndex, -1); setFmtBar(null); }} className={`${btn} text-xs font-semibold whitespace-nowrap disabled:opacity-40`}>Move up</button>
                  <button type="button" disabled={itemIndex >= (resume[itemList] as unknown[]).length - 1} onMouseDown={stop} onClick={() => { if (itemListName) moveListItem(itemListName, itemIndex, 1); setFmtBar(null); }} className={`${btn} text-xs font-semibold whitespace-nowrap disabled:opacity-40`}>Move down</button>
                  <button type="button" onMouseDown={stop} onClick={() => { insertListItemAt(itemList, itemIndex + 1); setFmtBar(null); }} className={`${btn} text-xs font-semibold whitespace-nowrap`}>Add below</button>
                  <button type="button" onMouseDown={stop} onClick={() => { removeListItemAt(itemList, itemIndex); setFmtBar(null); }} className={`${btn} text-xs font-semibold text-[var(--color-ember-deep)] whitespace-nowrap`}>Remove</button>
                </>
              ) : null}
              <button type="button" title="Check the whole resume for buzzwords and bloat" onMouseDown={stop} onClick={() => runClarity()} className={`${btn} text-xs font-semibold whitespace-nowrap`}>Check writing</button>
              <button type="button" onMouseDown={stop} onClick={() => askAboutSelection(null)} className="btn-secondary ml-0.5 min-h-[44px] px-3 py-1.5 text-xs">Ask AI</button>
            </div>
          );
        })()
      ) : null}

      {askPanel ? (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Ask AI"
          tabIndex={-1}
          className="toolbar-pop no-print fixed z-40 flex w-[min(360px,calc(100vw-16px))] max-h-[80vh] flex-col overflow-hidden rounded-2xl border border-[var(--color-line)] bg-white p-3 shadow-xl"
          style={{ top: askPanel.top, left: askPanel.left }}
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-bold">Ask AI <span className="font-normal text-[var(--color-muted)]">near selection</span></p>
            <button type="button" onClick={() => setAskPanel(null)} aria-label="Dismiss Ask AI" className="min-h-[44px] min-w-[44px] rounded-lg px-2 text-sm hover:bg-[var(--color-paper)]">✕</button>
          </div>
          <p className="mt-1 truncate rounded-xl bg-[var(--color-paper)] p-2.5 text-xs" title={askPanel.text}>
            {askPanel.text ? `“${askPanel.text.slice(0, 140)}${askPanel.text.length > 140 ? "…" : ""}”` : "Whole resume"}
          </p>
          <div className="mt-2 min-h-0 flex-1 overflow-auto">
            <AiCopilot
              resume={resume}
              jd={jd}
              company={company}
              role={role}
              focusText={askPanel.text}
              focusTask={askPanel.task}
              bare
              autoRun
              onApplySummary={(text) => { pushUndo("Summary change undone"); patch({ summary: text }); setAskPanel(null); }}
              onApplyBullet={(original, rewrite) => {
                const m = askPanel.path.match(/^experience\.(\d+)\.bullets\.(\d+)$/);
                const matched = m
                  ? resume?.experience[Number(m[1])]?.bullets[Number(m[2])] !== undefined
                  : (resume?.experience.some((j) => j.bullets.includes(original)) ?? false);
                if (!matched) {
                  // Never close as if applied when nothing actually changed.
                  setNotice("That exact line is no longer on the sheet, so nothing was changed. Use Edit my text to place the rewrite by hand.");
                  return;
                }
                pushUndo("AI change undone");
                setVersions(snapshotVersion(resume, "Before Ask AI apply"));
                setResume((current) => {
                  if (!current) return current;
                  const experience = current.experience.map((job, ji) => {
                    if (m) {
                      const tj = Number(m[1]);
                      const tb = Number(m[2]);
                      if (ji !== tj) return job;
                      return { ...job, bullets: job.bullets.map((b, bi) => (bi === tb ? rewrite : b)) };
                    }
                    return { ...job, bullets: job.bullets.map((b) => (b === original ? rewrite : b)) };
                  });
                  return { ...current, experience };
                });
                setAskPanel(null);
              }}
            />
          </div>
          <div className="mt-2 flex shrink-0 gap-2 border-t border-[var(--color-line)] bg-white pt-2">
            <button type="button" onClick={() => setAskPanel(null)} className="btn-secondary min-h-[44px] px-3 py-1.5 text-xs">Keep original</button>
            <button
              type="button"
              onClick={() => {
                const p = askPanel.path;
                endPreviewEdit(true);
                setAskPanel(null);
                if (/^(name|email|phone|location|summary|languages)$/.test(p) || p.includes(".")) {
                  window.setTimeout(() => editPath(p), 60);
                } else {
                  // Section panel (path is the section key): land on its first field.
                  const firstField: Record<string, string> = {
                    contact: "name", summary: "summary", skills: "skills.0",
                    experience: "experience.0.bullets.0", education: "education.0.degree",
                    projects: "projects.0.name", publications: "publications.0.title",
                    more: "languages",
                  };
                  const target = firstField[p];
                  if (target) window.setTimeout(() => editPath(target), 60);
                  else setNotice("Pick a field on the sheet to edit it.");
                }
              }}
              className="btn-secondary min-h-[44px] px-3 py-1.5 text-xs"
            >
              Edit my text
            </button>
          </div>
        </div>
      ) : null}

      {clarityPanel ? (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Clarity check"
          tabIndex={-1}
          className="toolbar-pop no-print fixed z-40 w-[min(360px,calc(100vw-16px))] rounded-2xl border border-[var(--color-line)] bg-white p-3 shadow-xl"
          style={{ top: clarityPanel.top, left: clarityPanel.left, maxHeight: "80vh", overflow: "auto" }}
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-bold">Clarity <span className="font-normal text-[var(--color-muted)]">on demand</span></p>
            <button type="button" onClick={() => setClarityPanel(null)} aria-label="Dismiss clarity" className="min-h-[44px] min-w-[44px] rounded-lg px-2 text-sm hover:bg-[var(--color-paper)]">✕</button>
          </div>
          {clarityBusy ? <p role="status" className="mt-2 text-xs text-[var(--color-muted)]">Checking…</p> : null}
          {!clarityBusy && clarityError ? (
            <div className="mt-2">
              <p role="alert" className="text-xs font-semibold text-[var(--color-ember-deep)]">{clarityError}</p>
              <button type="button" onClick={() => runClarity()} className="btn-secondary mt-2 min-h-[44px] px-3 py-1.5 text-xs">Try again</button>
            </div>
          ) : null}
          {clarityMiss ? <p role="status" className="mt-2 rounded-xl bg-[var(--color-paper)] p-2.5 text-xs">{clarityMiss}</p> : null}
          {!clarityBusy && clarity && clarity.issues.length === 0 ? <p role="status" className="mt-2 text-xs">Reads clean.</p> : null}
          {!clarityBusy && clarity && clarity.issues.length > 0 ? (
            <ul className="mt-2 space-y-2">
              {clarity.issues.slice(0, 6).map((issue, i) => (
                <li key={i} className="rounded-xl bg-[var(--color-paper)] p-2.5 text-[13px]">
                  <button
                    type="button"
                    onClick={() => {
                      if (jumpToBulletText(issue.bullet)) {
                        setClarityMiss(null);
                        setClarityPanel(null);
                      } else {
                        setClarityMiss("Could not find that text on the sheet. It may be in a hidden section.");
                      }
                    }}
                    className="block min-h-[44px] w-full text-left"
                    aria-label={`Go to text: ${issue.bullet.slice(0, 90)}`}
                  >
                    <span className="block truncate text-[var(--color-muted)]">{issue.bullet.slice(0, 90)}</span>
                    <span className="mt-1 block space-y-0.5">
                      {issue.flags.map((flag, j) => (
                        <span key={j} className="block">Check: {flag.message}</span>
                      ))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {showTailor ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Tailor to this job">
          <button type="button" aria-label="Close tailor results" onClick={() => setShowTailor(false)} className="absolute inset-0 cursor-default bg-[var(--color-ink)] opacity-40" />
          <div className="relative max-h-[85vh] w-full max-w-lg overflow-auto rounded-[20px] bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-base font-bold">Tailor to this job</h2>
                <p className="mt-0.5 text-xs text-[var(--color-muted)]">Honest changes for this job post. Nothing invented, you accept per change.</p>
              </div>
              <button type="button" onClick={() => setShowTailor(false)} className="btn-secondary shrink-0 px-3 py-2 text-xs">Done</button>
            </div>
            {error ? <p role="alert" className="mt-3 rounded-xl border-2 border-[var(--color-ember)] px-3 py-2 text-xs text-[var(--color-ember-deep)]">{error}</p> : null}
            {!jd.trim() ? <p className="mt-3 text-xs text-[var(--color-muted)]">Paste the job description above to unlock tailoring.</p> : null}
            {jd.trim() && tailoring && !tailor ? <p role="status" className="mt-3 text-sm text-[var(--color-muted)]">Analyzing…</p> : null}
            {jd.trim() && tailor ? (
              <div className="mt-3 space-y-2">
                <p className="text-xs font-semibold">{tailor.changes.length} proposed changes</p>
                {tailor.changes.length === 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs leading-relaxed text-[var(--color-muted)]">
                      No honest changes found for this job post. Tailor only mirrors wording and skills that are actually in the post, so a very short post gives it nothing to work with. Paste the full job description, or check the score reasons to see what is holding the score back.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowTailor(false);
                          const jdEl = document.getElementById("editor-jd");
                          jdEl?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
                          (jdEl as HTMLTextAreaElement | null)?.focus({ preventScroll: true });
                        }}
                        className="btn-secondary min-h-[44px] px-4 py-2 text-xs"
                      >
                        Paste a fuller job post
                      </button>
                      <Link href="/improve" onClick={() => setShowTailor(false)} className="btn-secondary inline-flex min-h-[44px] items-center px-4 py-2 text-xs">
                        See score reasons
                      </Link>
                    </div>
                  </div>
                ) : null}
                {tailorGroups.map(({ key: group, items }) => (
                  <div key={group} className="space-y-2">
                      <p className="text-[11px] font-bold tracking-widest text-[var(--color-muted)] uppercase">{group} · {items.length}</p>
                      <ul className="space-y-2">
                        {items.map(({ change, i }) => (
                          <li key={i} className="rounded-xl bg-[var(--color-paper)] p-2.5 text-[13px]">
                            <p className="font-bold">{change.where} <span className="font-normal text-[var(--color-muted)]">: {change.why}</span></p>
                            <p className="mt-1 line-through decoration-[var(--color-ember)]">{change.before.slice(0, 140)}</p>
                            <p className="mt-0.5"><Icon name="arrow_forward" /> {change.after.slice(0, 140)}</p>
                            <div className="mt-1.5 flex flex-wrap gap-2">
                              {!((change.type === "bullet" && change.job_index !== undefined && change.bullet_index !== undefined) || change.type === "summary" || change.type === "skills_reorder" || change.type === "skills_spelling") ? (
                                <span className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[var(--color-muted)]">Edit manually in sheet</span>
                              ) : null}
                              <button
                                type="button"
                                style={!((change.type === "bullet" && change.job_index !== undefined && change.bullet_index !== undefined) || change.type === "summary" || change.type === "skills_reorder" || change.type === "skills_spelling") ? { display: "none" } : undefined}
                                onClick={() => {
                                  const handled =
                                    (change.type === "bullet" && change.job_index !== undefined && change.bullet_index !== undefined) ||
                                    change.type === "summary" ||
                                    change.type === "skills_reorder" ||
                                    change.type === "skills_spelling";
                                  if (!handled) {
                                    setNotice("This change needs manual editing. Use View in sheet to make it yourself.");
                                    return;
                                  }
                                  // Stale-proposal guard: View-in-sheet edits (or earlier
                                  // accepts) may have moved the target since Tailor ran.
                                  const plainTailor = (s: string) => s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
                                  let stale = false;
                                  if (change.type === "bullet" && change.job_index !== undefined && change.bullet_index !== undefined) {
                                    const cur = resume.experience[change.job_index]?.bullets[change.bullet_index];
                                    stale = cur === undefined || plainTailor(cur) !== plainTailor(change.before);
                                  } else if (change.type === "summary") {
                                    stale = plainTailor(resume.summary) !== plainTailor(change.before);
                                  } else if (change.type === "skills_reorder" || change.type === "skills_spelling") {
                                    stale = plainTailor(resume.skills.join(", ")) !== plainTailor(change.before);
                                  }
                                  if (stale) {
                                    setNotice("This part of your resume changed since Tailor ran, so this proposal may no longer match. Re-run Tailor to refresh it.");
                                    return;
                                  }
                                  pushUndo("Tailor change undone", tailor);
                                  if (change.type === "bullet" && change.job_index !== undefined && change.bullet_index !== undefined) {
                                    const experience = [...resume.experience];
                                    const bullets = [...experience[change.job_index].bullets];
                                    bullets[change.bullet_index] = change.after;
                                    experience[change.job_index] = { ...experience[change.job_index], bullets };
                                    patch({ experience });
                                  } else if (change.type === "summary") {
                                    patch({ summary: change.after });
                                  } else if (change.type === "skills_reorder" || change.type === "skills_spelling") {
                                    patch({ skills: change.after.split(/,\s*/) });
                                  }
                                  setTailor({ ...tailor, changes: tailor.changes.filter((_, k) => k !== i) });
                                  void api.feedback("rewrite_accepted", change.where.slice(0, 120)).catch(() => undefined);
                                }}
                                className="btn-primary min-h-[44px] px-2.5 py-1 text-xs"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setShowTailor(false);
                                  setTailorReopen(true);
                                  if (change.type === "bullet" && change.job_index !== undefined && change.bullet_index !== undefined) {
                                    editPath(`experience.${change.job_index}.bullets.${change.bullet_index}`, true);
                                  } else if (change.type === "summary") {
                                    editPath("summary", true);
                                  } else {
                                    jumpToBulletText(change.before);
                                  }
                                }}
                                className="btn-secondary min-h-[44px] px-2.5 py-1 text-xs"
                              >
                                View in sheet
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                {tailor.changes.length > 0 ? (
                  <button type="button" onClick={() => { pushUndo("Tailor changes restored", tailor); setTailor(null); setTailorReopen(false); }} className="min-h-[44px] text-xs font-semibold text-[var(--color-ember-deep)] underline underline-offset-2">Dismiss all</button>
                ) : null}
              </div>
            ) : null}
            {jd.trim() && !tailor && !tailoring ? (
              <button type="button" onClick={() => runTailor()} className="btn-primary mt-3 min-h-[44px] px-4 py-2 text-sm">Run tailor</button>
            ) : null}
          </div>
        </div>
      ) : null}

      {showReview ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Review and export">
          <button type="button" aria-label="Close review and export" onClick={() => setShowReview(false)} className="absolute inset-0 cursor-default bg-[var(--color-ink)] opacity-40" />
          <div className="relative max-h-[85vh] w-full max-w-lg overflow-auto rounded-[20px] bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-base font-bold">Review and export</h2>
                <p className="mt-0.5 text-xs text-[var(--color-muted)]">Check the score, then download or share. Nothing here rewrites your resume.</p>
              </div>
              <button type="button" onClick={() => setShowReview(false)} className="btn-secondary shrink-0 px-3 py-2 text-xs">Done</button>
            </div>
            {error ? <p role="alert" className="mt-3 rounded-xl border-2 border-[var(--color-ember)] px-3 py-2 text-xs text-[var(--color-ember-deep)]">{error}</p> : null}
            {visibleScore ? (
              <div className="mt-3 text-sm">
                <p className="font-bold tabular-nums"><span className="font-[family-name:var(--font-display)] text-2xl" style={{ color: scoreColor }}>{visibleScore.score}</span> <span className="text-xs font-normal text-[var(--color-muted)]">/ 100</span></p>
                {scoreStale ? <p role="status" className="mt-1 text-xs font-semibold text-[var(--color-marigold-deep)]">This score is from before your latest edits. It updates automatically in a moment.</p> : null}
                <ul className="mt-2 space-y-2">
                  {visibleScore.dimensions.map((dim) => (
                    <li key={dim.key} className="flex items-baseline justify-between gap-3">
                      <span className="text-[13px]"><strong>{dim.label}</strong> <span className="text-[var(--color-muted)]">: {dim.fix}</span></span>
                      <span className="font-bold tabular-nums">{dim.score}</span>
                    </li>
                  ))}
                </ul>
                <Link href="/improve" className="mt-2 inline-block text-xs font-semibold underline underline-offset-2">Open the full fix list <Icon name="arrow_forward" /></Link>
              </div>
            ) : jd.trim().length >= 80 ? (
              scoreError ? (
                <p role="alert" className="mt-3 text-sm text-[var(--color-ember-deep)]">{scoreError} Close and reopen Review to retry, or edit the resume to trigger a rescore.</p>
              ) : (
                <p role="status" className="mt-3 text-sm text-[var(--color-muted)]">Scoring…</p>
              )
            ) : (
              <p className="mt-3 text-sm text-[var(--color-muted)]">Paste the full job post to check the score. A short snippet scores on almost no keywords. Scoring is always a separate click on the score page.</p>
            )}
            <p role="status" className="mt-3 rounded-xl bg-[var(--color-paper)] p-2.5 text-xs">
              {pageSize} · {formats.find((f) => f.id === formatId)?.name ?? formatId} · {targetPages ? `${targetPages} page${targetPages > 1 ? "s" : ""} budget` : "Free fit"}
              {hiddenSections.length > 0 ? ` · Hidden: ${hiddenSections.map((s) => SECTION_LABELS[s] ?? s).join(", ")}` : ""}
              {planDroppedCount > 0 ? ` · ${planDroppedCount} trimmed to fit` : ""}
            </p>
            {resume.photo ? (
              <div role="note" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--color-paper)] p-2.5 text-xs">
                <span>Sharing includes your photo.</span>
                <button
                  type="button"
                  onClick={() => {
                    setShowReview(false);
                    setMenuSection("contact");
                    setNotice("Use Remove photo here in the contact strip to share without one.");
                    window.setTimeout(() => {
                      previewRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
                      flashSectionNode("contact");
                    }, 80);
                  }}
                  className="min-h-[44px] font-semibold underline underline-offset-2"
                >
                  Open photo controls
                </button>
              </div>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <DownloadMenu
                resume={resume}
                formatId={formatId}
                themeId={themeId}
                jd={jd}
                targetPages={targetPages}
                pageSize={pageSize}
                hiddenSections={hiddenSections}
                sectionOrder={renderOrder}
                onError={setError}
              />
              <input
                type="password"
                value={sharePassword}
                onChange={(e) => setSharePassword(e.target.value)}
                placeholder="Optional share password"
                aria-label="Optional share password"
                autoComplete="off"
                className="field-input max-w-[190px]"
              />
              <button type="button" onClick={() => void createShare()} className="btn-secondary min-h-[44px] px-5 py-2.5 text-sm">
                Share link
              </button>
              <button type="button" onClick={() => exportJSON()} className="btn-secondary min-h-[44px] px-5 py-2.5 text-sm">
                Backup (JSON)
              </button>
            </div>
            {shareUrl ? (
              <div role="status" className="notice-enter mt-3 space-y-1 text-sm">
                <p className="font-semibold"><Icon name="check" /> Share link ready{shareProtected ? " (password-protected: recipients will be prompted)" : ""}:</p>
                <ShareRow url={shareUrl} label={resume?.name ? `Resume: ${resume.name}` : "My resume"} onDismiss={() => setShareUrl(null)} />
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {notice ? (
        <p role="status" aria-live="polite" className="no-print fixed bottom-4 left-4 z-50 max-w-[min(420px,calc(100vw-32px))] rounded-xl border border-[var(--color-line)] bg-white p-3 text-xs shadow-xl">
          {notice}
        </p>
      ) : null}

      {undoToast ? (
        <div role="status" className="no-print fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--color-line)] bg-white py-1.5 pr-1.5 pl-4 shadow-xl">
          <span className="text-xs font-semibold whitespace-nowrap">{undoToast.label}</span>
          <button type="button" onClick={undoLast} className="btn-primary min-h-[44px] px-4 py-1.5 text-xs">Undo</button>
          <button type="button" onClick={() => setUndoToast(null)} aria-label="Dismiss undo" className="min-h-[44px] min-w-[44px] rounded-full px-2 text-sm hover:bg-[var(--color-paper)]">✕</button>
        </div>
      ) : null}

      {tailor && tailorReopen && !showTailor ? (
        <button
          type="button"
          onClick={() => { setShowTailor(true); setTailorReopen(false); }}
          className="btn-primary no-print fixed right-4 bottom-4 z-40 min-h-[44px] px-4 py-2 text-xs shadow-xl"
        >
          Back to tailor results ({tailor.changes.length})
        </button>
      ) : null}

      {showHistory ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Version history">
          <button type="button" aria-label="Close version history" onClick={() => setShowHistory(false)} className="absolute inset-0 cursor-default bg-[var(--color-ink)] opacity-40" />
          <div className="relative max-h-[85vh] w-full max-w-lg overflow-auto rounded-[20px] bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-base font-bold">Version history</h2>
                <p className="mt-0.5 text-xs text-[var(--color-muted)]">Local snapshots. Restore any checkpoint in one click. Snapshots stay in this browser.</p>
              </div>
              <button type="button" onClick={() => setShowHistory(false)} className="btn-secondary shrink-0 px-3 py-2 text-xs">Done</button>
            </div>
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); setVersions(snapshotVersion(resume, versionLabel || `Snapshot ${versions.length + 1}`)); setVersionLabel(""); }}>
              <input value={versionLabel} onChange={(e) => setVersionLabel(e.target.value)} placeholder="Label, e.g. before a big application" aria-label="Snapshot label" className={inputCls} />
              <button
                type="submit"
                className="btn-secondary min-h-[44px] shrink-0 px-3 py-2 text-xs"
              >
                Save snapshot
              </button>
            </form>
            {versions.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {versions.slice(0, 8).map((v) => (
                  <li key={v.id} className="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-paper)] p-2.5 text-xs">
                    <span className="min-w-0"><strong>{v.label}</strong> <span className="text-[var(--color-muted)]">{new Date(v.saved_at).toLocaleString()}</span></span>
                    <button
                      type="button"
                      onClick={() => {
                        pushUndo("Restore undone");
                        setVersions(snapshotVersion(resume, `Before restore ${v.label}`));
                        setResume(normalizeResume(v.resume));
                        setShowHistory(false);
                      }}
                      className="min-h-[44px] shrink-0 px-2 font-semibold underline underline-offset-2"
                    >
                      Restore
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-[var(--color-muted)]">No snapshots yet. Save one before a big change and you can always come back.</p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--color-line)] pt-3">
              <span className="text-xs font-semibold text-[var(--color-muted)]">File backup:</span>
              <button type="button" onClick={() => exportJSON()} className="btn-secondary min-h-[44px] px-3 py-1.5 text-xs">
                Export JSON
              </button>
              <label
                htmlFor="editor-json-input"
                role="button"
                className="btn-secondary inline-flex min-h-[44px] cursor-pointer items-center px-3 py-1.5 text-xs"
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    document.getElementById("editor-json-input")?.click();
                  }
                }}
                tabIndex={0}
              >
                Import JSON
              </label>
              <input
                id="editor-json-input"
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void importJSON(file);
                  e.target.value = "";
                }}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
