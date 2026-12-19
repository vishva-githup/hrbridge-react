"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion, useSpring, useTransform } from "motion/react";

import {
  api,
  saveLocal,
  snapshotVersion,
  type ATSScore,
  type DimensionScore,
  type ImprovementPlan,
  type Resume,
  type Suggestion,
  type TailorCheckResponse,
} from "@/lib/api";
import { Icon } from "@/components/Icon";

// Fix area (engine Suggestion.area) → dimension key: every fix lives inside
// the cliff-note category it moves, so nothing sits in a second list.
function areaToDimension(area: string): string {
  const a = (area || "").toLowerCase();
  if (a.includes("keyword")) return "keywords";
  if (a.includes("skill")) return "skills";
  if (a.includes("bullet") || a.includes("impact")) return "impact";
  if (a.includes("experience")) return "experience";
  if (a.includes("educ") || a.includes("project")) return "sections";
  if (a.includes("contact") || a.includes("summar") || a.includes("length") || a.includes("brev")) return "format";
  return "keywords";
}

const PRIORITY_ORDER = ["high", "medium", "low"] as const;
const PRIORITY_LABEL: Record<string, string> = {
  high: "Fix first",
  medium: "Polish next",
  low: "If time allows",
};

function DimBar({ value }: { value: number }) {
  const reduceMotion = useReducedMotion();
  const sprung = useSpring(value, { bounce: 0, duration: 0.8 });
  useEffect(() => {
    sprung.set(value);
  }, [value, sprung]);
  const scaleX = useTransform(sprung, (v) => Math.max(v, 0) / 100);
  const color = value >= 75 ? "var(--color-pine)" : value >= 50 ? "var(--color-marigold-deep)" : "var(--color-ember)";
  if (reduceMotion) {
    return (
      <div
        className="h-full rounded-full"
        style={{ width: `${value}%`, background: color }}
      />
    );
  }
  return (
    <motion.div
      className="h-full w-full origin-left rounded-full"
      style={{ scaleX, background: color }}
    />
  );
}

// Fix area → editor accordion group (deep links open the right group).
function editorAnchor(area: string): string {
  const a = (area || "").toLowerCase();
  if (a.includes("skill") || a.includes("keyword")) return "/editor#eg-skills";
  if (a.includes("bullet") || a.includes("impact") || a.includes("brev")) return "/editor#eg-experience";
  if (a.includes("summar") || a.includes("length")) return "/editor#eg-summary";
  if (a.includes("contact")) return "/editor#eg-contact";
  if (a.includes("educ")) return "/editor#eg-education";
  if (a.includes("project")) return "/editor#eg-projects";
  return "/editor";
}

type TermGain = { term: string; gain: number };

/**
 * The single fix list, grouped inside the score's own dimension bars: each
 * cliff-note category expands to the fixes that move it, with per-fix
 * Apply buttons. Point gains are MEASURED, never asserted — adding the term
 * to a copy of the resume and rescoring through the same deterministic
 * engine, so "+3" means the total genuinely rises by 3.
 */
export function FixList({
  resume,
  jd,
  company,
  role,
  missingSkills,
  missingKeywords,
  dimensions,
  onChanged,
}: {
  resume: Resume;
  jd: string;
  company: string;
  role: string;
  missingSkills?: string[];
  missingKeywords?: string[];
  dimensions?: DimensionScore[];
  onChanged?: (next?: Resume) => void;
}) {
  const [plan, setPlan] = useState<ImprovementPlan | null>(null);
  const [tailor, setTailor] = useState<TailorCheckResponse | null>(null);
  const [scoreLists, setScoreLists] = useState<{ missing_skills: string[]; missing_keywords: string[] } | null>(null);
  const [dims, setDims] = useState<DimensionScore[] | null>(dimensions ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState<string | null>(null);
  const [undoable, setUndoable] = useState<{ resume: Resume; jd: string; company: string; role: string; label: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [openDim, setOpenDim] = useState<string | null>(null);
  const [gains, setGains] = useState<Record<string, TermGain[]>>({});
  const [gainsBusy, setGainsBusy] = useState<string | null>(null);
  const [gainsFailed, setGainsFailed] = useState<Record<string, boolean>>({});
  // The resume being fixed: starts as the prop, then tracks every apply and
  // undo. Rescans measure this working copy — never the stale snapshot the
  // parent rendered with — so applied fixes visibly move the list.
  const [liveResume, setLiveResume] = useState<Resume>(resume);
  useEffect(() => {
    const id = requestAnimationFrame(() => setLiveResume(resume));
    return () => cancelAnimationFrame(id);
  }, [resume]);
  // Dimension bars follow the newest score the parent passes in (a manual
  // rescore replaces dimensions wholesale, it must not freeze at the first).
  useEffect(() => {
    if (!dimensions) return;
    const id = requestAnimationFrame(() => setDims(dimensions));
    return () => cancelAnimationFrame(id);
  }, [dimensions]);

  useEffect(() => {
    let active = true;
    // Reset on the next frame, not inside the effect body — a sync setState
    // here cascades an extra render before the fetch even starts.
    const id = requestAnimationFrame(() => {
      if (!active) return;
      setLoading(true);
      setError(null);
    });
    void (async () => {
      try {
        if (jd.trim().length < 80) {
          throw new Error("Paste the full job post first. A short snippet cannot produce honest fixes.");
        }
        const base = liveResume;
        const [improved, tailored] = await Promise.all([
          api.improve(base, jd, company || undefined),
          api.tailorCheck(base, jd),
        ]);
        let lists = scoreLists;
        let dimList = dims;
        if (missingSkills === undefined || missingKeywords === undefined || dimensions === undefined) {
          const scored: ATSScore = await api.score(base, jd);
          if (missingSkills === undefined || missingKeywords === undefined) {
            lists = { missing_skills: scored.missing_skills, missing_keywords: scored.missing_keywords };
          }
          if (dimensions === undefined) dimList = scored.dimensions;
        }
        if (!active) return;
        setPlan(improved);
        setTailor(tailored);
        if (lists && (missingSkills === undefined || missingKeywords === undefined)) setScoreLists(lists);
        if (dimList && dimensions === undefined) setDims(dimList);
        setLoading(false);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load the fix list. Please try again in a moment.");
        setLoading(false);
      }
    })();
    return () => {
      active = false;
      cancelAnimationFrame(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshKey is the explicit reload signal
  }, [liveResume, jd, refreshKey]);

  const skills = missingSkills ?? scoreLists?.missing_skills ?? [];
  const keywords = missingKeywords ?? scoreLists?.missing_keywords ?? [];

  const refresh = (next?: Resume) => {
    setRefreshKey((k) => k + 1);
    onChanged?.(next);
  };

  const copy = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text.slice(0, 24));
      setTimeout(() => setCopied(null), 1500);
      return true;
    } catch {
      setNotice("Copy failed. Select the text and copy it manually.");
      return false;
    }
  };

  const toggleDone = (id: string) =>
    setDone((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const applySkill = (skill: string) => {
    // Always edit the resume this list is actually fixing (the prop-tracked
    // working copy), never whatever happens to sit in local storage.
    const base = liveResume;
    if (base.skills.some((s) => s.toLowerCase() === skill.toLowerCase())) {
      setNotice(`"${skill}" is already in your skills. Nothing to add.`);
      return;
    }
    const next = { ...base, skills: [...base.skills, skill] };
    commitResume(next, `Before adding ${skill}`, `Added "${skill}". Rescanning everything now.`);
  };

  // One commit path for every apply: snapshot for undo, persist, track the
  // working copy for the rescan, and tell the user what just happened.
  const commitResume = (next: Resume, label: string, message: string) => {
    // Undo snapshot and persisted JD/company/role come from the props this
    // list was rendered with, so an apply can never overwrite them with an
    // unrelated local working copy.
    const fallback = liveResume;
    setUndoable({
      resume: fallback, jd, company, role,
      label,
    });
    snapshotVersion(fallback, label);
    saveLocal(next, jd, company, role);
    setLiveResume(next);
    setNotice(message);
    refresh(next);
  };

  /** First “quoted” stretch in backend copy (fancy or plain quotes). */
  const quotedPart = (text: string): string | null => {
    const m = text.match(/[“"]([^”"]+)[”"]/);
    return m ? m[1].replace(/[.….,;:]+$/, "").trim() || null : null;
  };

  /** Which fixes the button can perform for real (no invented content). */
  const fixKind = (s: Suggestion): "skill" | "bullet" | null => {
    const area = (s.area || "").toLowerCase();
    if (area.includes("keyword")) return quotedPart(s.what) ? "skill" : null;
    if (area.includes("bullet")) return bulletRewrite(s) ? "bullet" : null;
    return null;
  };

  /** The backend's mechanical bullet rewrite, located in the working copy. */
  const bulletRewrite = (s: Suggestion): { jobIndex: number; bulletIndex: number; rewrite: string } | null => {
    const rewrite = quotedPart(s.fix);
    if (!rewrite) return null;
    const parts = [...s.what.matchAll(/[“"]([^”"]+)[”"]/g)].map((m) => m[1]);
    const title = parts[0] ?? "";
    const prefix = (parts[1] ?? "").replace(/…$/, "").slice(0, 50);
    if (!prefix) return null;
    const jobs = liveResume.experience;
    const titled = title ? jobs.findIndex((j) => j.title === title) : -1;
    const order = titled >= 0 ? [titled, ...jobs.map((_, i) => i).filter((i) => i !== titled)] : jobs.map((_, i) => i);
    for (const ji of order) {
      const bi = jobs[ji].bullets.findIndex((b) => b.startsWith(prefix));
      if (bi >= 0) return { jobIndex: ji, bulletIndex: bi, rewrite };
    }
    return null;
  };

  const applyBulletFix = (s: Suggestion): boolean => {
    const target = bulletRewrite(s);
    if (!target) return false;
    const base = liveResume;
    const next = {
      ...base,
      experience: base.experience.map((job, ji) =>
        ji === target.jobIndex
          ? { ...job, bullets: job.bullets.map((b, bi) => (bi === target.bulletIndex ? target.rewrite : b)) }
          : job,
      ),
    };
    commitResume(next, `Before rewriting a ${s.area.toLowerCase()} bullet`, "Bullet rewritten with the suggested line. Rescanning everything now.");
    return true;
  };

  /** The Apply fix button: performs the fix for real, or falls back to
   * opening the right editor section with the fix text on the clipboard. */
  const applyFix = (s: Suggestion) => {
    const kind = fixKind(s);
    if (kind === "skill") {
      const term = quotedPart(s.what);
      if (term) {
        applySkill(term);
        return;
      }
    }
    if (kind === "bullet") {
      if (applyBulletFix(s)) return;
    }
    // Only leave the page once the fix text is safely on the clipboard;
    // a failed copy stays put with the text visible to copy by hand.
    void (async () => {
      const copiedOk = await copy(s.fix);
      if (copiedOk) window.location.assign(editorAnchor(s.area));
    })();
  };

  const undoApply = () => {
    if (!undoable) return;
    const restored = undoable.resume;
    saveLocal(restored, undoable.jd, undoable.company, undoable.role);
    setLiveResume(restored);
    setUndoable(null);
    setNotice("Undone. Back to where you were. Rescanning.");
    refresh(restored);
  };

  // Measured gain: apply each term to a COPY and rescore through the real
  // engine. Runs when a dimension opens; failures just hide the numbers.
  const measureGains = async (dimKey: string, terms: string[]) => {
    if (gains[dimKey] || gainsBusy) return;
    setGainsBusy(dimKey);
    try {
      const base = await api.score(liveResume, jd);
      const out: TermGain[] = [];
      for (const term of terms.slice(0, 12)) {
        if (liveResume.skills.some((s) => s.toLowerCase() === term.toLowerCase())) continue;
        const hypo = await api.score({ ...liveResume, skills: [...liveResume.skills, term] }, jd);
        out.push({ term, gain: Math.max(0, hypo.score - base.score) });
      }
      out.sort((a, b) => b.gain - a.gain);
      setGains((g) => ({ ...g, [dimKey]: out }));
    } catch {
      setGainsFailed((prev) => ({ ...prev, [dimKey]: true }));
    } finally {
      setGainsBusy(null);
    }
  };

  const toggleDim = (key: string) => {
    const next = openDim === key ? null : key;
    setOpenDim(next);
    if (next) {
      const terms = next === "keywords" ? keywords : next === "skills" ? skills : [];
      if (terms.length > 0) void measureGains(next, terms);
    }
  };

  const ordered = useMemo(
    () => [...(plan?.suggestions ?? [])].sort(
      (a, b) => PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority),
    ),
    [plan],
  );
  const missingReqs = useMemo(
    () => (tailor?.requirements ?? []).filter((r) => r.status === "missing").slice(0, 8),
    [tailor],
  );
  const byDim = useMemo(() => {
    const map: Record<string, typeof ordered> = {};
    for (const s of ordered) {
      const key = areaToDimension(s.area);
      (map[key] ??= []).push(s);
    }
    return map;
  }, [ordered]);

  if (loading) {
    return (
      <div className="space-y-4" role="status" aria-busy="true" aria-label="Loading fixes">
        <div className="card h-24 animate-pulse" />
        <div className="card h-48 animate-pulse" />
      </div>
    );
  }
  if (error || !plan) {
    return (
      <div className="card space-y-3 p-6" role="alert">
        <p className="text-sm text-[var(--color-ember-deep)]">{error ?? "Could not load the fix list."}</p>
        <p className="text-sm text-[var(--color-muted)]">
          {undoable
            ? "Your last fix was saved before this failed. Undo it, or try the rescan again."
            : "Your resume is safe. Nothing was changed. Try again in a moment."}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setError(null); setRefreshKey((k) => k + 1); }} className="btn-primary min-h-[44px] px-4 py-2 text-sm">Try again</button>
          {undoable ? (
            <button type="button" onClick={undoApply} className="btn-secondary min-h-[44px] px-4 py-2 text-sm">Undo last fix</button>
          ) : null}
        </div>
      </div>
    );
  }

  const dimList = dims ?? [];
  const actionable = ordered.length + missingReqs.length + skills.length + keywords.length;
  const remaining = Math.max(0, actionable - done.size);

  const termGain = (dimKey: string, term: string): number | null => {
    const found = gains[dimKey]?.find((g) => g.term === term);
    return found ? found.gain : null;
  };

  const renderTermButton = (dimKey: string, term: string, kind: string) => {
    const gain = termGain(dimKey, term);
    return (
      <button
        key={`${kind}-${term}`}
        type="button"
        onClick={() => applySkill(term)}
        title={`Add "${term}" to your skills${gain !== null && gain > 0 ? `: worth about ${gain} point${gain === 1 ? "" : "s"}` : ""}`}
        className="chip border-2 border-[var(--color-pine)] bg-white text-[var(--color-pine-deep)] transition-colors hover:bg-[var(--color-paper)]"
      >
        + {term}{gain !== null && gain > 0 ? ` · +${gain}` : ""}
      </button>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">
          What to fix <span className="text-sm font-normal text-[var(--color-muted)]">· {remaining === 0 ? "all clear" : `${remaining} left · hardest first`}</span>
        </h2>
        {actionable > 0 ? (
          <div className="h-2.5 w-40 overflow-hidden rounded-full bg-[var(--color-line)]" role="progressbar" aria-valuenow={done.size} aria-valuemin={0} aria-valuemax={actionable} aria-label="Fixes done">
            <div className="h-full w-full origin-left rounded-full transition-transform duration-700 ease-out" style={{ transform: `scaleX(${done.size / actionable})`, background: "var(--color-pine-deep)" }} />
          </div>
        ) : null}
      </div>

      {notice ? (
        <div role="status" className="card flex flex-wrap items-center gap-3 p-4 text-sm">
          <p className="min-w-0 flex-1">{notice}</p>
          {undoable ? (
            <button type="button" onClick={undoApply} className="btn-secondary shrink-0 px-4 py-2 text-sm">
              Undo
            </button>
          ) : null}
        </div>
      ) : null}

      {plan.quick_wins.length > 0 ? (
        <section className="card p-5 sm:p-6" aria-label="Quick wins">
          <h3 className="font-[family-name:var(--font-display)] text-base font-bold">
            Quick wins <span className="chip ml-1 align-middle" style={{ background: "var(--color-pine)", color: "#fff" }}>5 minutes</span>
          </h3>
          <ul className="mt-3 space-y-2">
            {plan.quick_wins.map((win) => (
              <li key={win} className="flex items-start justify-between gap-3 text-sm">
                <span><span aria-hidden="true" style={{ color: "var(--color-pine-deep)" }}><Icon name="check" /> </span>{win}</span>
                <button onClick={() => void copy(win)} className="btn-secondary shrink-0 px-2.5 py-1 text-xs">
                  {copied === win.slice(0, 24) ? "Copied" : "Copy"}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {dimList.length > 0 ? (
        <div className="space-y-3">
          {dimList.map((dim) => {
            const termList = dim.key === "keywords" ? keywords : dim.key === "skills" ? skills : [];
            const reqs = dim.key === "keywords" ? missingReqs : [];
            const suggestions = byDim[dim.key] ?? [];
            const count = termList.length + suggestions.length + reqs.length;
            const isOpen = openDim === dim.key;
            return (
              <details
                key={dim.key}
                className="card p-5 sm:p-6"
                open={isOpen}
                onToggle={(e) => {
                  const willOpen = (e.currentTarget as HTMLDetailsElement).open;
                  if (willOpen) toggleDim(dim.key);
                  else setOpenDim(null);
                }}
              >
                <summary className="cursor-pointer">
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-semibold">
                      {dim.label} <span className="font-normal text-[var(--color-muted)]">· {dim.weight}% of total</span>
                    </span>
                    <span className="font-[family-name:var(--font-display)] text-xl font-bold tabular-nums">{dim.score}</span>
                  </span>
                  <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-[var(--color-line)]" aria-hidden="true">
                    <DimBar value={dim.score} />
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-[var(--color-muted)]">{dim.detail}</span>
                  <span className="mt-1.5 inline-block text-xs font-semibold text-[var(--color-pine-deep)]">
                    {count === 0 ? "Nothing to fix here ✓" : `${count} fix${count === 1 ? "" : "es"} inside. Expand to apply`}
                  </span>
                </summary>
                <div className="acc-body">
                  <div>
                    {dim.key === "keywords" || dim.key === "skills" ? (
                      <p className="mt-3 text-xs leading-relaxed text-[var(--color-muted)]">
                        These words are in the job post but not your resume. Only add skills you actually have;
                        anything here will come up in interviews. Point gains are measured by rescanning with the term added.
                      </p>
                    ) : null}
                    {termList.length > 0 ? (
                      <div className="mt-3 flex flex-wrap gap-1.5" aria-label={`${dim.label} terms to add`}>
                        {termList.slice(0, 20).map((term) => renderTermButton(dim.key, term, dim.key))}
                      </div>
                    ) : null}
                    {gainsBusy === dim.key ? (
                      <p className="mt-2 text-xs text-[var(--color-muted)]" aria-busy="true">Measuring point gains…</p>
                    ) : gainsFailed[dim.key] ? (
                      <p className="mt-2 text-xs text-[var(--color-muted)]">Point gains unavailable right now. The fixes below still work.</p>
                    ) : null}
                    {suggestions.length > 0 ? (
                      <ol className="mt-3 space-y-3">
                        {suggestions.map((s, i) => {
                          const id = `${dim.key}-${s.priority}-${s.area}-${i}`;
                          const isDone = done.has(id);
                          const kind = !isDone ? fixKind(s) : null;
                          if (isDone) {
                            return (
                              <li key={id} className="flex items-center justify-between gap-3 rounded-xl bg-[var(--color-paper)] p-3 opacity-60">
                                <p className="text-sm line-through">{s.what}</p>
                                <button onClick={() => toggleDone(id)} className="shrink-0 text-xs font-semibold underline underline-offset-2" aria-label={`Reopen: ${s.what}`}>
                                  Undo
                                </button>
                              </li>
                            );
                          }
                          return (
                            <li key={id} className="rounded-xl border border-[var(--color-line)] p-4">
                              <div className="flex items-start justify-between gap-3">
                                <p className="text-sm font-semibold">{s.what}</p>
                                <span className="chip shrink-0 border border-[var(--color-line)] bg-white text-[11px]">{PRIORITY_LABEL[s.priority] ?? s.priority}</span>
                              </div>
                              <p className="mt-1 text-[13px] text-[var(--color-muted)]"><span className="font-semibold text-[var(--color-ink)]">Why this helps: </span>{s.why}</p>
                              <div className="mt-2 rounded-xl bg-[var(--color-paper)] p-3 text-sm">
                                <p><span className="font-semibold">Exactly what to do: </span>{s.fix}</p>
                              </div>
                              <div className="mt-3 flex flex-wrap gap-2">
                                {kind ? (
                                  <button
                                    onClick={() => applyFix(s)}
                                    className="btn-primary px-3 py-1.5 text-xs"
                                  >
                                    Apply fix <Icon name="check" />
                                  </button>
                                ) : null}
                                <button
                                  onClick={() => toggleDone(id)}
                                  aria-pressed="false"
                                  aria-label={`Mark done: ${s.what}`}
                                  className="btn-secondary px-3 py-1.5 text-xs"
                                >
                                  <Icon name="check" /> Done
                                </button>
                                <button onClick={() => void copy(s.fix)} className="btn-secondary px-3 py-1.5 text-xs">
                                  {copied === s.fix.slice(0, 24) ? "Copied" : "Copy fix"}
                                </button>
                                {kind ? null : (
                                  <a href={editorAnchor(s.area)} className="btn-primary px-3 py-1.5 text-xs">
                                    Fix in editor <Icon name="arrow_forward" />
                                  </a>
                                )}
                              </div>
                              <p className="mt-2 text-[11px] font-semibold tracking-wide text-[var(--color-ink-soft)] uppercase">{s.area}</p>
                            </li>
                          );
                        })}
                      </ol>
                    ) : null}
                    {reqs.length > 0 ? (
                      <ul className="mt-3 space-y-3">
                        {reqs.map((req, i) => (
                          <li key={i} className="rounded-xl border border-[var(--color-line)] p-3 text-sm">
                            <p><span className="font-semibold">The job asks: </span>{req.text}</p>
                            <p className="mt-1 text-xs text-[var(--color-muted)]">No evidence in your resume yet. Add an honest line in the editor, or expect this question live.</p>
                            <div className="mt-2">
                              <a href="/editor#eg-experience" className="btn-secondary px-3 py-1.5 text-xs">
                                Add evidence in editor <Icon name="arrow_forward" />
                              </a>
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {termList.length === 0 && suggestions.length === 0 && reqs.length === 0 ? (
                      <p className="mt-3 text-sm font-semibold text-[var(--color-pine-deep)]"><Icon name="check" /> Nothing to fix in {dim.label.toLowerCase()}. Well done.</p>
                    ) : null}
                  </div>
                </div>
              </details>
            );
          })}
        </div>
      ) : null}

      {ordered.length === 0 && missingReqs.length === 0 && skills.length === 0 && keywords.length === 0 ? (
        <div className="card p-6 text-center">
          <p className="font-semibold"><Icon name="check" /> Nothing to fix. This reads clean for the job.</p>
          <p className="mt-1 text-sm text-[var(--color-muted)]">Pick a format next, or download and send it.</p>
          <div className="mt-4 flex justify-center gap-2">
            <Link href="/builder" className="btn-primary px-5 py-2.5 text-sm">Pick a format</Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
