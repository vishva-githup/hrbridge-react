"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { UI_SPRING } from "@/lib/motion";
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
// HR BRIDGE LINK (merge): the "Applying to HR Bridge" bar. Shows only when the candidate came from an HR Bridge job.
import { ApplyBar } from "@/components/hrbridge-link/ApplyBar";
import { PageHeader } from "@/components/PageHeader";
import { AiCopilot } from "@/components/AiCopilot";
import { AuthGateFallback, useRequireAuth } from "@/components/RequireAuth";
import { useRouter } from "next/navigation";
import { SuggestInput } from "@/components/SuggestInput";
import { ShareRow } from "@/components/ShareRow";
import { usePreviewEditing } from "@/components/usePreviewEditing";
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

function Section({
  id, title, hint, status, open, onToggle, children,
}: {
  id: string; title: string; hint?: string; status?: string;
  open: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <section id={id} className="card scroll-mt-32 p-6 sm:p-7">
      <h2 className="font-[family-name:var(--font-display)] text-base font-semibold tracking-tight">
        <button
          type="button"
          data-group-header={id}
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={`${id}-body`}
          className="flex w-full items-center gap-3 text-left"
        >
          <span className="min-w-0 flex-1">
            {title}
            {status ? (
              <span className="mt-0.5 block text-xs font-normal text-[var(--color-muted)]">{status}</span>
            ) : null}
          </span>
          <span
            aria-hidden="true"
            className="inline-block shrink-0 text-[var(--color-muted)]"
          >
            <motion.span
              aria-hidden="true"
              className="inline-block"
              animate={{ rotate: open ? 180 : 0 }}
              transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
            >
              <Icon name="arrow_downward" />
            </motion.span>
          </span>
        </button>
      </h2>
      <div id={`${id}-body`} role="region" aria-label={title} className="acc-body" data-open={open ? "true" : "false"}>
        <div>
          {hint ? <p className="mt-2 text-xs text-[var(--color-muted)]">{hint}</p> : null}
          <div className="mt-3 space-y-3">{children}</div>
        </div>
      </div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-[var(--color-muted)]">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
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
        <ul className="mt-2 max-h-44 space-y-1.5 overflow-auto text-[13px]">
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

function StringList({
  values,
  onChange,
  placeholder,
  addLabel,
}: {
  values: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  addLabel: string;
}) {
  return (
    <div className="space-y-2">
      {values.map((value, i) => (
        <div key={i} className="flex gap-2">
          <input
            value={value}
            onChange={(e) => {
              const next = [...values];
              next[i] = e.target.value;
              onChange(next);
            }}
            placeholder={placeholder}
            className={inputCls}
          />
          <button
            type="button"
            aria-label="Remove item"
            onClick={() => onChange(values.filter((_, j) => j !== i))}
            className="btn-secondary shrink-0 px-3 text-sm"
          >
            <Icon name="close" />
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...values, ""])} className="flex items-center gap-1 text-xs font-semibold underline underline-offset-2">
        <Icon name="add" /> {addLabel}
      </button>
    </div>
  );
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
  const [formatId, setFormatId] = useState("bridge");
  const [themeId, setThemeId] = useState("hrbridge");
  const [targetPages, setTargetPages] = useState<number | null>(1);
  const [pageSize, setPageSize] = useState("A4");
  const [pageSizes, setPageSizes] = useState<PageSizeInfo[]>([]);
  const [hiddenSections, setHiddenSections] = useState<string[]>([]);
  const [rendered, setRendered] = useState<RenderResponse | null>(null);
  const [previewEditing, setPreviewEditing] = useState(false);
  const {
    previewRef, editingRef, endPreviewEdit, onPreviewMouseDown, onPreviewKeyDown, onPreviewPaste, onPreviewBlur,
  } = usePreviewEditing({ setResume, previewActive: previewEditing, hasHtml: Boolean(rendered?.html), onEnterEdit: () => setPreviewEditing(true) });
  const [score, setScore] = useState<ATSScore | null>(null);
  const [rewrites, setRewrites] = useState<RewriteResponse | null>(null);
  const [openSuggest, setOpenSuggest] = useState<Record<string, boolean>>({});
  const [summarySuggest, setSummarySuggest] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  // Transient button confirmations: the Save button answers in place
  // ("Saved ✓") instead of failing silently.
  const [justSaved, setJustSaved] = useState(false);
  const [versions, setVersions] = useState<ResumeVersion[]>(() =>
    typeof window === "undefined" ? [] : listVersions(),
  );
  const [clarity, setClarity] = useState<ClarityResponse | null>(null);
  const [tailor, setTailor] = useState<TailorApplyResponse | null>(null);
  const [tailoring, setTailoring] = useState(false);
  const [versionLabel, setVersionLabel] = useState("");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  // Strict single-open accordion: at most one group open, zero allowed for
  // pure preview focus. Sidebar tab + collapse persist per browser.
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [sideTab, setSideTab] = useState<"details" | "formats">(() =>
    typeof window === "undefined" ? "details" : (window.localStorage.getItem("hrbridge.editor_tab") === "formats" ? "formats" : "details"),
  );
  const [sideCollapsed, setSideCollapsed] = useState<boolean>(() =>
    typeof window === "undefined" ? false : window.localStorage.getItem("hrbridge.editor_side") === "collapsed",
  );
  const [mobileView, setMobileView] = useState<"edit" | "preview">("edit");
  const reduceMotion = useReducedMotion();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const loaded = useRef(false);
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
            setFormatId(rec.format_id);
            setThemeId(rec.theme_id);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial is a mount-once snapshot
  }, [authed]);

  // Step order is enforced: with neither a resume nor a JD there is
  // nothing to edit — bounce to the dashboard intake with an explanation.
  useEffect(() => {
    if (!authed) return;
    if (!initial?.resume && !(initial?.jd || "").trim()) {
      router.replace("/dashboard?need=resume");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per auth state
  }, [authed]);

  // Mount gate: resume/JD come from localStorage, which the server never
  // sees — first paint must match the prerender exactly, then hydrate.
  // (rAF, not sync setState: the lint rule bans setState in effect bodies.)
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  // Sidebar tab + collapse persist per browser. Open group follows deep
  // links (#eg-experience): the Score fix list links straight here, opening
  // the right group and landing focus inside it.
  useEffect(() => {
    try {
      window.localStorage.setItem("hrbridge.editor_tab", sideTab);
      window.localStorage.setItem("hrbridge.editor_side", sideCollapsed ? "collapsed" : "open");
    } catch {
      /* private mode: preferences just don't stick */
    }
  }, [sideTab, sideCollapsed]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const hash = window.location.hash.replace("#", "");
    if (!hash.startsWith("eg-")) return;
    const id = hash;
    const t = window.setTimeout(() => {
      setOpenGroup(id);
      setSideCollapsed(false);
      setSideTab("details");
      document.getElementById(id)?.scrollIntoView({ block: "start" });
      document.querySelector<HTMLButtonElement>(`[data-group-header="${id}"]`)?.focus({ preventScroll: true });
    }, 350);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash.startsWith("#eg-")) return;
    const id = requestAnimationFrame(() => {
      if (!resume || !resume.name.trim() || !resume.email.trim()) setOpenGroup("eg-contact");
      else if (summaryWords === 0) setOpenGroup("eg-summary");
      else if (resume.skills.length === 0) setOpenGroup("eg-skills");
      else if (roleCount === 0) setOpenGroup("eg-experience");
      else setOpenGroup("eg-contact");
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial focus only
  }, []);

  const toggleGroup = (id: string) => setOpenGroup((cur) => (cur === id ? null : id));

  // Arrow keys move between group headers (WAI-APG accordion pattern);
  // Enter/Space toggle natively on the button itself.
  const onGroupKeys = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const headers = Array.from(
      document.querySelectorAll<HTMLButtonElement>("[data-group-header]"),
    ).filter((h) => h.offsetParent !== null);
    if (headers.length === 0) return;
    const at = headers.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "ArrowDown" ? (at + 1) % headers.length : (at - 1 + headers.length) % headers.length;
    headers[next].focus();
  };

  const debouncedResume = useDebounced(resume, 600);
  const debouncedJd = useDebounced(jd, 800);

  // Clarity re-checks whenever the debounced resume moves.
  useEffect(() => {
    if (!authed || !resume) return;
    let active = true;
    void api
      .clarity(resume)
      .then((result) => active && setClarity(result))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [debouncedResume, authed]); // eslint-disable-line react-hooks/exhaustive-deps

  // Autosave — the editor never loses work, even offline. Every typed
  // value is also remembered for dropdown suggestions on new resumes.
  useEffect(() => {
    if (!loaded.current || !resume) return;
    saveLocal(resume, jd, company, role);
    rememberResume(resume);
    markMilestone("edited", resumeFingerprint(resume));
    setSavedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
  }, [resume, jd, company, role]);

  // Live preview: debounced render with page-budget fitting. While the
  // user edits inside the preview, fitting is off (null budget) so every
  // line is present and field paths line up with the resume exactly.
  // The preview updates in the async callback below, never sync here.
  useEffect(() => {
    if (!authed || !resume || formats.length === 0) return;
    let active = true;
    void api
      .render(resume, formatId, themeId, previewEditing ? null : targetPages, jd, null, pageSize, hiddenSections)
      .then((result) => {
        if (!active) return;
        // A fresh render replaces the preview DOM. If the user is
        // mid-keystroke, defer this render instead of wiping their edit —
        // their commit or cancel fires a newer render with the final state.
        if (editingRef.current) return;
        setRendered(result);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Preview failed");
      });
    return () => {
      active = false;
    };
  }, [debouncedResume, formatId, themeId, targetPages, previewEditing, pageSize, hiddenSections, debouncedJd, formats.length, authed]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live ATS strip: re-score whenever the debounced resume or JD moves.
  // When the JD is empty there is nothing to score — the display layer
  // hides the strip instead of sync-clearing state here.
  useEffect(() => {
    if (!authed || !resume || !jd.trim()) return;
    let active = true;
    void api
      .score(resume, jd)
      .then((result) => {
        if (active) setScore(result);
      })
      .catch(() => {
        /* score strip is advisory — preview errors already surface */
      });
    return () => {
      active = false;
    };
  }, [debouncedResume, debouncedJd, authed]); // eslint-disable-line react-hooks/exhaustive-deps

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
  }, [debouncedResume, authed]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const patch = (next: Partial<Resume>) => setResume({ ...resume, ...next });


  const acceptVariant = (jobIndex: number, bulletIndex: number, style: string, text: string, original: string) => {
    setResume((current) => {
      if (!current) return current;
      const experience = current.experience.map((job, ji) => {
        if (ji !== jobIndex) return job;
        const bullets = job.bullets.map((b, bi) => (bi === bulletIndex ? text : b));
        return { ...job, bullets };
      });
      return { ...current, experience };
    });
    setOpenSuggest((s) => ({ ...s, [`${jobIndex}:${bulletIndex}`]: false }));
    void api.feedback("rewrite_accepted", original.slice(0, 120)).catch(() => undefined);
    void api.feedback("rewrite_style", style).catch(() => undefined);
  };

  const dismissVariant = (original: string, jobIndex: number, bulletIndex: number) => {
    setOpenSuggest((s) => ({ ...s, [`${jobIndex}:${bulletIndex}`]: false }));
    void api.feedback("rewrite_rejected", original.slice(0, 120)).catch(() => undefined);
  };

  const createShare = async () => {
    if (!resume) return;
    try {
      const out = await api.share(resume, formatId, themeId);
      setShareUrl(`${window.location.origin}/share/${out.token}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Share failed");
    }
  };

  const saveDoc = () => {
    if (!resume) return;
    saveToLibrary({
      id: newLocalId(),
      name: resume.name || `Resume ${todayLabel()}`,
      updated_at: nowIso(),
      company, role, resume, jd,
    });
    setError(null);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 2000);
  };

  const exportJSON = () => {
    const blob = new Blob([JSON.stringify({ resume, jd, company, role, formatId, themeId, pageSize, hiddenSections }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${(resume.name || "resume").replace(/\s+/g, "_").toLowerCase()}.rxresume.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const importJSON = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as { resume?: Resume; jd?: string; company?: string; role?: string; formatId?: string; themeId?: string; pageSize?: string; hiddenSections?: string[] };
      if (!parsed.resume) throw new Error("Not a resume JSON file.");
      setResume(normalizeResume(parsed.resume));
      if (typeof parsed.jd === "string") setJd(parsed.jd);
      if (typeof parsed.company === "string") setCompany(parsed.company);
      if (typeof parsed.role === "string") setRole(parsed.role);
      if (typeof parsed.formatId === "string" && parsed.formatId) setFormatId(parsed.formatId);
      if (typeof parsed.themeId === "string" && parsed.themeId) setThemeId(parsed.themeId);
      if (typeof parsed.pageSize === "string" && parsed.pageSize) setPageSize(parsed.pageSize);
      if (Array.isArray(parsed.hiddenSections)) setHiddenSections(parsed.hiddenSections.filter((s): s is string => typeof s === "string"));
      setVersions(snapshotVersion(normalizeResume(parsed.resume), `Import ${file.name}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    }
  };

  const visibleScore = jd.trim() ? score : null;
  const scoreColor = !visibleScore ? "var(--color-muted)" : visibleScore.verdict === "strong" ? "var(--color-pine)" : visibleScore.verdict === "fair" ? "var(--color-marigold-deep)" : "var(--color-ember)";

  // Status lines: closed groups still communicate, so nothing hides silently.
  const contactStatus = !resume ? "" : [resume.name.trim(), resume.email.trim(), resume.phone.trim()].filter(Boolean).join(" · ") || "Missing name, email and phone";
  const summaryWords = !resume ? 0 : resume.summary.trim().split(/\s+/).filter(Boolean).length;
  const summaryStatus = summaryWords === 0 ? "Empty. Two lines is all it takes" : `${summaryWords} words`;
  const skillsStatus = !resume || resume.skills.length === 0 ? "Empty" : `${resume.skills.length} skills`;
  const roleCount = resume?.experience.length ?? 0;
  const bulletCount = (resume?.experience ?? []).reduce((n, j) => n + (j.bullets?.length ?? 0), 0);
  const expStatus = roleCount === 0 ? "No roles yet" : `${roleCount} role${roleCount === 1 ? "" : "s"} · ${bulletCount} bullets`;
  const eduStatus = !resume || resume.education.length === 0 ? "Empty" : `${resume.education.length} entr${resume.education.length === 1 ? "y" : "ies"}`;
  const projStatus = !resume || resume.projects.length === 0 ? "Empty" : `${resume.projects.length} project${resume.projects.length === 1 ? "" : "s"}`;
  const extraCount = (resume?.publications.length ?? 0) + (resume?.certifications.length ?? 0) + (resume?.courses.length ?? 0) + (resume?.awards.length ?? 0) + (resume?.languages.length ?? 0);
  const moreStatus = extraCount === 0 ? "Nothing added" : `${extraCount} items`;
  const versionStatus = versions.length === 0 ? "No snapshots yet" : `${versions.length} snapshot${versions.length === 1 ? "" : "s"}`;
  const clarityStatus = !clarity ? "" : clarity.issues.length === 0 ? "Reads clean" : `${clarity.issues.length} flags`;
  const tailorStatus = !jd.trim() ? "Paste a job post to unlock" : tailor ? `${tailor.changes.length} proposed` : "Not run yet";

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
      <div className="no-print">
        <PageHeader
          eyebrow="The atelier"
          title="Live editor"
          description={<>Type on the left, watch the right. Every keystroke autosaves{savedAt ? <> (saved <Icon name="check" /> {savedAt})</> : ". Nothing here can be lost"}.</>}
          step="Step 3 of 4 · Edit"
          accent="pine"
          actions={<>
        <div
          className="chip font-bold tabular-nums"
          style={{ background: `${scoreColor}1a`, color: scoreColor }}
          role={visibleScore ? "status" : undefined}
          aria-live="polite"
        >
          {visibleScore ? `ATS ${visibleScore.score}/100` : jd.trim() ? "Scoring…" : "Paste a JD for live ATS"}
        </div>
        <DownloadMenu
          resume={resume}
          formatId={formatId}
          themeId={themeId}
          jd={jd}
          targetPages={targetPages}
          pageSize={pageSize}
          hiddenSections={hiddenSections}
          onError={setError}
        />
        <button onClick={saveDoc} className="btn-secondary px-5 py-2.5 text-sm">
          {justSaved ? "Saved ✓" : "Save"}
        </button>
        <button onClick={() => void createShare()} className="btn-secondary px-5 py-2.5 text-sm">
          Share link
        </button>
          </>}
        />
      </div>

      {/* HR BRIDGE LINK (merge): apply bar. Same format/theme/page settings as the Download button above. */}
      <ApplyBar
        resume={resume}
        formatId={formatId}
        themeId={themeId}
        formatName={formats.find((f) => f.id === formatId)?.name}
        jd={jd}
        targetPages={targetPages}
        pageSize={pageSize}
        hiddenSections={hiddenSections}
        atsScore={visibleScore?.score ?? null}
      />

      {shareUrl ? (
        <div role="status" className="notice-enter no-print card space-y-1 p-4 text-sm">
          <p className="font-semibold"><Icon name="check" /> Share link ready:</p>
          <ShareRow url={shareUrl} label={resume?.name ? `Resume: ${resume.name}` : "My resume"} onDismiss={() => setShareUrl(null)} />
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="rounded-xl border-2 border-[var(--color-ember)] bg-white px-4 py-3 text-sm text-[var(--color-ember-deep)]">
          {error}
        </div>
      ) : null}

      <div className="no-print card grid gap-3 p-4 sm:grid-cols-3" aria-label="What you're applying to">
        <Field label="Company"><input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Google, McKinsey…" className={inputCls} /></Field>
        <Field label="Role"><input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Senior Product Analyst" className={inputCls} /></Field>
        <Field label="Page budget: JD-priority fit">
          <select value={targetPages === null ? "free" : String(targetPages)} onChange={(e) => setTargetPages(e.target.value === "free" ? null : Number(e.target.value))} className={inputCls}>
            <option value="1">1 page (recruiter standard)</option>
            <option value="2">2 pages (experienced)</option>
            <option value="3">3 pages (federal / academic)</option>
            <option value="free">Free (no trimming)</option>
          </select>
        </Field>
        <div className="sm:col-span-3">
          <Field label="Job description (drives score + fit)">
            <input value={jd} onChange={(e) => setJd(e.target.value)} placeholder="Paste the job post…" className={inputCls} />
          </Field>
        </div>
      </div>

      <div className="no-print mt-5 flex flex-wrap items-center gap-2" role="group" aria-label="Sidebar view">
        <div className="flex rounded-full border border-[var(--color-line)] bg-white p-1" role="tablist" aria-label="Sidebar tabs">
          {(["details", "formats"] as const).map((tab) => {
            const selected = sideTab === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => { setSideTab(tab); setSideCollapsed(false); }}
                className="relative flex min-h-[44px] items-center rounded-full px-4 py-2 text-sm font-semibold transition-colors"
                style={selected ? { color: "#fff" } : { color: "var(--color-ink)" }}
              >
                {selected ? (
                  reduceMotion ? (
                    <span aria-hidden="true" className="absolute inset-0 rounded-full" style={{ background: "var(--color-pine)" }} />
                  ) : (
                    <motion.span
                      aria-hidden="true"
                      layoutId="side-tab-thumb"
                      className="absolute inset-0 rounded-full"
                      style={{ background: "var(--color-pine)" }}
                      transition={UI_SPRING}
                    />
                  )
                ) : null}
                <span className="relative z-10">{tab === "details" ? "Details" : "Formats"}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setSideCollapsed((v) => !v)}
          aria-expanded={!sideCollapsed}
          className="btn-secondary px-4 py-2 text-sm"
        >
          {sideCollapsed ? "Show sidebar" : "Focus preview"}
        </button>
        <div className="ml-auto flex rounded-full border border-[var(--color-line)] bg-white p-1 lg:hidden" role="group" aria-label="Edit or preview">
          {(["edit", "preview"] as const).map((view) => {
            const selected = mobileView === view;
            return (
              <button
                key={view}
                type="button"
                aria-pressed={selected}
                onClick={() => setMobileView(view)}
                className="relative flex min-h-[44px] items-center rounded-full px-4 py-2 text-sm font-semibold transition-colors"
                style={selected ? { color: "#fff" } : { color: "var(--color-ink)" }}
              >
                {selected ? (
                  reduceMotion ? (
                    <span aria-hidden="true" className="absolute inset-0 rounded-full" style={{ background: "var(--color-pine)" }} />
                  ) : (
                    <motion.span
                      aria-hidden="true"
                      layoutId="view-tab-thumb"
                      className="absolute inset-0 rounded-full"
                      style={{ background: "var(--color-pine)" }}
                      transition={UI_SPRING}
                    />
                  )
                ) : null}
                <span className="relative z-10">{view === "edit" ? "Edit" : "Preview"}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div
        className={`editor-full mt-5 grid grid-cols-[minmax(0,1fr)] items-start gap-5 ${sideCollapsed ? "lg:grid-cols-[minmax(0,1fr)]" : "lg:grid-cols-[400px_minmax(0,1fr)]"}`}
        onKeyDown={onGroupKeys}
      >
        {/* Mobile swaps panes with a short cross-fade (fade only — full-screen
            travel would read as a slide deck). Desktop shows both panes, so
            the toggle that changes this key isn't rendered there. */}
        <motion.div
          key={`edit-${mobileView}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduceMotion ? 0.15 : 0.2 }}
          className={`editor-side no-print space-y-4 lg:col-start-1 lg:row-start-1 ${sideTab !== "details" || sideCollapsed || mobileView !== "edit" ? "hidden" : ""}`}
        >
          <div className="card p-4">
            <p className="text-xs font-semibold text-[var(--color-muted)]">
              SECTIONS ON THIS RESUME <span className="font-normal">(uncheck to hide a section from preview, DOCX and the page budget)</span>
            </p>
            <ul className="mt-2 divide-y divide-[var(--color-line)] rounded-2xl border border-[var(--color-line)] bg-white">
              {HIDEABLE_SECTIONS.map((key) => {
                const visible = !hiddenSections.includes(key);
                return (
                  <li key={key}>
                    <label className="flex min-h-[44px] cursor-pointer items-center gap-3 px-3 py-2 transition-colors hover:bg-[var(--color-paper)] has-focus-visible:outline-2 has-focus-visible:outline-offset-[-2px] has-focus-visible:outline-[var(--color-focus)]">
                      <input
                        type="checkbox"
                        checked={visible}
                        onChange={() => setHiddenSections(visible ? [...hiddenSections, key] : hiddenSections.filter((k) => k !== key))}
                        className="h-5 w-5 shrink-0 accent-[#046bd2]"
                        aria-label={`${SECTION_LABELS[key] ?? key} section visible`}
                      />
                      <span className="text-sm font-semibold text-[var(--color-ink)]">{SECTION_LABELS[key] ?? key}</span>
                      <span className="ml-auto text-xs text-[var(--color-muted)]">{visible ? "Shown" : "Hidden"}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
            {hiddenSections.length > 0 ? (
              <p className="mt-2 text-xs text-[var(--color-muted)]">Hidden: {hiddenSections.map((k) => SECTION_LABELS[k] ?? k).join(", ")}. Excluded before page-fit, so the fitter never spends budget on them.</p>
            ) : null}
          </div>

          <Section id="eg-contact" title="Contact" hint="Parsers and ATS read exactly these fields." status={contactStatus} open={openGroup === "eg-contact"} onToggle={() => toggleGroup("eg-contact")}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Full name"><input value={resume.name} onChange={(e) => patch({ name: e.target.value })} className={inputCls} /></Field>
              <Field label="Email"><input value={resume.email} onChange={(e) => patch({ email: e.target.value })} className={inputCls} /></Field>
              <Field label="Phone"><input value={resume.phone} onChange={(e) => patch({ phone: e.target.value })} className={inputCls} /></Field>
              <Field label="Location"><SuggestInput value={resume.location} onChange={(next) => patch({ location: next })} kind="location" placeholder="Pune, Maharashtra" className={inputCls} /></Field>
              <Field label="LinkedIn"><input value={resume.linkedin} onChange={(e) => patch({ linkedin: e.target.value })} className={inputCls} /></Field>
              <Field label="Website / portfolio"><input value={resume.website} onChange={(e) => patch({ website: e.target.value })} className={inputCls} /></Field>
              <Field label="Google Scholar"><input value={resume.google_scholar} onChange={(e) => patch({ google_scholar: e.target.value })} className={inputCls} /></Field>
              <Field label="ORCID"><input value={resume.orcid} onChange={(e) => patch({ orcid: e.target.value })} className={inputCls} /></Field>
            </div>
            <div className="pt-1">
              <p className="text-xs font-semibold text-[var(--color-muted)]">
                Links and socials <span className="font-normal">(GitHub, YouTube, Instagram, Facebook, TikTok, X, and more. One link beats three)</span>
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {["GitHub", "LeetCode", "HackerRank"].map((network) => (
                  <button
                    key={network}
                    type="button"
                    disabled={resume.profiles.some((p) => p.network === network)}
                    onClick={() => patch({ profiles: [...resume.profiles, { network, handle: "", url: "" }] })}
                    className="chip border border-[var(--color-line)] bg-white transition-colors hover:border-[var(--color-ink)] disabled:opacity-40"
                  >
                    + {network}
                  </button>
                ))}
                {["YouTube", "Instagram", "Facebook", "TikTok", "X"].map((network) => (
                  <button
                    key={network}
                    type="button"
                    disabled={resume.profiles.some((p) => p.network === network)}
                    onClick={() => patch({ profiles: [...resume.profiles, { network, handle: "", url: "" }] })}
                    className="chip border border-[var(--color-line)] bg-white transition-colors hover:border-[var(--color-ink)] disabled:opacity-40"
                  >
                    + {network}
                  </button>
                ))}
              </div>
              <div className="mt-2 space-y-2">
                {resume.profiles.map((profile, i) => (
                  <div key={i} className="flex gap-2">
                    <select
                      value={KNOWN_NETWORKS.some((n) => n.id === profile.network) ? profile.network : "Other"}
                      onChange={(e) => {
                        const profiles = [...resume.profiles];
                        profiles[i] = { ...profile, network: e.target.value };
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
                        const profiles = [...resume.profiles];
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
                      onClick={() => patch({ profiles: resume.profiles.filter((_, j) => j !== i) })}
                      className="btn-secondary shrink-0 px-3 text-sm"
                    >
                      <Icon name="close" />
                    </button>
                  </div>
                ))}
              </div>
              {resume.profiles.length === 0 ? (
                <p className="mt-1.5 text-xs text-[var(--color-muted)]">No links yet. Add the one that proves your field. It renders in the header of every format.</p>
              ) : null}
            </div>
          </Section>

          <Section id="eg-summary" title="Summary" hint="Two lines, facts only. Or take the AI draft." status={summaryStatus} open={openGroup === "eg-summary"} onToggle={() => toggleGroup("eg-summary")}>
            <textarea value={resume.summary} onChange={(e) => patch({ summary: e.target.value })} rows={4} aria-label="Professional summary" className={inputCls} />
            {rewrites?.summary && rewrites.summary !== resume.summary ? (
              <div>
                {!summarySuggest ? (
                  <button type="button" onClick={() => setSummarySuggest(true)} className="btn-secondary px-3 py-1.5 text-xs">
                    ✨ AI summary available: view
                  </button>
                ) : (
                  <div className="rounded-xl bg-[var(--color-paper)] p-3 text-sm">
                    <p>{rewrites.summary}</p>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={() => { patch({ summary: rewrites.summary }); setSummarySuggest(false); void api.feedback("rewrite_accepted", "summary").catch(() => undefined); }}
                        className="btn-primary px-3 py-1.5 text-xs"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => { setSummarySuggest(false); void api.feedback("rewrite_rejected", "summary").catch(() => undefined); }}
                        className="btn-secondary px-3 py-1.5 text-xs"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </Section>

          <Section id="eg-skills" title="Skills" hint="Comma or one-per-line. Mirrors into the preview instantly." status={skillsStatus} open={openGroup === "eg-skills"} onToggle={() => toggleGroup("eg-skills")}>
            <textarea
              value={resume.skills.join(", ")}
              onChange={(e) => patch({ skills: e.target.value.split(/[,|\n]/).map((s) => s.trim()).filter(Boolean) })}
              rows={2}
              aria-label="Skills list"
              placeholder="SQL, Python, dbt, stakeholder management…"
              className={inputCls}
            />
            {visibleScore && visibleScore.missing_keywords.length + visibleScore.missing_skills.length > 0 ? (
              <div className="rounded-xl bg-[var(--color-paper)] p-3">
                <p className="text-xs font-bold tracking-wide text-[var(--color-muted)] uppercase">Missing: tap to add to skills:</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {Array.from(new Set([...visibleScore.missing_skills, ...visibleScore.missing_keywords])).slice(0, 12).map((kw) => (
                  <button
                    key={kw}
                    type="button"
                    onClick={() => {
                      if (!resume.skills.some((s) => s.toLowerCase() === kw.toLowerCase())) {
                        patch({ skills: [...resume.skills, kw] });
                        void api.feedback("keyword_added", kw).catch(() => undefined);
                      }
                    }}
                    className="chip border-2 border-[var(--color-ember)] bg-white text-[var(--color-ember-deep)] transition-colors hover:bg-[var(--color-paper)]"
                  >
                    + {kw}
                  </button>
                ))}
                </div>
                <p className="mt-2 text-xs text-[var(--color-muted)]">Only add terms you can defend in an interview. Stuffed keywords fail the human round even when they pass the parser.</p>
              </div>
            ) : null}
          </Section>

          <Section id="eg-experience" title="Experience" hint="Per-bullet AI: metric-first (XYZ) vs verb-first. Accept keeps learning your taste." status={expStatus} open={openGroup === "eg-experience"} onToggle={() => toggleGroup("eg-experience")}>
            <div className="space-y-4">
              {resume.experience.map((job, ji) => (
                <div key={ji} className="rounded-2xl border border-[var(--color-line)] p-3">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <SuggestInput value={job.title} onChange={(next) => {
                      const experience = [...resume.experience];
                      experience[ji] = { ...job, title: next };
                      patch({ experience });
                    }} kind="title" placeholder="Title" ariaLabel={`Job ${ji + 1} title`} className={inputCls} />
                    <SuggestInput value={job.company} onChange={(next) => {
                      const experience = [...resume.experience];
                      experience[ji] = { ...job, company: next };
                      patch({ experience });
                    }} kind="company" placeholder="Company" ariaLabel={`Job ${ji + 1} company`} className={inputCls} />
                  </div>
                  <input value={job.dates} onChange={(e) => {
                    const experience = [...resume.experience];
                    experience[ji] = { ...job, dates: e.target.value };
                    patch({ experience });
                  }} placeholder="Dates (e.g. 2021 to present)" className={`${inputCls} mt-2`} />
                  <div className="mt-2 space-y-2">
                    {job.bullets.map((bullet, bi) => {
                      const key = `${ji}:${bi}`;
                      const suggestion = rewriteByOriginal.get(bullet);
                      const open = openSuggest[key] ?? false;
                      return (
                        <div key={bi}>
                          <div className="flex gap-2">
                            <textarea
                              value={bullet}
                              onChange={(e) => {
                                const experience = [...resume.experience];
                                const bullets = [...job.bullets];
                                bullets[bi] = e.target.value;
                                experience[ji] = { ...job, bullets };
                                patch({ experience });
                              }}
                              rows={2}
                              aria-label={`Job ${ji + 1} bullet ${bi + 1}`}
                              className={inputCls}
                            />
                            <button
                              type="button"
                              aria-label="Remove bullet"
                              onClick={() => {
                                const experience = [...resume.experience];
                                experience[ji] = { ...job, bullets: job.bullets.filter((_, k) => k !== bi) };
                                patch({ experience });
                              }}
                              className="btn-secondary h-fit shrink-0 px-3 text-sm"
                            >
                              <Icon name="close" />
                            </button>
                          </div>
                          {suggestion ? (
                            <div className="mt-1">
                              {!open ? (
                                <button
                                  type="button"
                                  onClick={() => setOpenSuggest((s) => ({ ...s, [key]: true }))}
                                  className="text-xs font-semibold text-[var(--color-pine-deep)] underline underline-offset-2"
                                >
                                  ✨ {suggestion.variants.length} AI rewrites: view
                                </button>
                              ) : (
                                <div className="space-y-2 rounded-xl bg-[var(--color-paper)] p-2.5">
                                  {suggestion.variants.map((v) => (
                                    <div key={v.style} className="rounded-lg bg-white p-2 text-[13px] shadow-sm">
                                      <p><span className="mr-1 rounded bg-black/5 px-1.5 py-0.5 text-[11px] font-bold">{v.style}</span>{v.text}</p>
                                      <div className="mt-1.5 flex gap-2">
                                        <button type="button" onClick={() => acceptVariant(ji, bi, v.style, v.text, bullet)} className="btn-primary px-2.5 py-1 text-xs">Accept</button>
                                        <button type="button" onClick={() => dismissVariant(bullet, ji, bi)} className="btn-secondary px-2.5 py-1 text-xs">Dismiss</button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          const experience = [...resume.experience];
                          experience[ji] = { ...job, bullets: [...job.bullets, ""] };
                          patch({ experience });
                        }}
                        className="text-xs font-semibold underline underline-offset-2"
                      >
                        + Bullet
                      </button>
                      <button
                        type="button"
                        onClick={() => patch({ experience: resume.experience.filter((_, k) => k !== ji) })}
                        className="text-xs font-semibold text-[var(--color-ember-deep)] underline underline-offset-2"
                      >
                        Remove job
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => patch({ experience: [...resume.experience, { title: "", company: "", dates: "", bullets: [""] }] })}
                className="btn-secondary px-4 py-2 text-sm"
              >
                + Add job
              </button>
            </div>
          </Section>

          <Section id="eg-education" title="Education" status={eduStatus} open={openGroup === "eg-education"} onToggle={() => toggleGroup("eg-education")}>
            <div className="space-y-2">
              {resume.education.map((edu, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <SuggestInput value={edu.degree} onChange={(next) => {
                    const education = [...resume.education];
                    education[i] = { ...edu, degree: next };
                    patch({ education });
                  }} kind="degree" placeholder="Degree" ariaLabel={`Education ${i + 1} degree`} className={inputCls} />
                  <SuggestInput value={edu.school} onChange={(next) => {
                    const education = [...resume.education];
                    education[i] = { ...edu, school: next };
                    patch({ education });
                  }} kind="school" placeholder="School" ariaLabel={`Education ${i + 1} school`} className={inputCls} />
                  <div className="flex gap-2">
                    <input value={edu.dates} onChange={(e) => {
                      const education = [...resume.education];
                      education[i] = { ...edu, dates: e.target.value };
                      patch({ education });
                    }} placeholder="Year" className={inputCls} />
                    <button type="button" aria-label="Remove education" onClick={() => patch({ education: resume.education.filter((_, k) => k !== i) })} className="btn-secondary shrink-0 px-3 text-sm"><Icon name="close" /></button>
                  </div>
                </div>
              ))}
              <button type="button" onClick={() => patch({ education: [...resume.education, { degree: "", school: "", dates: "" }] })} className="text-xs font-semibold underline underline-offset-2">+ Add education</button>
            </div>
          </Section>

          <Section id="eg-projects" title="Projects" status={projStatus} open={openGroup === "eg-projects"} onToggle={() => toggleGroup("eg-projects")}>
            <div className="space-y-2">
              {resume.projects.map((project, i) => (
                <div key={i} className="flex gap-2">
                  <div className="flex-1 space-y-2">
                    <input value={project.name} onChange={(e) => {
                      const projects = [...resume.projects];
                      projects[i] = { ...project, name: e.target.value };
                      patch({ projects });
                    }} placeholder="Project name" className={inputCls} />
                    <input value={project.detail} onChange={(e) => {
                      const projects = [...resume.projects];
                      projects[i] = { ...project, detail: e.target.value };
                      patch({ projects });
                    }} placeholder="One-line outcome + metric" className={inputCls} />
                  </div>
                  <button type="button" aria-label="Remove project" onClick={() => patch({ projects: resume.projects.filter((_, k) => k !== i) })} className="btn-secondary h-fit shrink-0 px-3 text-sm"><Icon name="close" /></button>
                </div>
              ))}
              <button type="button" onClick={() => patch({ projects: [...resume.projects, { name: "", detail: "" }] })} className="text-xs font-semibold underline underline-offset-2">+ Add project</button>
            </div>
          </Section>

          <Section id="eg-publications" title="Publications" hint="Shown on academic formats (Sydney, Geneva, Oxford)." status={!resume || resume.publications.length === 0 ? "None added" : `${resume.publications.length} listed`} open={openGroup === "eg-publications"} onToggle={() => toggleGroup("eg-publications")}>
            <div className="space-y-2">
              {resume.publications.map((pub, i) => (
                <div key={i} className="rounded-2xl border border-[var(--color-line)] p-3">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input value={pub.title} onChange={(e) => {
                      const publications = [...resume.publications];
                      publications[i] = { ...pub, title: e.target.value };
                      patch({ publications });
                    }} placeholder="Paper / article title" className={inputCls} />
                    <input value={pub.venue} onChange={(e) => {
                      const publications = [...resume.publications];
                      publications[i] = { ...pub, venue: e.target.value };
                      patch({ publications });
                    }} placeholder="Venue / journal" className={inputCls} />
                    <input value={pub.year} onChange={(e) => {
                      const publications = [...resume.publications];
                      publications[i] = { ...pub, year: e.target.value };
                      patch({ publications });
                    }} placeholder="Year" className={inputCls} />
                    <input value={pub.url} onChange={(e) => {
                      const publications = [...resume.publications];
                      publications[i] = { ...pub, url: e.target.value };
                      patch({ publications });
                    }} placeholder="Link (optional)" className={inputCls} />
                  </div>
                  <button type="button" onClick={() => patch({ publications: resume.publications.filter((_, k) => k !== i) })} className="mt-2 text-xs font-semibold text-[var(--color-ember-deep)] underline underline-offset-2">Remove</button>
                </div>
              ))}
              <button type="button" onClick={() => patch({ publications: [...resume.publications, { title: "", venue: "", year: "", url: "" }] })} className="text-xs font-semibold underline underline-offset-2">+ Add publication</button>
            </div>
          </Section>

          <Section id="eg-more" title="More signals" hint="Certifications, courses, awards, languages." status={moreStatus} open={openGroup === "eg-more"} onToggle={() => toggleGroup("eg-more")}>
            <Field label="Certifications"><StringList values={resume.certifications} onChange={(certifications) => patch({ certifications })} placeholder="AWS Solutions Architect…" addLabel="Add certification" /></Field>
            <Field label="Courses"><StringList values={resume.courses} onChange={(courses) => patch({ courses })} placeholder="Machine Learning Specialization…" addLabel="Add course" /></Field>
            <Field label="Awards"><StringList values={resume.awards} onChange={(awards) => patch({ awards })} placeholder="Hackathon winner, 2024…" addLabel="Add award" /></Field>
            <Field label="Languages"><StringList values={resume.languages} onChange={(languages) => patch({ languages })} placeholder="English (fluent), Hindi (native)…" addLabel="Add language" /></Field>
          </Section>

          <Section id="eg-versions" title="Version history" hint="Local snapshots. Restore any checkpoint in one click. Server accounts arrive in the next slice." status={versionStatus} open={openGroup === "eg-versions"} onToggle={() => toggleGroup("eg-versions")}>
            <div className="flex gap-2">
              <input value={versionLabel} onChange={(e) => setVersionLabel(e.target.value)} placeholder="Label, e.g. before FAANG tailoring" className={inputCls} />
              <button
                type="button"
                onClick={() => setVersions(snapshotVersion(resume, versionLabel || `Snapshot ${versions.length + 1}`))}
                className="btn-secondary shrink-0 px-3 py-2 text-xs"
              >
                Save snapshot
              </button>
            </div>
            {versions.length > 0 ? (
              <ul className="space-y-2">
                {versions.slice(0, 8).map((v) => (
                  <li key={v.id} className="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-paper)] p-2.5 text-xs">
                    <span className="min-w-0"><strong>{v.label}</strong> <span className="text-[var(--color-muted)]">{new Date(v.saved_at).toLocaleString()}</span></span>
                    <button
                      type="button"
                      onClick={() => {
                        setVersions(snapshotVersion(resume, `Before restore ${v.label}`));
                        setResume(normalizeResume(v.resume));
                      }}
                      className="shrink-0 font-semibold underline underline-offset-2"
                    >
                      Restore
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[var(--color-muted)]">No snapshots yet. Save one before a big change and you can always come back.</p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-semibold text-[var(--color-muted)]">File backup:</span>
              <button type="button" onClick={() => exportJSON()} className="btn-secondary px-3 py-1.5 text-xs">
                Export JSON
              </button>
              <label
                htmlFor="editor-json-input"
                className="btn-secondary cursor-pointer px-3 py-1.5 text-xs"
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
          </Section>

        </motion.div>

        <div className={`editor-side no-print space-y-4 lg:col-start-1 lg:row-start-1 ${sideTab !== "formats" || sideCollapsed || mobileView !== "edit" ? "hidden" : ""}`}>
          <div className="card space-y-4 p-5">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-base font-bold">Look and paper</h2>
              <p className="mt-0.5 text-xs text-[var(--color-muted)]">The preview updates instantly. What you see is what the download carries.</p>
            </div>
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
              Open the format gallery <Icon name="arrow_forward" />
            </Link>
          </div>
        </div>

        <motion.div
          key={`preview-${mobileView}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduceMotion ? 0.15 : 0.2 }}
          className={`editor-preview-col lg:col-start-2 lg:row-start-1 lg:row-span-2 ${mobileView !== "preview" ? "hidden lg:block" : ""}`}
        >
          <section aria-label="Live resume preview" className={`card resume-sheet overflow-x-auto ${previewEditing ? "preview-editing" : ""}`}>
            <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-line)] px-5 py-3">
              <p className="text-xs font-bold tracking-widest text-[var(--color-ink-soft)] uppercase">
                Live preview: {formats.find((f) => f.id === formatId)?.name ?? formatId}
              </p>
              <div className="flex items-center gap-2">
                {previewEditing ? (
                  <span className="chip" style={{ background: "var(--color-marigold-deep)", color: "#fff" }}>editing full text · cuts hidden</span>
                ) : rendered?.fitted ? (
                  <span className="chip" style={{ background: "var(--color-pine)", color: "#fff" }}>fit to {targetPages}p · {rendered.page_size}</span>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    endPreviewEdit(true);
                    setPreviewEditing((v) => !v);
                  }}
                  aria-pressed={previewEditing}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  {previewEditing ? "Done editing" : "Edit in preview"}
                </button>
              </div>
            </div>
            {previewEditing ? (
              <p className="no-print border-b border-[var(--color-line)] bg-[var(--color-paper)] px-5 py-2 text-xs text-[var(--color-muted)]">
                Click any text to edit it in place. <strong>Enter</strong> saves, <strong>Esc</strong> cancels. Deletion stays in the sidebar.
              </p>
            ) : null}
            <div
              ref={previewRef}
              className="bg-white p-5 sm:p-8"
              onMouseDown={onPreviewMouseDown}
              onBlur={onPreviewBlur}
              onKeyDown={onPreviewKeyDown}
              onPaste={onPreviewPaste}
            >
              {rendered?.html ? (
                <div dangerouslySetInnerHTML={{ __html: rendered.html }} />
              ) : (
                <div className="h-96 animate-pulse rounded-xl bg-[var(--color-paper-deep)]" role="status" aria-busy="true" aria-label="Loading preview" />
              )}
            </div>
          </section>
          {rendered?.plan ? (
            <OverflowPanel
              plan={rendered.plan}
              targetPages={targetPages}
              hiddenSections={hiddenSections}
              onHide={(section) => setHiddenSections((prev) => (prev.includes(section) ? prev : [...prev, section]))}
            />
          ) : null}
        </motion.div>

        <div className={`editor-side no-print space-y-4 lg:col-start-1 lg:row-start-2 ${sideTab !== "details" || sideCollapsed || mobileView !== "edit" ? "hidden" : ""}`}>
          {clarity && clarity.issues.length > 0 ? (
            <Section id="eg-clarity" title="Clarity check" hint={`${clarity.checked} bullets scanned: buzzwords, bloat, passive openers. The ATS score never sees these; humans always do.`} status={clarityStatus} open={openGroup === "eg-clarity"} onToggle={() => toggleGroup("eg-clarity")}>
              <ul className="space-y-2">
                {clarity.issues.slice(0, 6).map((issue, i) => (
                  <li key={i} className="rounded-xl bg-[var(--color-paper)] p-3 text-[13px]">
                    <p className="truncate text-[var(--color-muted)]">“{issue.bullet.slice(0, 90)}…”</p>
                    <ul className="mt-1 space-y-0.5">
                      {issue.flags.map((flag, j) => (
                        <li key={j}>⚠ {flag.message}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
              {clarity.meta.map((m) => (
                <p key={m.code} className="text-xs text-[var(--color-muted)]">⚠ {m.message}</p>
              ))}
            </Section>
          ) : null}

          <Section id="eg-tailor" title="One-click tailor" hint="Proposes honest changes for this JD: mirrored spellings, reordered skills, tightened bullets. Nothing invented; you accept per change." status={tailorStatus} open={openGroup === "eg-tailor"} onToggle={() => toggleGroup("eg-tailor")}>
            {!jd.trim() ? (
              <p className="text-xs text-[var(--color-muted)]">Paste the job description above to unlock tailoring.</p>
            ) : tailor ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold">{tailor.changes.length} proposed changes · recommended {tailor.recommendation.format_id} + {tailor.recommendation.theme_id}</p>
                <ul className="max-h-72 space-y-2 overflow-auto">
                  {tailor.changes.map((change, i) => (
                    <li key={i} className="rounded-xl bg-[var(--color-paper)] p-2.5 text-[13px]">
                      <p className="font-bold">{change.where} <span className="font-normal text-[var(--color-muted)]">: {change.why}</span></p>
                      <p className="mt-1 line-through decoration-[var(--color-ember)]">{change.before.slice(0, 140)}</p>
                      <p className="mt-0.5"><Icon name="arrow_forward" /> {change.after.slice(0, 140)}</p>
                      <button
                        type="button"
                        onClick={() => {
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
                        className="btn-primary mt-1.5 px-2.5 py-1 text-xs"
                      >
                        Accept
                      </button>
                    </li>
                  ))}
                </ul>
                <button type="button" onClick={() => setTailor(null)} className="text-xs font-semibold text-[var(--color-ember-deep)] underline underline-offset-2">Dismiss all</button>
              </div>
            ) : (
              <button
                type="button"
                disabled={tailoring}
                onClick={() => {
                  setTailoring(true);
                  void api
                    .tailorApply(resume, jd, company, role)
                    .then((result) => {
                      setTailor(result);
                      setVersions(snapshotVersion(resume, "Before one-click tailor"));
                    })
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : "Tailoring failed"))
                    .finally(() => setTailoring(false));
                }}
                className="btn-primary px-4 py-2 text-sm disabled:opacity-50"
              >
                {tailoring ? "Analyzing…" : "✨ Tailor to this JD"}
              </button>
            )}
          </Section>

          <Section id="eg-ask" title="Ask the AI" hint="Guidance on your wording. It never rewrites a line without your accept." status="" open={openGroup === "eg-ask"} onToggle={() => toggleGroup("eg-ask")}>
          <AiCopilot
            resume={resume}
            jd={jd}
            company={company}
            role={role}
            onApplySummary={(text) => patch({ summary: text })}
            onApplyBullet={(original, rewrite) => {
              setResume((current) => {
                if (!current) return current;
                const experience = current.experience.map((job) => ({
                  ...job,
                  bullets: job.bullets.map((b) => (b === original ? rewrite : b)),
                }));
                return { ...current, experience };
              });
            }}
          />
          </Section>

          <nav aria-label="Next steps" className="mt-1">
            <p className="text-xs font-bold tracking-widest text-[var(--color-muted)] uppercase">Next steps</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              <li>
                <Link href="/dashboard#score" className="btn-secondary flex items-center gap-2 px-5 py-2.5 text-sm">Re-score <Icon name="arrow_forward" /></Link>
              </li>
              <li>
                <Link href="/builder" className="btn-secondary flex items-center gap-2 px-5 py-2.5 text-sm">Format gallery <Icon name="arrow_forward" /></Link>
              </li>
              <li>
                <Link href="/dashboard#patterns" className="btn-secondary flex items-center gap-2 px-5 py-2.5 text-sm">Accepted patterns <Icon name="arrow_forward" /></Link>
              </li>
              <li>
                <Link href="/community" className="btn-secondary flex items-center gap-2 px-5 py-2.5 text-sm">Hiring stories <Icon name="arrow_forward" /></Link>
              </li>
              <li>
                <Link href="/jobs" className="btn-primary flex items-center gap-2 px-5 py-2.5 text-sm">Jobs and letters <Icon name="arrow_forward" /></Link>
              </li>
            </ul>
          </nav>

          {visibleScore ? (
            <details className="card mt-4 p-4 text-sm">
              <summary className="cursor-pointer text-xs font-bold tracking-widest text-[var(--color-ink-soft)] uppercase">
                Why this score
              </summary>
              <div className="acc-body">
                <div>
              <ul className="mt-2 space-y-2">
                {visibleScore.dimensions.slice(0, 4).map((dim) => (
                  <li key={dim.key} className="flex items-baseline justify-between gap-3">
                    <span className="text-[13px]"><strong>{dim.label}</strong> <span className="text-[var(--color-muted)]">: {dim.fix}</span></span>
                    <span className="font-bold tabular-nums">{dim.score}</span>
                  </li>
                ))}
              </ul>
              <Link href="/improve" className="mt-2 inline-block text-xs font-semibold underline underline-offset-2">Open the full fix list <Icon name="arrow_forward" /></Link>
                </div>
              </div>
            </details>
          ) : null}
        </div>
      </div>
    </div>
  );
}
