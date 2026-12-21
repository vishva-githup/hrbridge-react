"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { UI_SPRING } from "@/lib/motion";

import {
  api,
  getToken,
  listLibrary,
  loadLocal,
  markMilestone,
  nowIso,
  saveLocal,
  saveToLibrary,
  setEditorDocumentId,
  clearEditorDocumentId,
  type AcceptedPattern,
  type ATSScore,
  type ParserViewResponse,
  type Resume,
  type ServerDoc,
  type TailorCheckResponse,
} from "@/lib/api";
import { useRequireAuth } from "@/components/RequireAuth";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/PageHeader";
import { ScoreResults } from "@/components/ScoreResults";
import { hasResumeContent } from "@/lib/sample";
import { resumeFingerprint } from "@/lib/sample";

/**
 * Check the match: score the working resume against a job post, read the
 * breakdown, and borrow proven patterns. Scoring is always an explicit
 * click — nothing here runs on its own.
 */
export default function ScorePage() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  const authed = useRequireAuth();

  type UnifiedDoc = {
    key: string; name: string; company: string; role: string; jd: string;
    updated_at: string; resume: Resume; score: number | null;
    source: "account" | "device"; server?: ServerDoc; localId?: string;
  };

  const [docs, setDocs] = useState(() => (typeof window === "undefined" ? [] : listLibrary()));
  const [serverDocs, setServerDocs] = useState<ServerDoc[]>([]);
  const [workKey, setWorkKey] = useState<string | null>(null);
  const [tileJd, setTileJd] = useState(() => (typeof window === "undefined" ? "" : (loadLocal().jd ?? "")));
  const [scoreResult, setScoreResult] = useState<ATSScore | null>(null);
  const [scoreTailor, setScoreTailor] = useState<TailorCheckResponse | null>(null);
  const [scoreParser, setScoreParser] = useState<ParserViewResponse | null>(null);
  const [scoring, setScoring] = useState(false);
  const [scoreError, setScoreError] = useState<string | null>(null);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [patterns, setPatterns] = useState<AcceptedPattern[]>([]);
  const [patternsBusy, setPatternsBusy] = useState(false);
  const [patternsError, setPatternsError] = useState<string | null>(null);
  const [showAllPatterns, setShowAllPatterns] = useState(false);
  const [borrow, setBorrow] = useState<{ pattern: AcceptedPattern; doc: UnifiedDoc } | null>(null);
  const [borrowChecked, setBorrowChecked] = useState<string[]>([]);
  const [borrowBusy, setBorrowBusy] = useState(false);
  const [borrowDone, setBorrowDone] = useState<string | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const jdEditedRef = useRef(false);
  const scoreReqRef = useRef(0);
  const jdSaveTimersRef = useRef<Record<string, number>>({});
  const jdSaveChainsRef = useRef<Record<string, Promise<void>>>({});
  const latestAccountJdRef = useRef<Record<string, string>>({});

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (!getToken()) return;
    let active = true;
    void api.library.list()
      .then((list) => active && setServerDocs(Array.isArray(list) ? list : []))
      .catch(() => active && setLibraryError("Account resumes could not be loaded. Device resumes still work."));
    return () => {
      active = false;
    };
  }, []);

  const current = mounted ? loadLocal() : null;

  const allDocs: UnifiedDoc[] = [
    ...serverDocs.map((d) => ({
      key: `account-${d.id}`, name: d.name, company: d.company, role: d.role, jd: d.job_description ?? "",
      updated_at: d.updated_at, resume: d.resume, score: d.score,
      source: "account" as const, server: d,
    })),
    ...docs.map((d) => ({
      key: `device-${d.id}`, name: d.name, company: d.company, role: d.role, jd: d.jd ?? "",
      updated_at: d.updated_at, resume: d.resume, score: null,
      source: "device" as const, localId: d.id,
    })),
  ].sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));

  // Working resume: the one Score, Patterns and borrow act on. Explicit
  // picker, honest default (in-progress copy, else newest saved).
  const workOptions: { key: string; label: string }[] = [
    ...(current?.resume && hasResumeContent(current.resume)
      ? [{ key: "working", label: `In progress: ${current.resume.name?.trim() || "Unnamed resume"}` }]
      : []),
    ...allDocs.map((d) => ({ key: d.key, label: `${d.name} · ${[d.company, d.role].filter(Boolean).join(" · ") || "no target"}` })),
  ];
  const effectiveWorkKey =
    workKey && workOptions.some((o) => o.key === workKey) ? workKey : (workOptions[0]?.key ?? null);
  const workingDoc: UnifiedDoc | null =
    effectiveWorkKey === "working" && current?.resume && hasResumeContent(current.resume)
      ? { key: "working", name: current.resume.name?.trim() || "In progress", company: current.company ?? "", role: current.role ?? "", jd: current.jd ?? "", updated_at: current.saved_at, resume: current.resume, score: null, source: "device" as const }
      : (allDocs.find((d) => d.key === effectiveWorkKey) ?? null);
  // The visible textarea is the only JD source. Falling back to the saved JD
  // behind the user's back made clearing the box silently rescore the old post.
  const workingJd = tileJd;
  const jdReady = workingJd.trim().length >= 80;

  // Default selection (e.g. newest account doc on a fresh device) must load
  // ITS saved JD into the box, not just when the picker is changed by hand.
  const workingKey = workingDoc?.key ?? null;
  const workingDocJd = workingDoc?.jd ?? "";
  useEffect(() => {
    if (!workingKey || jdEditedRef.current) return;
    const id = requestAnimationFrame(() => setTileJd(workingDocJd));
    return () => cancelAnimationFrame(id);
    // workingDocJd is the selection's own JD; keyed on the selection only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workingKey]);

  // Persist JD edits back to the selected document (debounced) so Improve
  // and a reload see the same post that was scored — never a silent loop.
  const persistJd = (jd: string) => {
    const doc = workingDoc;
    if (!doc) return;
    const key = doc.key;
    if (doc.server) latestAccountJdRef.current[doc.server.id] = jd;
    if (jdSaveTimersRef.current[key]) window.clearTimeout(jdSaveTimersRef.current[key]);
    jdSaveTimersRef.current[key] = window.setTimeout(() => {
      const run = async () => {
        try {
          if (doc.key === "working") {
            const res = saveLocal(doc.resume, jd, doc.company, doc.role);
            if (!res.ok) setLibraryError(res.error ?? "The job post could not be saved on this device.");
          } else if (doc.server) {
            // Serialize per-document saves and skip superseded values.
            if (latestAccountJdRef.current[doc.server.id] !== undefined && latestAccountJdRef.current[doc.server.id] !== jd) return;
            const updated = await api.library.update(doc.server.id, { job_description: jd });
            setServerDocs((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
          } else if (doc.localId) {
            const existing = docs.find((x) => x.id === doc.localId);
            if (existing) {
              setDocs(saveToLibrary({ ...existing, jd, updated_at: nowIso() }));
            }
          }
        } catch (err) {
          setLibraryError(err instanceof Error ? err.message : "The job post could not be saved.");
        }
      };
      const chain = (jdSaveChainsRef.current[key] ?? Promise.resolve()).then(run, run);
      jdSaveChainsRef.current[key] = chain;
      void chain;
    }, 800);
  };

  // Hand the SELECTED resume+JD to editor/builder as the working copy first,
  // so downstream pages never silently open an unrelated draft.
  const openSelected = (target: "editor" | "builder") => {
    if (!workingDoc) return;
    const res = saveLocal(workingDoc.resume, tileJd, workingDoc.company, workingDoc.role);
    if (!res.ok) {
      setScoreError(res.error ?? "This resume could not be saved on this device before opening.");
      return;
    }
    if (workingDoc.localId) setEditorDocumentId(workingDoc.localId);
    else clearEditorDocumentId();
    router.push(`/${target}`);
  };

  const workingFingerprint = workingDoc ? resumeFingerprint(workingDoc.resume) : "";

  // Patterns follow the working resume automatically (rules-based, cheap),
  // debounced so every JD keystroke does not fire a network round trip, and
  // keyed on resume CONTENT so applied fixes refresh the coverage shown.
  useEffect(() => {
    if (!authed || !workingDoc) return;
    let active = true;
    const id = requestAnimationFrame(() => {
      if (!active) return;
      setPatternsBusy(true);
      setPatternsError(null);
    });
    const timer = window.setTimeout(() => {
      if (!active) return;
      void api
        .patternsAnalyze(workingDoc.resume, workingJd, 6)
        .then((out) => active && setPatterns(out.patterns))
        .catch((err: unknown) => active && setPatternsError(err instanceof Error ? err.message : "Patterns failed"))
        .finally(() => active && setPatternsBusy(false));
    }, 600);
    return () => {
      active = false;
      cancelAnimationFrame(id);
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed, workingDoc?.key, workingFingerprint, workingJd]);

  const runScore = () => {
    if (!workingDoc || scoring || !jdReady) return;
    scoreFresh(workingDoc.resume, workingJd);
  };

  // Score an explicit resume + JD pair (the working-doc state may not have
  // re-rendered yet when the user clicks Check score).
  function scoreFresh(resume: Resume, jd: string) {
    if (scoring) return;
    const reqId = ++scoreReqRef.current;
    setScoring(true);
    setScoreError(null);
    // Previous run's tailor/parser evidence must never ride along under a
    // new score, especially when the secondary fetches fail.
    setScoreTailor(null);
    setScoreParser(null);
    void api
      .score(resume, jd)
      .then((scored) => {
        // A slower earlier request must never overwrite a newer selection.
        if (reqId !== scoreReqRef.current) return;
        setScoreResult(scored);
        setShowBreakdown(true);
        markMilestone("scored", resumeFingerprint(resume));
        if (jd.trim()) {
          void api.tailorCheck(resume, jd).then((t) => { if (reqId === scoreReqRef.current) setScoreTailor(t); }).catch(() => undefined);
        } else {
          setScoreTailor(null);
        }
        void api.parserView(resume).then((p) => { if (reqId === scoreReqRef.current) setScoreParser(p); }).catch(() => undefined);
      })
      .catch((err: unknown) => {
        if (reqId !== scoreReqRef.current) return;
        setScoreError(err instanceof Error ? err.message : "Scoring failed");
      })
      .finally(() => {
        if (reqId === scoreReqRef.current) setScoring(false);
      });
  }

  // FixList applies edits to its working copy and hands the new resume back:
  // rescore THAT resume (now the in-progress copy), never the stale snapshot
  // this page rendered the picked document from.
  const handleChanged = (next?: Resume) => {
    if (next && hasResumeContent(next)) {
      setWorkKey("working");
      scoreFresh(next, workingJd);
    } else {
      runScore();
    }
  };

  const openBorrowed = () => {
    if (!borrow) return;
    const d = borrow.doc;
    let res: ReturnType<typeof saveLocal> | null = null;
    if (d.server) {
      res = saveLocal(d.server.resume, d.server.job_description, d.server.company, d.server.role);
      clearEditorDocumentId();
    } else if (d.localId) {
      const local = docs.find((x) => x.id === d.localId);
      if (!local) return;
      res = saveLocal(d.resume, local.jd ?? "", local.company ?? "", local.role ?? "");
      setEditorDocumentId(d.localId);
    } else if (d.key === "working") {
      res = saveLocal(d.resume, current?.jd ?? "", current?.company ?? "", current?.role ?? "");
      clearEditorDocumentId();
    } else return;
    if (res && !res.ok) {
      setBorrowDone(res.error ?? "This resume could not be saved on this device before opening.");
      return;
    }
    setBorrow(null);
    router.push("/editor");
  };

  const borrowAdd = async () => {
    if (!borrow || borrowChecked.length === 0 || borrowBusy) return;
    setBorrowBusy(true);
    try {
      const doc = borrow.doc;
      const have = new Set(doc.resume.skills.map((s) => s.toLowerCase()));
      const fresh = borrowChecked.filter((s) => !have.has(s.toLowerCase()));
      const resume = { ...doc.resume, skills: [...doc.resume.skills, ...fresh].slice(0, 80) };
      if (doc.server) {
        const updated = await api.library.update(doc.server.id, { resume });
        setServerDocs((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
        // Refresh the captured doc so Open-in-editor cannot resurrect the
        // pre-borrow resume.
        setBorrow((prev) => (prev ? { ...prev, doc: { ...prev.doc, resume, server: updated } } : prev));
      } else if (doc.localId) {
        const existing = docs.find((x) => x.id === doc.localId);
        setDocs(saveToLibrary({ id: doc.localId, name: doc.name, updated_at: nowIso(), company: doc.company, role: doc.role, resume, jd: existing?.jd ?? doc.jd ?? "" }));
        setBorrow((prev) => (prev ? { ...prev, doc: { ...prev.doc, resume } } : prev));
      } else if (doc.key === "working") {
        const res = saveLocal(resume, current?.jd ?? "", current?.company ?? "", current?.role ?? "");
        if (!res.ok) throw new Error(res.error ?? "Could not save the working resume on this device.");
        setBorrow((prev) => (prev ? { ...prev, doc: { ...prev.doc, resume } } : prev));
      }
      setBorrowDone(fresh.length > 0 ? `Added ${fresh.length} skill${fresh.length === 1 ? "" : "s"} you confirmed to “${doc.name}”.` : "Those skills were already on that resume. Nothing to add.");
      setBorrowChecked([]);
    } catch (err) {
      setBorrowDone(err instanceof Error ? err.message : "Couldn't update that resume.");
    } finally {
      setBorrowBusy(false);
    }
  };

  if (!mounted || !authed) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading score">
        <div className="card h-32 animate-pulse" />
        <div className="card h-64 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader
        eyebrow="Score"
        title="Check the match"
        description="Scored from your working resume and job post — nothing opens elsewhere. Each fix tells you where to apply it: most land in the live editor."
        accent="pine"
        actions={
          <button type="button" onClick={() => openSelected("editor")} disabled={!workingDoc} className="btn-primary px-5 py-2.5 text-sm disabled:opacity-50">Open in editor</button>
        }
      />

      <section aria-label="ATS score" className="card scroll-mt-32 p-5">
        <form onSubmit={(e) => { e.preventDefault(); runScore(); }}>
        <div className="mt-1">
          <label htmlFor="tile-resume" className="text-xs font-semibold text-[var(--color-muted)]">Resume to score</label>
          {workOptions.length > 0 ? (
            <select id="tile-resume" value={effectiveWorkKey ?? ""} onChange={(e) => {
              const key = e.target.value;
              scoreReqRef.current += 1;
              jdEditedRef.current = false;
              setWorkKey(key);
              setScoreResult(null);
              setScoreTailor(null);
              setScoreParser(null);
              setShowBreakdown(false);
              setScoring(false);
              // Load the picked resume's own saved JD into the box, so the
              // visible post is always the one being scored against.
              setTileJd(key === "working" ? (current?.jd ?? "") : (allDocs.find((d) => d.key === key)?.jd ?? ""));
            }} className="field-input mt-1">
              {workOptions.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
          ) : (
            <p className="mt-1 text-xs text-[var(--color-muted)]">Load a resume on the <Link href="/upload" className="font-semibold underline underline-offset-2">upload page</Link> first.</p>
          )}
        </div>
        <div className="mt-2">
          <label htmlFor="tile-score-jd" className="text-xs font-semibold text-[var(--color-muted)]">Job post</label>
          <textarea id="tile-score-jd" value={tileJd} onChange={(e) => {
            jdEditedRef.current = true;
            scoreReqRef.current += 1;
            setScoring(false);
            setTileJd(e.target.value);
            // Any edit makes the displayed result stale: clear it instead of
            // showing JD-A's score over JD-B's text.
            setScoreResult(null);
            setScoreTailor(null);
            setScoreParser(null);
            setShowBreakdown(false);
            persistJd(e.target.value);
          }} rows={3} placeholder="Paste the job post: requirements, skills, everything." className="field-input mt-1" />
          {!jdReady ? (
            <p className="mt-1 text-xs font-semibold text-[var(--color-marigold-deep)]">
              {workingJd.trim()
                ? "This looks too short to score as a job match. Paste the full job post for a meaningful result."
                : "Paste the full job post to score against it. The box above is exactly what gets scored."}
            </p>
          ) : null}
          {libraryError ? <p role="alert" className="mt-1 text-xs text-[var(--color-ember-deep)]">{libraryError}</p> : null}
        </div>
        {scoreError ? <p role="alert" className="mt-2 text-xs text-[var(--color-ember-deep)]">{scoreError}</p> : null}
        {scoreResult ? (
          <div role="status" className="mt-3 rounded-xl bg-[var(--color-paper)] p-3 text-sm">
            <p><strong className="font-[family-name:var(--font-display)] text-2xl tabular-nums">{scoreResult.score}</strong> <span className="text-xs text-[var(--color-muted)]">/ 100 · {scoreResult.verdict.replace("_", " ")}</span></p>
            <p className="mt-1 text-xs text-[var(--color-muted)]">{scoreResult.missing_keywords.length + scoreResult.missing_skills.length} terms missing. The breakdown names every one.</p>
          </div>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="submit" disabled={!workingDoc || scoring || !jdReady} className="btn-primary flex-1 px-4 py-2 text-sm disabled:opacity-50">
            {scoring ? "Scoring…" : "Check score"}
          </button>
          {scoreResult && !showBreakdown ? (
            <button type="button" onClick={() => setShowBreakdown(true)} className="btn-secondary px-4 py-2 text-sm">See full details</button>
          ) : null}
        </div>
        </form>
      </section>

      {showBreakdown && scoreResult && workingDoc ? (
        <section aria-label="Score breakdown" className="scroll-mt-32">
          <ScoreResults
            input={{ resume: workingDoc.resume, jd: workingJd, company: workingDoc.company, role: workingDoc.role }}
            result={scoreResult}
            tailor={scoreTailor}
            parser={scoreParser}
            onChanged={handleChanged}
            onEditLive={() => openSelected("editor")}
            onOpenFormats={() => openSelected("builder")}
          />
        </section>
      ) : null}

      <section aria-label="Proven patterns" className="card scroll-mt-32 p-5">
        <p className="eyebrow">Patterns</p>
        <h2 className="mt-2 font-[family-name:var(--font-display)] text-lg font-bold">Winning shapes</h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--color-muted)]">
          Matched against the selected resume. Skills you borrow are added to it, then take it to the <button type="button" onClick={() => openSelected("editor")} className="inline-flex min-h-[44px] items-center font-semibold underline underline-offset-2">live editor</button> to place them.
        </p>
        <p className="mt-2 text-xs leading-relaxed text-[var(--color-muted)]">
          Resumes that win interviews share shapes: one metric per bullet, skills up top, scope at the end.
          We count how many of each shape&apos;s typical skills are already on your resume, and rank the shapes.
          {workingDoc ? <> Showing the fit for <strong className="text-[var(--color-ink)]">{workingDoc.name}</strong>.</> : " Load a resume to see its fit."}
        </p>
        {patternsBusy && patterns.length === 0 ? (
          <div className="mt-3 space-y-2" role="status" aria-busy="true" aria-label="Analyzing patterns"><div className="h-10 animate-pulse rounded-xl bg-[var(--color-paper-deep)]" /><div className="h-10 animate-pulse rounded-xl bg-[var(--color-paper-deep)]" /></div>
        ) : null}
        {patternsError ? <p role="alert" className="mt-2 text-xs text-[var(--color-ember-deep)]">{patternsError}</p> : null}
        {patterns.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {patterns.slice(0, 3).map((p) => {
              const total = p.skills.length || 1;
              const have = p.coverage?.have.length ?? 0;
              return (
                <li key={p.id} className="rounded-xl bg-[var(--color-paper)] p-2.5 text-xs">
                  <p className="font-bold">{p.role_family}</p>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white" role="img" aria-label={`${have} of ${total} pattern skills already on your resume`}>
                    <div className="h-full rounded-full" style={{ width: `${Math.round((have / total) * 100)}%`, background: "var(--color-pine)" }} />
                  </div>
                  <p className="mt-1 text-[var(--color-muted)]">{have} of {total} of its skills are on your resume. Compare below to add what&apos;s honestly yours.</p>
                </li>
              );
            })}
          </ul>
        ) : null}
        {patterns.length > 0 && !showAllPatterns ? (
          <button
            type="button"
            onClick={() => setShowAllPatterns(true)}
            className="btn-secondary mt-3 inline-block px-4 py-2 text-sm"
          >
            See all {patterns.length}
          </button>
        ) : null}
      </section>

      {showAllPatterns && patterns.length > 0 && workingDoc ? (
        <section aria-label="All matched patterns" className="scroll-mt-32 space-y-3">
          <h2 className="font-[family-name:var(--font-display)] text-base font-bold">
            How {workingDoc.name} compares to 6 shapes that win interviews
          </h2>
          <p className="text-sm text-[var(--color-muted)]">Ranked by how many of each shape&apos;s typical skills are already on this resume. Tick only skills you truly have. Unchecked stays out, nothing is invented.</p>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {patterns.map((p) => {
              const total = p.skills.length || 1;
              const have = p.coverage?.have.length ?? 0;
              return (
                <article key={p.id} className="card glass flex flex-col overflow-hidden p-0">
                  <div className="flex flex-1 flex-col p-5">
                    <p className="text-xs font-bold tracking-widest uppercase" style={{ color: "var(--color-pine)" }}>{p.role_family}</p>
                    <h3 className="mt-1 font-bold">{p.title}</h3>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-paper)]" role="img" aria-label={`${have} of ${total} pattern skills already on your resume`}>
                      <div className="h-full rounded-full" style={{ width: `${Math.round((have / total) * 100)}%`, background: "var(--color-pine)" }} />
                    </div>
                    <p className="mt-1 text-xs text-[var(--color-muted)]">{have} of {total} of this shape&apos;s skills are on your resume{p.peer && p.peer.stories > 0 ? ` · ${p.peer.stories} peer ${p.peer.stories === 1 ? "story" : "stories"} won with it` : ""}.</p>
                    <p className="mt-2 text-[13px]"><span className="text-xs font-bold tracking-wide text-[var(--color-muted)] uppercase">Example line in this shape: </span><em>&ldquo;{p.excerpt}&rdquo;</em></p>
                    <ul className="mt-3 space-y-1.5 text-[13px]">
                      {p.bullets.map((b, i) => <li key={`${b}-${i}`}>· {b}</li>)}
                    </ul>
                    {(p.coverage?.missing.length ?? 0) > 0 ? (
                      <p className="mt-2 text-xs text-[var(--color-muted)]">Not on your resume yet: {(p.coverage?.missing ?? []).slice(0, 5).join(", ")}{(p.coverage?.missing.length ?? 0) > 5 ? "…" : ""}</p>
                    ) : null}
                    {p.why ? <p className="mt-2 text-xs text-[var(--color-muted)]">{p.why}</p> : null}
                    <button
                      onClick={() => { setBorrow({ pattern: p, doc: workingDoc }); setBorrowChecked([]); setBorrowDone(null); }}
                      className="btn-secondary mt-3 self-start px-4 py-2 text-xs"
                    >
                      Add skills I have <Icon name="arrow_forward" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      <AnimatePresence>
      {borrow ? (
        <motion.div
          key="borrow-dialog"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "var(--color-scrim)" }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={reduceMotion ? { duration: 0.15 } : { duration: 0.2 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setBorrow(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setBorrow(null);
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="borrow-title"
            className="card max-h-[85dvh] w-full max-w-lg space-y-3 overflow-auto p-6"
            style={{ transformOrigin: "center" }}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
            animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
            transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
          >
            <h2 id="borrow-title" className="font-[family-name:var(--font-display)] text-lg font-bold">
              Add {borrow.pattern.role_family} skills you have
            </h2>
            <p className="text-xs leading-relaxed text-[var(--color-muted)]">
              Only check the skills you <strong className="text-[var(--color-ink)]">actually have</strong>. Checked items are added to
              “{borrow.doc.name}”. Nothing is invented; unchecked stays out.
            </p>
            {(borrow.pattern.coverage?.missing ?? []).length > 0 ? (
              <ul className="space-y-1">
                {(borrow.pattern.coverage?.missing ?? []).map((s) => (
                  <li key={s}>
                    <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl px-2 transition-colors hover:bg-[var(--color-paper)]">
                      <input
                        type="checkbox"
                        checked={borrowChecked.includes(s)}
                        onChange={() => setBorrowChecked((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]))}
                        className="h-5 w-5 shrink-0 accent-[#046bd2]"
                      />
                      <span className="text-sm font-semibold">{s}</span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--color-muted)]">That resume already lists every skill in this shape. Nothing to add.</p>
            )}
            {borrowDone ? <p role="status" className="text-xs font-semibold text-[var(--color-pine-deep)]">{borrowDone}</p> : null}
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => void borrowAdd()}
                disabled={borrowChecked.length === 0 || borrowBusy}
                className="btn-primary px-5 py-2.5 text-sm disabled:opacity-50"
              >
                {borrowBusy ? "Adding…" : `Add ${borrowChecked.length} to resume`}
              </button>
              <button onClick={openBorrowed} className="btn-secondary px-5 py-2.5 text-sm">Open in editor</button>
              <button onClick={() => setBorrow(null)} className="inline-flex min-h-[44px] items-center px-3 py-2 text-xs font-semibold underline underline-offset-2">Close</button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
      </AnimatePresence>
    </div>
  );
}
