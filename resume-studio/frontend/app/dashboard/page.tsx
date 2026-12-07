"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { UI_SPRING } from "@/lib/motion";

import {
  api,
  blankResumeFromProfile,
  dateLabel,
  deleteFromLibrary,
  getToken,
  listLibrary,
  loadLocal,
  markMilestone,
  newLocalId,
  normalizeResume,
  nowIso,
  saveLocal,
  saveToLibrary,
  type AcceptedPattern,
  type ATSScore,
  type CoverLetterResponse,
  type ParserViewResponse,
  type Profile,
  type Resume,
  type ServerDoc,
  type TailorCheckResponse,
  type User,
} from "@/lib/api";
import { AuthGateFallback, useRequireAuth } from "@/components/RequireAuth";
import { Icon } from "@/components/Icon";
import { ScoreResults } from "@/components/ScoreResults";
import { hasResumeContent, isSampleResume } from "@/lib/sample";
import { resumeFingerprint } from "@/lib/sample";
import { DocPreview } from "@/components/DocPreview";
import { PageHeader } from "@/components/PageHeader";
import { ShareRow } from "@/components/ShareRow";

/**
 * My resumes: one account, many resumes — a tailored copy per job.
 *
 * Signed in → server library (any device, scores recomputed per JD).
 * Signed out → the same local snapshots as before, plus a sign-in nudge.
 */
export default function DashboardPage() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const [docs, setDocs] = useState(() => (typeof window === "undefined" ? [] : listLibrary()));
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [serverDocs, setServerDocs] = useState<ServerDoc[]>([]);
  const [serverBusy, setServerBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [previewFormat, setPreviewFormat] = useState<string | null>(null);
  const authed = useRequireAuth();

  // Mount gate: library, session and current-resume all live in the
  // browser, which the server never sees — first paint is a skeleton on
  // both sides, then the real page hydrates without mismatches.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setMounted(true);
      if (getToken()) setServerBusy(true);
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const current = mounted ? loadLocal() : null;

  useEffect(() => {
    if (!getToken()) return;
    let active = true;
    void api.auth.me()
      .then((u) => {
        if (!active) return;
        setUser(u);
        return api.profile.get().then((p) => {
          if (active) setProfile(p);
          return api.formats().then((f) => {
            if (active) setPreviewFormat((f.formats.find((x) => x.ats_safe) ?? f.formats[0])?.id ?? null);
            return api.library.list();
          });
        });
      })
      .then((list) => {
        if (!active || !list) return;
        setServerDocs(Array.isArray(list) ? list : []);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setServerError(err instanceof Error ? err.message : "Could not load your library");
      })
      .finally(() => active && setServerBusy(false));
    return () => {
      active = false;
    };
  }, []);

  const refreshServer = () => {
    setServerBusy(true);
    setServerError(null);
    setRefreshedNote(null);
    void api.library.list()
      .then((list) => {
        setServerDocs(list);
        setRefreshedNote("Up to date ✓");
      })
      .catch((err: unknown) => setServerError(err instanceof Error ? err.message : "Could not load your library"))
      .finally(() => setServerBusy(false));
  };

  const snapshotCurrent = () => {
    if (!current?.resume) return;
    const doc = {
      id: newLocalId(),
      name: name.trim() || current.resume.name || `Resume ${docs.length + 1}`,
      updated_at: nowIso(),
      company: current.company ?? "",
      role: current.role ?? "",
      resume: current.resume,
      jd: current.jd ?? "",
    };
    setDocs(saveToLibrary(doc));
    setName("");
  };

  const open = (id: string) => {
    const doc = docs.find((d) => d.id === id);
    if (!doc) return;
    saveLocal(doc.resume, doc.jd, doc.company, doc.role);
    router.push("/editor");
  };

  const openServer = (doc: ServerDoc) => {
    saveLocal(doc.resume, doc.job_description, doc.company, doc.role);
    router.push("/editor");
  };

  const saveCurrentToAccount = () => {
    if (!current?.resume) return;
    setServerBusy(true);
    setServerError(null);
    void api.library.create({
      name: name.trim() || current.resume.name || "Untitled resume",
      company: current.company ?? "",
      role: current.role ?? "",
      job_description: current.jd ?? "",
      resume: current.resume,
    })
      .then((doc) => {
        setServerDocs((prev) => [doc, ...prev]);
        setName("");
      })
      .catch((err: unknown) => setServerError(err instanceof Error ? err.message : "Save failed"))
      .finally(() => setServerBusy(false));
  };

  const deleteServer = (id: string) => {
    void api.library.remove(id)
      .then(() => setServerDocs((prev) => prev.filter((d) => d.id !== id)))
      .catch((err: unknown) => setServerError(err instanceof Error ? err.message : "Delete failed"));
  };

  const duplicateServer = (id: string) => {
    setServerBusy(true);
    void api.library.duplicate(id)
      .then((doc) => setServerDocs((prev) => [doc, ...prev]))
      .catch((err: unknown) => setServerError(err instanceof Error ? err.message : "Duplicate failed"))
      .finally(() => setServerBusy(false));
  };

  const duplicateLocal = (id: string) => {
    const doc = docs.find((d) => d.id === id);
    if (!doc) return;
    setDocs(saveToLibrary({
      ...doc,
      id: newLocalId(),
      name: `${doc.name} (copy)`,
      updated_at: nowIso(),
    }));
  };

  const [refreshedNote, setRefreshedNote] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [shareLinks, setShareLinks] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<"updated" | "name" | "score">("updated");
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);

  // ---- Bento: one working resume drives Score + Patterns -----------------
  // The picker defaults to the in-progress copy (what Start just loaded),
  // falling back to the newest saved resume. Everything below scores,
  // analyzes, borrows and drafts against this one explicit resume — no
  // silent localStorage reads, no guessing.
  const [workKey, setWorkKey] = useState<string | null>(null);
  const [tileJd, setTileJd] = useState("");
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
  const [coverDoc, setCoverDoc] = useState<UnifiedDoc | null>(null);
  const [coverJd, setCoverJd] = useState("");
  const [coverResult, setCoverResult] = useState<CoverLetterResponse | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const [coverCopied, setCoverCopied] = useState(false);
  // Compact intake (Start tile) state. Company, role and JD prefill from
  // the working copy so returning users don't retype their target —
  // lazy initializers run once, so typed edits are never clobbered.
  const [startFile, setStartFile] = useState<File | null>(null);
  const [startPasted, setStartPasted] = useState("");
  const [startBusy, setStartBusy] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [startRecovery, setStartRecovery] = useState<string | null>(null);
  const [startJd, setStartJd] = useState(() => (typeof window === "undefined" ? "" : (loadLocal().jd ?? "")));
  const [startCompany, setStartCompany] = useState(() => (typeof window === "undefined" ? "" : (loadLocal().company ?? "")));
  const [startRole, setStartRole] = useState(() => (typeof window === "undefined" ? "" : (loadLocal().role ?? "")));
  const [needResume, setNeedResume] = useState(false);
  // The Start tile's file picker, also opened by the empty-state Upload
  // button below — one input, two doors, so the picked file always lands
  // in the same place with its company/role/JD around it.
  const startFileRef = useRef<HTMLInputElement>(null);

  // One menu open at a time; tapping anywhere else dismisses it.
  useEffect(() => {
    if (!openMenu) return;
    const onPointer = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest("[data-card-menu]")) setOpenMenu(null);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [openMenu ]);

  const startBlank = (company = "", role = "", jd = "") => {
    saveLocal(blankResumeFromProfile(profile), jd, company, role);
    router.push("/editor");
  };

  // One list, two homes: account copies carry scores and sync everywhere,
  // device copies stay on this browser. Badges say which is which — the
  // page never asks the user to learn two libraries.
  type UnifiedDoc = {
    key: string; name: string; company: string; role: string;
    updated_at: string; resume: Resume; score: number | null;
    source: "account" | "device"; server?: ServerDoc; localId?: string;
  };
  const allDocs: UnifiedDoc[] = [
    ...serverDocs.map((d) => ({
      key: `account-${d.id}`, name: d.name, company: d.company, role: d.role,
      updated_at: d.updated_at, resume: d.resume, score: d.score,
      source: "account" as const, server: d,
    })),
    ...docs.map((d) => ({
      key: `device-${d.id}`, name: d.name, company: d.company, role: d.role,
      updated_at: d.updated_at, resume: d.resume, score: null,
      source: "device" as const, localId: d.id,
    })),
  ].sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
  const visibleAll = allDocs
    .filter((d) =>
      !query.trim() ||
      `${d.name} ${d.company} ${d.role}`.toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "score") return (b.score ?? -1) - (a.score ?? -1);
      return a.updated_at < b.updated_at ? 1 : -1;
    });

  const openUnified = (d: UnifiedDoc) => {
    if (d.server) openServer(d.server);
    else if (d.localId) open(d.localId);
  };

  // Working resume: the one Score, Patterns, borrow and cover act on.
  // Explicit picker, honest default (in-progress copy, else newest saved).
  const workOptions: { key: string; label: string }[] = [
    ...(current?.resume && hasResumeContent(current.resume)
      ? [{ key: "working", label: `In progress: ${current.resume.name?.trim() || "Unnamed resume"}` }]
      : []),
    ...visibleAll.map((d) => ({ key: d.key, label: `${d.name} · ${[d.company, d.role].filter(Boolean).join(" · ") || "no target"}` })),
  ];
  const effectiveWorkKey = workKey ?? workOptions[0]?.key ?? null;
  const workingDoc: UnifiedDoc | null =
    effectiveWorkKey === "working" && current?.resume
      ? { key: "working", name: current.resume.name?.trim() || "In progress", company: current.company ?? "", role: current.role ?? "", updated_at: current.saved_at, resume: current.resume, score: null, source: "device" as const }
      : (visibleAll.find((d) => d.key === effectiveWorkKey) ?? null);
  const workingJd = tileJd || current?.jd || "";

  // Patterns follow the working resume automatically (rules-based, cheap).
  // (rAF, not sync setState: the lint rule bans setState in effect bodies.)
  useEffect(() => {
    if (!authed || !workingDoc) return;
    let active = true;
    const id = requestAnimationFrame(() => {
      if (!active) return;
      setPatternsBusy(true);
      setPatternsError(null);
    });
    void api
      .patternsAnalyze(workingDoc.resume, workingJd, 6)
      .then((out) => active && setPatterns(out.patterns))
      .catch((err: unknown) => active && setPatternsError(err instanceof Error ? err.message : "Patterns failed"))
      .finally(() => active && setPatternsBusy(false));
    return () => {
      active = false;
      cancelAnimationFrame(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed, workingDoc?.key, workingJd]);

  // ?need=resume lands here from the editor when a step needs a resume.
  // (rAF, not sync setState: the lint rule bans setState in effect bodies.)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        if (new URLSearchParams(window.location.search).get("need") === "resume") setNeedResume(true);
      } catch {
        /* ignore */
      }
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const runScore = () => {
    if (!workingDoc || scoring) return;
    scoreFresh(workingDoc.resume, workingJd);
  };

  // Score an explicit resume + JD pair (the working-doc state may not have
  // re-rendered yet when the user clicks Check score).
  function scoreFresh(resume: Resume, jd: string) {
    if (scoring) return;
    setScoring(true);
    setScoreError(null);
    void api
      .score(resume, jd)
      .then((scored) => {
        setScoreResult(scored);
        setShowBreakdown(true);
        markMilestone("scored", resumeFingerprint(resume));
        if (jd.trim()) {
          void api.tailorCheck(resume, jd).then(setScoreTailor).catch(() => undefined);
        } else {
          setScoreTailor(null);
        }
        void api.parserView(resume).then(setScoreParser).catch(() => undefined);
      })
      .catch((err: unknown) => setScoreError(err instanceof Error ? err.message : "Scoring failed"))
      .finally(() => setScoring(false));
  };

  const startUpload = async (pastedText?: string) => {
    if (startBusy) return;
    if (!startFile && !(pastedText ?? startPasted).trim()) return;
    setStartBusy(true);
    setStartError(null);
    setStartRecovery(null);
    try {
      const uploaded = startFile ? await api.upload(startFile) : await api.parseText((pastedText ?? startPasted).trim());
      const resume = normalizeResume(uploaded.resume);
      saveLocal(resume, startJd, startCompany, startRole);
      setStartFile(null);
      setStartPasted("");
      setTileJd(startJd);
      setScoreResult(null);
      setShowBreakdown(false);
      markMilestone("edited", resumeFingerprint(resume));
      // Upload only loads. Scoring stays an explicit click in 02, and
      // editing happens in the live editor, which we open right away.
      router.push("/editor");
      return;
    } catch (err) {
      const raw = err instanceof Error ? err.message : "Upload failed";
      if (startFile?.name.toLowerCase().endsWith(".pdf")) {
        try {
          const diag = await api.diagnosePdf(startFile);
          if (!diag.readable) {
            setStartRecovery(diag.message);
            return;
          }
        } catch {
          /* fall through to the raw error */
        }
      }
      setStartError(raw);
    } finally {
      setStartBusy(false);
    }
  };

  const startRestoreBackup = async (backup: File | null) => {
    if (!backup) return;
    try {
      const parsed = JSON.parse(await backup.text()) as { resume?: Resume; jd?: string; company?: string; role?: string };
      if (!parsed.resume) throw new Error("That's not a resume backup. It has no resume in it.");
      const resume = normalizeResume(parsed.resume);
      saveLocal(resume, typeof parsed.jd === "string" ? parsed.jd : startJd, typeof parsed.company === "string" ? parsed.company : startCompany, typeof parsed.role === "string" ? parsed.role : startRole);
      setScoreResult(null);
      setShowBreakdown(false);
    } catch (err) {
      setStartError(err instanceof Error ? err.message : "Could not read that backup file.");
    }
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
      } else if (doc.localId) {
        setDocs(saveToLibrary({ id: doc.localId, name: doc.name, updated_at: nowIso(), company: doc.company, role: doc.role, resume, jd: "" }));
      } else if (doc.key === "working") {
        saveLocal(resume, current?.jd ?? "", current?.company ?? "", current?.role ?? "");
      }
      setBorrowDone(fresh.length > 0 ? `Added ${fresh.length} skill${fresh.length === 1 ? "" : "s"} you confirmed to “${doc.name}”.` : "Those skills were already on that resume. Nothing to add.");
      setBorrowChecked([]);
    } catch (err) {
      setBorrowDone(err instanceof Error ? err.message : "Couldn't update that resume.");
    } finally {
      setBorrowBusy(false);
    }
  };

  const openCover = (d: UnifiedDoc) => {
    setCoverDoc(d);
    setCoverJd(d.server?.job_description ?? "");
    setCoverResult(null);
    setCoverError(null);
  };

  const runCover = async () => {
    if (!coverDoc || coverBusy) return;
    setCoverBusy(true);
    setCoverError(null);
    setCoverCopied(false);
    try {
      const out = await api.coverLetter(coverDoc.resume, coverJd, coverDoc.company, coverDoc.role);
      setCoverResult(out);
    } catch (err) {
      setCoverError(err instanceof Error ? err.message : "Cover letter failed");
    } finally {
      setCoverBusy(false);
    }
  };
  const duplicateUnified = (d: UnifiedDoc) => {
    if (d.server) duplicateServer(d.server.id);
    else if (d.localId) duplicateLocal(d.localId);
  };
  const deleteUnified = (d: UnifiedDoc) => {
    if (d.server) deleteServer(d.server.id);
    else if (d.localId) setDocs(deleteFromLibrary(d.localId));
  };

  const downloadUnified = async (d: UnifiedDoc) => {
    if (actionBusy) return;
    setActionBusy(d.key);
    setActionError(null);
    try {
      const blob = await api.exportDocx(d.resume, previewFormat ?? "bridge", "hrbridge");
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${(d.name || "resume").replace(/\s+/g, "_").toLowerCase()}.docx`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Download failed. Please try again in a moment.");
    } finally {
      setActionBusy(null);
    }
  };

  const shareUnified = async (d: UnifiedDoc) => {
    if (actionBusy) return;
    setActionBusy(d.key);
    setActionError(null);
    try {
      const out = await api.share(d.resume, previewFormat ?? "bridge", "hrbridge");
      const url = `${window.location.origin}/share/${out.token}`;
      setShareLinks((prev) => ({ ...prev, [d.key]: url }));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Share failed. Please try again in a moment.");
    } finally {
      setActionBusy(null);
    }
  };

  const askDelete = (d: UnifiedDoc) => {
    if (!window.confirm(`Delete “${d.name}”? This can't be undone.`)) return;
    deleteUnified(d);
    setOpenMenu(null);
  };

  const onCardMenuKeys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setOpenMenu(null);
      (e.currentTarget as HTMLElement).querySelector<HTMLButtonElement>("button[aria-haspopup]")?.focus();
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const items = Array.from(
        (e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
      );
      if (items.length === 0) return;
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = e.key === "ArrowDown" ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
      items[next].focus();
    }
  };

  if (!mounted || !authed) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading documents">
        <div className="card h-32 animate-pulse" />
        <div className="card h-64 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Your workspace"
        title="My resumes"
        description="One saved copy per job. Open any to keep editing, or duplicate one as the starting point for the next."
        accent="pine"
        actions={
          <>
            <Link href="/profile" className="btn-secondary px-5 py-2.5 text-sm">Career profile</Link>
            <button onClick={() => startBlank(current?.company ?? "", current?.role ?? "", current?.jd ?? "")} className="btn-secondary flex items-center gap-2 px-5 py-2.5 text-sm">
              <Icon name="add" /> Blank resume
            </button>
            <button type="button" onClick={() => startFileRef.current?.click()} className="btn-primary flex items-center gap-2 px-5 py-2.5 text-sm"><Icon name="add" /> Upload resume</button>
          </>
        }
      />

      {current?.resume && hasResumeContent(current.resume) && !isSampleResume(current.resume) ? (
        <section aria-label="Continue where you left off" className="card glass flex flex-wrap items-center gap-3 p-4">
          <p className="min-w-0 flex-1 text-sm leading-relaxed">
            <strong>Pick up where you left off:</strong> {current.resume.name?.trim() || "Unnamed resume"}
            {[current.company, current.role].filter(Boolean).join(" · ") ? ` · ${[current.company, current.role].filter(Boolean).join(" · ")}` : null}
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/editor" className="btn-primary px-4 py-2 text-sm">Open in editor</Link>
            <Link href="/dashboard#score" className="btn-secondary px-4 py-2 text-sm">Check the score</Link>
          </div>
        </section>
      ) : null}

      {profile && !profile.phone && !profile.location && !profile.summary && profile.skills.length === 0 ? (
        <section className="card flex flex-wrap items-center gap-3 p-4" aria-label="Set up your profile">
          <p className="min-w-0 flex-1 text-sm text-[var(--color-muted)]">
            <strong className="text-[var(--color-ink)]">Two minutes, once:</strong> fill your career profile and every new resume starts prefilled.
          </p>
          <Link href="/profile" className="btn-primary shrink-0 px-4 py-2 text-sm">Set up profile</Link>
        </section>
      ) : null}

      <div className="grid items-start gap-4">
        <section id="start" aria-label="Start a resume" className="card scroll-mt-32 p-5">
          <p className="eyebrow">01 · Start</p>
          <h2 className="mt-2 font-[family-name:var(--font-display)] text-lg font-bold">New resume in</h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--color-muted)]">
            Everything here happens on this page: load or paste a resume and set the target. Scoring runs in <Link href="#score" className="font-semibold underline underline-offset-2">02</Link>, edits happen in the <Link href="/editor" className="font-semibold underline underline-offset-2">live editor</Link>.
          </p>
          {needResume ? (
            <p role="status" className="mt-2 rounded-xl bg-[var(--color-paper)] p-2.5 text-xs leading-relaxed">
              <strong>That step needs a resume first.</strong> Load one below. Scoring and editing have nothing to work on yet.
            </p>
          ) : null}
          <p className="mt-2 text-xs text-[var(--color-muted)]">
            {current?.resume && hasResumeContent(current.resume)
              ? <>Loaded: <strong className="text-[var(--color-ink)]">{current.resume.name?.trim() || "Unnamed resume"}</strong></>
              : "No resume loaded yet. Upload, paste, or start blank."}
          </p>
          <label className="mt-3 block cursor-pointer rounded-[20px] border-2 border-dashed px-4 py-4 text-center text-sm transition-colors hover:border-[var(--color-ink)]" style={{ borderColor: "var(--color-line)" }}>
            <input
              ref={startFileRef}
              type="file"
              accept=".pdf,.docx,.txt"
              className="hidden"
              onChange={(e) => {
                setStartFile(e.target.files?.[0] ?? null);
                setStartError(null);
                e.target.value = "";
                // Picked from the empty state below: bring the Start tile
                // into view so the file chip and Load button are seen.
                document.getElementById("start")?.scrollIntoView({
                  behavior: reduceMotion ? "auto" : "smooth",
                  block: "start",
                });
              }}
            />
            {startFile ? <><span className="chip mr-2" style={{ background: "var(--color-pine)", color: "#fff" }}>Ready</span><span className="font-semibold">{startFile.name}</span></> : <span className="text-[var(--color-muted)]">Choose a <strong className="text-[var(--color-ink)]">PDF or Word</strong> file</span>}
          </label>
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-xs font-semibold underline underline-offset-4">Paste text or restore a backup instead</summary>
            <textarea value={startPasted} onChange={(e) => setStartPasted(e.target.value)} rows={4} aria-label="Paste resume text" placeholder="Paste resume text here…" className="field-input mt-2" />
            <label className="mt-2 block cursor-pointer text-xs font-semibold underline underline-offset-4">
              or restore from a backup file (.json)
              <input
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => { void startRestoreBackup(e.target.files?.[0] ?? null); e.target.value = ""; }}
              />
            </label>
          </details>
          <form onSubmit={(e) => { e.preventDefault(); void startUpload(); }}>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="tile-company" className="text-xs font-semibold text-[var(--color-muted)]">Company</label>
              <input id="tile-company" value={startCompany} onChange={(e) => setStartCompany(e.target.value)} placeholder="Google" autoComplete="off" className="field-input mt-1" />
            </div>
            <div>
              <label htmlFor="tile-role" className="text-xs font-semibold text-[var(--color-muted)]">Role</label>
              <input id="tile-role" value={startRole} onChange={(e) => setStartRole(e.target.value)} placeholder="Analyst" autoComplete="off" className="field-input mt-1" />
            </div>
          </div>
          <div className="mt-2">
            <label htmlFor="tile-jd" className="text-xs font-semibold text-[var(--color-muted)]">Job post <span className="font-normal">(optional, drives score + fit)</span></label>
            <textarea id="tile-jd" value={startJd} onChange={(e) => setStartJd(e.target.value)} rows={3} placeholder="Paste the job post…" className="field-input mt-1" />
          </div>
          {startError ? <p role="alert" className="mt-2 text-xs text-[var(--color-ember-deep)]">{startError}</p> : null}
          {startRecovery ? <p role="alert" className="mt-2 rounded-xl bg-[var(--color-paper)] p-2.5 text-xs leading-relaxed">{startRecovery} Export a fresh copy from Word or Google Docs, or paste the text above.</p> : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="submit" disabled={(!startFile && !startPasted.trim()) || startBusy} className="btn-primary flex-1 px-4 py-2 text-sm disabled:opacity-50">
              {startBusy ? "Reading…" : "Load into workspace"}
            </button>
            <button type="button" onClick={() => startBlank(startCompany, startRole, startJd)} className="btn-secondary px-4 py-2 text-sm">Blank canvas</button>
          </div>
          <p className="mt-2 text-xs text-[var(--color-muted)]">Loading opens the resume in the editor. Scoring is always a separate click in 02.</p>
          </form>
        </section>

        <section id="score" aria-label="ATS score" className="card scroll-mt-32 p-5">
          <p className="eyebrow">02 · Score</p>
          <h2 className="mt-2 font-[family-name:var(--font-display)] text-lg font-bold">Check the match</h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--color-muted)]">
            Scored right here from your working resume and job post — nothing opens elsewhere. Each fix tells you where to apply it: most land in the <Link href="/editor" className="font-semibold underline underline-offset-2">live editor</Link>.
          </p>
          <form onSubmit={(e) => { e.preventDefault(); runScore(); }}>
          <div className="mt-3">
            <label htmlFor="tile-resume" className="text-xs font-semibold text-[var(--color-muted)]">Resume to score</label>
            {workOptions.length > 0 ? (
              <select id="tile-resume" value={effectiveWorkKey ?? ""} onChange={(e) => { setWorkKey(e.target.value); setScoreResult(null); setShowBreakdown(false); }} className="field-input mt-1">
                {workOptions.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
              </select>
            ) : (
              <p className="mt-1 text-xs text-[var(--color-muted)]">Load a resume in the Start tile first.</p>
            )}
          </div>
          <div className="mt-2">
            <label htmlFor="tile-score-jd" className="text-xs font-semibold text-[var(--color-muted)]">Job post</label>
            <textarea id="tile-score-jd" value={tileJd} onChange={(e) => setTileJd(e.target.value)} rows={3} placeholder="Paste the job post: requirements, skills, everything." className="field-input mt-1" />
          </div>
          {scoreError ? <p role="alert" className="mt-2 text-xs text-[var(--color-ember-deep)]">{scoreError}</p> : null}
          {scoreResult ? (
            <div role="status" className="mt-3 rounded-xl bg-[var(--color-paper)] p-3 text-sm">
              <p><strong className="font-[family-name:var(--font-display)] text-2xl tabular-nums">{scoreResult.score}</strong> <span className="text-xs text-[var(--color-muted)]">/ 100 · {scoreResult.verdict.replace("_", " ")}</span></p>
              <p className="mt-1 text-xs text-[var(--color-muted)]">{scoreResult.missing_keywords.length + scoreResult.missing_skills.length} terms missing. The breakdown names every one.</p>
            </div>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="submit" disabled={!workingDoc || scoring} className="btn-primary flex-1 px-4 py-2 text-sm disabled:opacity-50">
              {scoring ? "Scoring…" : "Check score"}
            </button>
            {scoreResult ? (
              <Link href="#score-breakdown" onClick={() => setShowBreakdown(true)} className="btn-secondary px-4 py-2 text-sm">Full breakdown</Link>
            ) : null}
          </div>
          </form>
        </section>

        <section id="patterns" aria-label="Proven patterns" className="card scroll-mt-32 p-5">
          <p className="eyebrow">03 · Patterns</p>
          <h2 className="mt-2 font-[family-name:var(--font-display)] text-lg font-bold">Winning shapes</h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--color-muted)]">
            Matched right here against your working resume. Skills you borrow are added to it, then take it to the <Link href="/editor" className="font-semibold underline underline-offset-2">live editor</Link> to place them.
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
          {patterns.length > 0 ? (
            <Link
              href="#patterns-detail"
              onClick={() => setShowAllPatterns(true)}
              className="btn-secondary mt-3 inline-block px-4 py-2 text-sm"
            >
              Compare all {patterns.length}
            </Link>
          ) : null}
        </section>
      </div>

      {showBreakdown && scoreResult && workingDoc ? (
        <section id="score-breakdown" aria-label="Score breakdown" className="scroll-mt-32">
          <ScoreResults
            input={{ resume: workingDoc.resume, jd: workingJd, company: workingDoc.company, role: workingDoc.role }}
            result={scoreResult}
            tailor={scoreTailor}
            parser={scoreParser}
            onChanged={runScore}
          />
        </section>
      ) : null}

      {showAllPatterns && patterns.length > 0 && workingDoc ? (
        <section id="patterns-detail" aria-label="All matched patterns" className="scroll-mt-32 space-y-3">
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

      {!user ? (
        <section className="card flex flex-wrap items-center gap-3 p-4">
          <p className="min-w-0 flex-1 text-sm text-[var(--color-muted)]">
            <strong className="text-[var(--color-ink)]">Want your resumes on every device?</strong>{" "}
            Create a free account. Each saved resume keeps its own company, role and job post.
          </p>
          <Link href="/signup" className="btn-primary px-4 py-2 text-sm">Sign up free</Link>
          <Link href="/login" className="btn-secondary px-4 py-2 text-sm">Sign in</Link>
        </section>
      ) : (
        <section className="card p-4" aria-label="Save the current page">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-[family-name:var(--font-display)] text-base font-bold">Save the current page</h2>
            {serverBusy ? <span className="text-xs text-[var(--color-muted)]">Syncing…</span> : null}
            {refreshedNote && !serverBusy ? <span role="status" className="text-xs font-semibold text-[var(--color-pine-deep)]">{refreshedNote}</span> : null}
            <div className="ml-auto flex gap-2">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Label for current resume (optional)" className="field-input max-w-xs" />
              <button onClick={saveCurrentToAccount} disabled={!current?.resume || serverBusy} className="btn-primary shrink-0 px-4 py-2 text-sm disabled:opacity-50">
                Save as new resume
              </button>
            </div>
          </div>
          {!current?.resume ? (
            <p className="mt-2 text-xs text-[var(--color-muted)]">Load or create a resume first. There&apos;s nothing to save yet.</p>
          ) : null}
          {serverError ? (
            <p role="alert" className="mt-2 text-sm text-[var(--color-ember-deep)]">{serverError}</p>
          ) : null}
        </section>
      )}

      {allDocs.length > 0 ? (
        <section className="card flex flex-wrap items-center gap-2 p-4" aria-label="Find and sort resumes">
          <input value={query} onChange={(e) => setQuery(e.target.value)} type="search" enterKeyHint="search" placeholder="Search name, company, role…" className="field-input max-w-xs" aria-label="Search your resumes" />
          {allDocs.length > 1 ? (
            <label className="flex items-center gap-2 text-xs font-semibold text-[var(--color-muted)]">
              Sort
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as "updated" | "name" | "score")}
                className="field-input w-auto"
                aria-label="Sort resumes"
              >
                <option value="updated">Recently updated</option>
                <option value="name">Name A–Z</option>
                <option value="score">Highest score</option>
              </select>
            </label>
          ) : null}
          {!user ? (
            <>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Label for current resume (optional)" className="field-input max-w-xs" />
              <button onClick={snapshotCurrent} disabled={!current?.resume} title={!current?.resume ? "Load or create a resume first. There's nothing to snapshot yet." : undefined} className="btn-secondary px-4 py-2 text-sm disabled:opacity-50">
                Snapshot current into this device
              </button>
            </>
          ) : (
            <button onClick={refreshServer} className="btn-secondary px-4 py-2 text-sm">Refresh</button>
          )}
          {!user && !current?.resume ? <span className="self-center text-xs text-[var(--color-muted)]">Upload a resume first, then snapshot it here.</span> : null}
        </section>
      ) : null}
      {actionError ? (
        <p role="alert" className="rounded-xl border-2 border-[var(--color-ember)] bg-white px-4 py-3 text-sm text-[var(--color-ember-deep)]">{actionError}</p>
      ) : null}

      <h2 className="font-[family-name:var(--font-display)] text-base font-bold">
        Your resumes <span className="text-sm font-normal text-[var(--color-muted)]">{allDocs.length > 0 ? `· ${allDocs.length} saved` : ""}</span>
      </h2>
      {allDocs.length === 0 ? (
        <motion.div
          className="card p-8 text-center"
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
        >
          <p className="font-semibold">No resumes here yet.</p>
          <p className="mt-1 text-sm text-[var(--color-muted)]">Upload one, or start fresh in the editor. It&apos;ll land here on its own.</p>
          <div className="mt-4 flex justify-center gap-2">
            <button type="button" onClick={() => startFileRef.current?.click()} className="btn-primary px-5 py-2.5 text-sm">Upload</button>
            <button onClick={() => startBlank()} className="btn-secondary px-5 py-2.5 text-sm">Blank canvas</button>
          </div>
        </motion.div>
      ) : visibleAll.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="font-semibold">Nothing matches “{query}”.</p>
          <p className="mt-1 text-sm text-[var(--color-muted)]">Try a shorter search. Company or role is usually enough.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence initial={false}>
            {visibleAll.map((d) => (
              <motion.article
                key={d.key}
                className="card glass flex flex-col p-5"
                initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
              >
              {previewFormat ? (
                <div className="mb-3">
                  <DocPreview resume={d.resume} formatId={previewFormat} themeId="hrbridge" label={`Preview of ${d.name}`} />
                </div>
              ) : null}
              <div className="flex items-start gap-2">
                <h2 className="min-w-0 flex-1 truncate font-bold">{d.name}</h2>
                <div className="relative shrink-0" data-card-menu onKeyDown={onCardMenuKeys}>
                  <button
                    type="button"
                    onClick={() => setOpenMenu(openMenu === d.key ? null : d.key)}
                    aria-expanded={openMenu === d.key}
                    aria-haspopup="menu"
                    aria-label={`Options for ${d.name}`}
                    className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--color-line)] bg-white text-lg font-bold"
                    style={{ boxShadow: "0 2px 8px rgb(30 41 59 / 0.15)" }}
                  >
                    <span aria-hidden="true">⋮</span>
                  </button>
                  {openMenu === d.key ? (
                    <div
                      role="menu"
                      aria-label={`Resume options for ${d.name}`}
                      className="absolute right-0 z-50 mt-2 w-48 origin-top-right p-2"
                      style={{ background: "var(--color-card)", borderRadius: 6, boxShadow: "inset 0 0 0 1px rgb(30 41 59 / 0.1), 0 24px 48px -20px rgb(30 41 59 / 0.4)", transformOrigin: "top right" }}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        disabled={actionBusy === d.key}
                        onClick={() => { setOpenMenu(null); void downloadUnified(d); }}
                        className="menu-hover block w-full px-3 py-2 text-left text-sm font-semibold disabled:opacity-50"
                      >
                        {actionBusy === d.key ? "Working…" : "Download .docx"}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={actionBusy === d.key}
                        onClick={() => { setOpenMenu(null); void shareUnified(d); }}
                        className="menu-hover block w-full px-3 py-2 text-left text-sm font-semibold disabled:opacity-50"
                      >
                        {actionBusy === d.key ? "Working…" : "Share link"}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => { setOpenMenu(null); openCover(d); }}
                        className="menu-hover block w-full px-3 py-2 text-left text-sm font-semibold"
                      >
                        Cover letter…
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => { setOpenMenu(null); duplicateUnified(d); }}
                        className="menu-hover block w-full px-3 py-2 text-left text-sm font-semibold"
                      >
                        Duplicate
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => askDelete(d)}
                        className="menu-hover block w-full px-3 py-2 text-left text-sm font-semibold text-[var(--color-ember-deep)]"
                      >
                        Delete…
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                {d.source === "account" ? (
                  <span className="chip font-bold" style={{ background: "var(--color-pine)", color: "#fff" }}>On your account ✓</span>
                ) : (
                  <span className="chip border border-[var(--color-line)] bg-white">This device only</span>
                )}
              </p>
              <p className="mt-0.5 truncate text-xs text-[var(--color-muted)]">{[d.company, d.role].filter(Boolean).join(" · ") || "No target yet"} · {dateLabel(d.updated_at)}</p>
              {d.score !== null ? (
                <p className="mt-1 text-xs tabular-nums text-[var(--color-muted)]">
                  <span className="chip mr-1" style={{ background: "var(--color-pine)", color: "#fff" }}>ATS {d.score}</span>
                </p>
              ) : null}
              <p className="mt-2 line-clamp-2 text-[13px] text-[var(--color-muted)]">{d.resume.summary || `${d.resume.experience.length} roles · ${d.resume.skills.length} skills`}</p>
              {shareLinks[d.key] ? (
                <div role="status" className="mt-2 rounded-xl bg-[var(--color-paper)] p-2.5 text-xs">
                  <span className="font-semibold">Share link ready:</span>
                  <div className="mt-1">
                    <ShareRow url={shareLinks[d.key]} label={d.name ? `Resume: ${d.name}` : "My resume"} onDismiss={() => setShareLinks((prev) => { const next = { ...prev }; delete next[d.key]; return next; })} />
                  </div>
                </div>
              ) : null}
              <div className="mt-3 flex gap-2">
                <button onClick={() => openUnified(d)} className="btn-primary flex-1 px-3 py-1.5 text-xs">Open in editor</button>
              </div>
              </motion.article>
            ))}
          </AnimatePresence>
        </div>
      )}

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
            className="card max-h-[85vh] w-full max-w-lg space-y-3 overflow-auto p-6"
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
              <button onClick={() => openUnified(borrow.doc)} className="btn-secondary px-5 py-2.5 text-sm">Open in editor</button>
              <button onClick={() => setBorrow(null)} className="px-3 py-2 text-xs font-semibold underline underline-offset-2">Close</button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
      </AnimatePresence>

      <AnimatePresence>
      {coverDoc ? (
        <motion.div
          key="cover-dialog"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "var(--color-scrim)" }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={reduceMotion ? { duration: 0.15 } : { duration: 0.2 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setCoverDoc(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setCoverDoc(null);
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cover-title"
            className="card max-h-[85vh] w-full max-w-2xl space-y-3 overflow-auto p-6"
            style={{ transformOrigin: "center" }}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
            animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
            transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
          >
            <h2 id="cover-title" className="font-[family-name:var(--font-display)] text-lg font-bold">
              Cover letter · {coverDoc.name}
            </h2>
            <p className="text-xs leading-relaxed text-[var(--color-muted)]">Drafted from this resume&apos;s own facts for the post below. Check every line before you send it.</p>
            <div>
              <label htmlFor="cover-jd" className="text-xs font-semibold text-[var(--color-muted)]">Job post for this letter</label>
              <textarea id="cover-jd" value={coverJd} onChange={(e) => setCoverJd(e.target.value)} rows={5} placeholder="Paste the job post this letter answers…" className="field-input mt-1" />
            </div>
            {coverError ? <p role="alert" className="text-xs text-[var(--color-ember-deep)]">{coverError}</p> : null}
            {coverResult ? (
              <div className="space-y-2 rounded-xl bg-[var(--color-paper)] p-4 text-sm leading-relaxed">
                <p className="text-xs font-semibold text-[var(--color-muted)]">{coverResult.subject}</p>
                <p>{coverResult.greeting}</p>
                <p className="whitespace-pre-wrap">{coverResult.body}</p>
                <p>{coverResult.sender}</p>
                {coverResult.gaps.length > 0 ? <p className="text-xs text-[var(--color-muted)]">Gaps this letter is honest about: {coverResult.gaps.join("; ")}</p> : null}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button onClick={() => void runCover()} disabled={coverBusy || !coverJd.trim()} className="btn-primary px-5 py-2.5 text-sm disabled:opacity-50">
                {coverBusy ? "Drafting…" : coverResult ? "Re-draft" : "Draft from my resume"}
              </button>
              {coverResult ? (
                <button
                  onClick={() => {
                    void navigator.clipboard?.writeText(`${coverResult.subject}\n\n${coverResult.greeting}\n\n${coverResult.body}\n\n${coverResult.sender}`).catch(() => undefined);
                    setCoverCopied(true);
                    window.setTimeout(() => setCoverCopied(false), 2000);
                  }}
                  className="btn-secondary px-5 py-2.5 text-sm"
                >
                  {coverCopied ? "Copied ✓" : "Copy letter"}
                </button>
              ) : null}
              <button onClick={() => setCoverDoc(null)} className="px-3 py-2 text-xs font-semibold underline underline-offset-2">Close</button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
      </AnimatePresence>
    </div>
  );
}
