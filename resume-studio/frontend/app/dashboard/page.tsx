"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { UI_SPRING } from "@/lib/motion";

import {
  api,
  bindWorkspaceToUser,
  blankResumeFromProfile,
  clearEditorDocumentId,
  dateLabel,
  deleteFromLibrary,
  getToken,
  listLibrary,
  loadEditorUiPrefs,
  loadLocal,
  newLocalId,
  nowIso,
  saveEditorUiPrefs,
  saveLocal,
  saveToLibrary,
  setEditorDocumentId,
  type CoverLetterResponse,
  type Profile,
  type Resume,
  type ServerDoc,
  type User,
} from "@/lib/api";
import { useRequireAuth } from "@/components/RequireAuth";
import { Icon } from "@/components/Icon";
import { hasResumeContent, isSampleResume, resumeFingerprint } from "@/lib/sample";
import { DocPreview } from "@/components/DocPreview";
import { PageHeader } from "@/components/PageHeader";
import { ShareRow } from "@/components/ShareRow";

type DateValue = string | number;

/** Account APIs have returned both ISO strings and Unix seconds. Normalize
 * both (including numeric strings and accidental milliseconds) before sorting
 * or formatting so mixed libraries never order alphabetically by timestamp. */
function dateMilliseconds(value: DateValue): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.abs(value) < 100_000_000_000 ? value * 1000 : value;
  }
  const text = String(value ?? "").trim();
  if (!text) return 0;
  if (/^-?\d+(?:\.\d+)?$/.test(text)) {
    const numeric = Number(text);
    if (Number.isFinite(numeric)) return Math.abs(numeric) < 100_000_000_000 ? numeric * 1000 : numeric;
  }
  const parsed = Date.parse(text);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function displayDate(value: DateValue): string {
  const milliseconds = dateMilliseconds(value);
  return milliseconds > 0 ? dateLabel(new Date(milliseconds).toISOString()) : "date unknown";
}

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
  const [authLoading, setAuthLoading] = useState(false);
  const [authFailed, setAuthFailed] = useState(false);
  const [loadTick, setLoadTick] = useState(0);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileSettled, setProfileSettled] = useState(false);
  const [serverDocs, setServerDocs] = useState<ServerDoc[]>([]);
  const [serverBusy, setServerBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [previewFormat, setPreviewFormat] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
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
    const rid = requestAnimationFrame(() => {
      if (!active) return;
      setAuthLoading(true);
      setServerBusy(true);
      setProfileSettled(false);
    });
    void (async () => {
      // Independent loads: one ancillary failure (profile, formats) must
      // never strand the account library, and vice versa.
      const [meR, profR, fmtR, libR] = await Promise.allSettled([
        api.auth.me(),
        api.profile.get(),
        api.formats(),
        api.library.list(),
      ]);
      if (!active) return;
      if (meR.status === "fulfilled") {
        const bound = bindWorkspaceToUser(meR.value.id);
        if (!bound.ok) setActionError(bound.error ?? "Could not bind this browser workspace to your account.");
        setDocs(listLibrary());
        setUser(meR.value);
        setAuthFailed(false);
      } else {
        setAuthFailed(true);
        setServerError(meR.reason instanceof Error ? meR.reason.message : "Could not verify your sign-in");
      }
      if (profR.status === "fulfilled") setProfile(profR.value);
      if (fmtR.status === "fulfilled") {
        setPreviewFormat((fmtR.value.formats.find((x) => x.ats_safe) ?? fmtR.value.formats[0])?.id ?? null);
      }
      if (libR.status === "fulfilled") {
        setServerDocs(Array.isArray(libR.value) ? libR.value : []);
      } else if (meR.status === "fulfilled") {
        setServerError(libR.reason instanceof Error ? libR.reason.message : "Could not load your library");
      }
      setAuthLoading(false);
      setServerBusy(false);
      setProfileSettled(true);
    })();
    return () => {
      active = false;
      cancelAnimationFrame(rid);
    };
  }, [loadTick]);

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
    if (!current?.resume || !hasResumeContent(current.resume)) {
      setActionError("Load or type some resume content first. A blank page has nothing to snapshot yet.");
      return;
    }
    const doc = {
      id: newLocalId(),
      name: name.trim() || current.resume.name || `Resume ${docs.length + 1}`,
      updated_at: nowIso(),
      company: current.company ?? "",
      role: current.role ?? "",
      resume: current.resume,
      jd: current.jd ?? "",
      ...loadEditorUiPrefs(),
    };
    try {
      setDocs(saveToLibrary(doc));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not snapshot this resume on this device.");
      return;
    }
    setName("");
  };

  const confirmOpen = (resume: Resume, jd: string, name: string): boolean => {
    if (!current?.resume || !hasResumeContent(current.resume)) return true;
    const samePair = resumeFingerprint(current.resume) === resumeFingerprint(resume) && (current.jd ?? "") === jd;
    return samePair || window.confirm(`Open “${name}” and replace the current working draft? The copy saved in this list is untouched. Continue?`);
  };

  const open = (id: string) => {
    const doc = docs.find((d) => d.id === id);
    if (!doc || !confirmOpen(doc.resume, doc.jd, doc.name)) return;
    const res = saveLocal(doc.resume, doc.jd, doc.company, doc.role);
    if (!res.ok) {
      setActionError(res.error ?? "This resume could not be loaded on this device.");
      return;
    }
    const identity = setEditorDocumentId(id);
    if (!identity.ok) {
      setActionError(identity.error ?? "The editor document identity could not be saved.");
      return;
    }
    if (doc.formatId || doc.themeId || doc.pageSize || doc.hiddenSections) {
      saveEditorUiPrefs({ formatId: doc.formatId, themeId: doc.themeId, pageSize: doc.pageSize, hiddenSections: doc.hiddenSections, targetPages: doc.targetPages });
    }
    router.push("/editor");
  };

  const openServer = (doc: ServerDoc) => {
    if (!confirmOpen(doc.resume, doc.job_description, doc.name)) return;
    const res = saveLocal(doc.resume, doc.job_description, doc.company, doc.role);
    if (!res.ok) {
      setActionError(res.error ?? "This resume could not be loaded on this device.");
      return;
    }
    const identity = clearEditorDocumentId();
    if (!identity.ok) {
      setActionError(identity.error ?? "The previous editor document identity could not be cleared.");
      return;
    }
    const formatId = doc.format_id ?? doc.formatId;
    const themeId = doc.theme_id ?? doc.themeId;
    if (formatId || themeId || doc.pageSize || doc.hiddenSections) {
      saveEditorUiPrefs({ formatId, themeId, pageSize: doc.pageSize, hiddenSections: doc.hiddenSections, targetPages: doc.targetPages });
    }
    router.push("/editor");
  };

  const saveCurrentToAccount = () => {
    if (!current?.resume || !hasResumeContent(current.resume)) {
      setServerError("Load or type some resume content first. A blank page has nothing to save yet.");
      return;
    }
    setServerBusy(true);
    setServerError(null);
    const prefs = loadEditorUiPrefs();
    void api.library.create({
      name: name.trim() || current.resume.name || "Untitled resume",
      company: current.company ?? "",
      role: current.role ?? "",
      job_description: current.jd ?? "",
      resume: current.resume,
      format_id: prefs.formatId ?? "",
      theme_id: prefs.themeId ?? "",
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
    try {
      setDocs(saveToLibrary({
        ...doc,
        id: newLocalId(),
        name: `${doc.name} (copy)`,
        updated_at: nowIso(),
      }));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not duplicate this resume on this device.");
    }
  };

  const [refreshedNote, setRefreshedNote] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [shareLinks, setShareLinks] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<"updated" | "name" | "score">("updated");

  // Cover letter dialog state (per-card menu on the resume list below).
  const [coverDoc, setCoverDoc] = useState<UnifiedDoc | null>(null);
  const [coverJd, setCoverJd] = useState("");
  const [coverResult, setCoverResult] = useState<CoverLetterResponse | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const [coverCopied, setCoverCopied] = useState(false);

  // One menu open at a time; tapping anywhere else dismisses it.
  useEffect(() => {
    if (!openMenu) return;
    const onPointer = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest("[data-card-menu]")) setOpenMenu(null);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [openMenu ]);

  const startBlank = async (company = "", role = "", jd = "") => {
    // Clicking always works: if the profile load is still in flight, await
    // it here instead of refusing the click or racing it with an empty
    // prefill. A failed fetch falls back to whatever profile is loaded.
    let prof = profile;
    if (!profileSettled) {
      try {
        prof = await api.profile.get();
        setProfile(prof);
        setProfileSettled(true);
      } catch {
        prof = profile;
      }
    }
    if (current?.resume && hasResumeContent(current.resume)) {
      if (!window.confirm("Start blank replaces your currently loaded resume with a blank one. Resumes saved in this list are untouched. Continue?")) return;
    }
    const res = saveLocal(blankResumeFromProfile(prof), jd, company, role);
    if (!res.ok) {
      setActionError(res.error ?? "A blank resume could not be prepared on this device.");
      return;
    }
    const identity = clearEditorDocumentId();
    if (!identity.ok) {
      setActionError(identity.error ?? "The previous editor document identity could not be cleared.");
      return;
    }
    router.push(flow ? `/builder?flow=${flow}` : "/builder");
  };

  // One list, two homes: account copies carry scores and sync everywhere,
  // device copies stay on this browser. Badges say which is which — the
  // page never asks the user to learn two libraries.
  type UnifiedDoc = {
    key: string; name: string; company: string; role: string; jd: string;
    formatId: string; themeId: string;
    updated_at: DateValue; resume: Resume; score: number | null;
    source: "account" | "device"; server?: ServerDoc; localId?: string;
  };
  const allDocs: UnifiedDoc[] = [
    ...serverDocs.map((d) => ({
      key: `account-${d.id}`, name: d.name, company: d.company, role: d.role, jd: d.job_description ?? "",
      formatId: d.format_id ?? d.formatId ?? "", themeId: d.theme_id ?? d.themeId ?? "",
      updated_at: d.updated_at, resume: d.resume, score: d.score,
      source: "account" as const, server: d,
    })),
    ...docs.map((d) => ({
      key: `device-${d.id}`, name: d.name, company: d.company, role: d.role, jd: d.jd ?? "",
      formatId: d.formatId ?? "", themeId: d.themeId ?? "",
      updated_at: d.updated_at, resume: d.resume, score: null,
      source: "device" as const, localId: d.id,
    })),
  ].sort((a, b) => dateMilliseconds(b.updated_at) - dateMilliseconds(a.updated_at));
  const visibleAll = allDocs
    .filter((d) =>
      !query.trim() ||
      `${d.name} ${d.company} ${d.role}`.toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "score") return (b.score ?? -1) - (a.score ?? -1);
      return dateMilliseconds(b.updated_at) - dateMilliseconds(a.updated_at);
    });

  const openUnified = (d: UnifiedDoc) => {
    if (d.server) openServer(d.server);
    else if (d.localId) open(d.localId);
  };

  // ?flow=apply|improve|create highlights the guided path below.
  // ?need=resume redirects to the upload page, which now owns intake.
  // (rAF, not sync setState: the lint rule bans setState in effect bodies.)
  const [flow, setFlow] = useState<"apply" | "improve" | "create" | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        if (new URLSearchParams(window.location.search).get("need") === "resume") {
          router.replace("/upload?need=resume");
          return;
        }
        const f = new URLSearchParams(window.location.search).get("flow");
        if (f === "apply" || f === "improve" || f === "create") setFlow(f);
      } catch {
        /* ignore */
      }
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickFlow = (f: "apply" | "improve" | "create") => {
    setFlow(f);
    if (f === "create") {
      void startBlank(current?.company ?? "", current?.role ?? "", current?.jd ?? "");
      return;
    }
    router.push(`/upload?flow=${f}`);
  };

  const openCover = (d: UnifiedDoc) => {
    setCoverDoc(d);
    setCoverJd(d.jd || d.server?.job_description || "");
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
    else if (d.localId) {
      try {
        setDocs(deleteFromLibrary(d.localId));
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "The device copy could not be deleted.");
      }
    }
  };

  const downloadUnified = async (d: UnifiedDoc) => {
    if (actionBusy) return;
    setActionBusy(d.key);
    setActionError(null);
    try {
      const blob = await api.exportDocx(d.resume, d.formatId || previewFormat || "bridge", d.themeId || "hrbridge");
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
      const out = await api.share(d.resume, d.formatId || previewFormat || "bridge", d.themeId || "hrbridge");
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
            <button onClick={() => void startBlank(current?.company ?? "", current?.role ?? "", current?.jd ?? "")} className="btn-secondary flex items-center gap-2 px-5 py-2.5 text-sm">
              <Icon name="add" /> Blank resume
            </button>
            <button type="button" onClick={() => router.push(flow ? `/upload?flow=${flow}` : "/upload")} className="btn-primary flex items-center gap-2 px-5 py-2.5 text-sm"><Icon name="add" /> Upload resume</button>
          </>
        }
      />

      <section aria-label="Choose your path" className="card p-5">
        <p className="eyebrow">How to begin</p>
        <h2 className="mt-2 font-[family-name:var(--font-display)] text-lg font-bold">Choose the option that matches your situation</h2>
        <p className="mt-1 text-sm text-[var(--color-muted)]">Each path leads to the same editor. The difference is what is required first.</p>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {([
            { id: "apply" as const, title: "Apply for a specific job", who: "You have a job post.", need: "Requires your resume and the job post.", gets: "Tailor, choose a design, edit, score, and export for that job.", cta: "Start with a job post", icon: "north_east" as const },
            { id: "improve" as const, title: "Improve an existing resume", who: "You have a resume.", need: "The job post is optional.", gets: "Edit and redesign now. Add a job post later to check the score.", cta: "Improve my resume", icon: "auto_awesome" as const },
            { id: "create" as const, title: "Start from scratch", who: "You are starting fresh.", need: "Nothing is required.", gets: "Build your resume, choose a design, and optionally find matching jobs.", cta: "Create a new resume", icon: "add" as const },
          ]).map((c) => (
            <article key={c.id} aria-current={flow === c.id ? "true" : undefined} className={`format-card flex flex-col rounded-[20px] border-2 p-4 ${flow === c.id ? "border-[var(--color-pine)] bg-[var(--color-paper)]" : "border-[var(--color-line)] bg-white"}`}>
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] text-white" style={{ background: "var(--color-pine)" }}>
                  <Icon name={c.icon} className="text-xl" />
                </span>
                <h3 className="font-[family-name:var(--font-display)] text-base font-bold">{c.title}</h3>
              </div>
              <p className="mt-1 text-xs text-[var(--color-muted)]">{c.who} {c.need}</p>
              <p className="mt-1 flex-1 text-xs leading-relaxed">{c.gets}</p>
              <button type="button" onClick={() => pickFlow(c.id)} aria-pressed={flow === c.id} className={`${flow === c.id ? "btn-primary" : "btn-secondary"} mt-3 px-4 py-2 text-sm`}>
                {c.cta}
              </button>
            </article>
          ))}
        </div>
      </section>

      {current?.resume && hasResumeContent(current.resume) && !isSampleResume(current.resume) ? (
        <section aria-label="Continue where you left off" className="card glass flex flex-wrap items-center gap-3 p-4">
          <p className="min-w-0 flex-1 text-sm leading-relaxed">
            <strong>Pick up where you left off:</strong> {current.resume.name?.trim() || "Unnamed resume"}
            {[current.company, current.role].filter(Boolean).join(" · ") ? ` · ${[current.company, current.role].filter(Boolean).join(" · ")}` : null}
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/editor" className="btn-primary px-4 py-2 text-sm">Open in editor</Link>
            <Link href="/score" className="btn-secondary px-4 py-2 text-sm">Check the score</Link>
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

      {authFailed ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[var(--color-ember)] bg-white px-4 py-3 text-sm text-[var(--color-ember-deep)]">
          <span>{serverError ?? "Could not verify your sign-in."} Your device resumes below still work.</span>
          <button type="button" onClick={() => { setAuthFailed(false); setServerError(null); setLoadTick((t) => t + 1); }} className="btn-secondary min-h-[44px] shrink-0 px-4 py-2 text-xs">Try again</button>
        </div>
      ) : null}

      {!user ? (
        <section className="card flex flex-wrap items-center gap-3 p-4">
          <p className="min-w-0 flex-1 text-sm text-[var(--color-muted)]" role="status">
            {authLoading ? (
              <>Checking your account…</>
            ) : (
              <>
                <strong className="text-[var(--color-ink)]">Want your resumes on every device?</strong>{" "}
                Create a free account. Each saved resume keeps its own company, role and job post.
              </>
            )}
          </p>
          {!authLoading ? (
            <>
              <Link href="/signup" className="btn-primary px-4 py-2 text-sm">Sign up free</Link>
              <Link href="/login" className="btn-secondary px-4 py-2 text-sm">Sign in</Link>
            </>
          ) : null}
        </section>
      ) : (
        <section className="card p-4" aria-label="Save the current page">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-[family-name:var(--font-display)] text-base font-bold">Save the current page</h2>
            {serverBusy ? <span className="text-xs text-[var(--color-muted)]">Syncing…</span> : null}
            {refreshedNote && !serverBusy ? <span role="status" className="text-xs font-semibold text-[var(--color-pine-deep)]">{refreshedNote}</span> : null}
            <div className="ml-auto flex gap-2">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Label for current resume (optional)" className="field-input max-w-xs" />
              <button onClick={saveCurrentToAccount} disabled={!current?.resume || !hasResumeContent(current.resume) || serverBusy} className="btn-primary shrink-0 px-4 py-2 text-sm disabled:opacity-50">
                Save as new resume
              </button>
            </div>
          </div>
          {!current?.resume || !hasResumeContent(current.resume) ? (
            <p className="mt-2 text-xs text-[var(--color-muted)]">Load or create a resume, then type some content. A blank page has nothing to save yet.</p>
          ) : null}
          {serverError ? (
            <div role="alert" className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[var(--color-ember-deep)]">{serverError}</span>
              <button type="button" onClick={refreshServer} className="btn-secondary min-h-[44px] shrink-0 px-3 py-1.5 text-xs">Retry</button>
            </div>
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
              <button onClick={snapshotCurrent} disabled={!current?.resume || !hasResumeContent(current.resume)} title={!current?.resume || !hasResumeContent(current.resume) ? "Load or create a resume with content first. There's nothing to snapshot yet." : undefined} className="btn-secondary px-4 py-2 text-sm disabled:opacity-50">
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

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-[family-name:var(--font-display)] text-base font-bold">
          Your resumes <span className="text-sm font-normal text-[var(--color-muted)]">{allDocs.length > 0 ? `· ${allDocs.length} saved` : ""}</span>
        </h2>
        <Link href="/score" className="btn-secondary px-4 py-2 text-sm">Check the score</Link>
      </div>
      {allDocs.length === 0 ? (
        <motion.div
          className="card p-8 text-center"
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
        >
          <p className="font-semibold">No resumes here yet.</p>
          <p className="mt-1 text-sm text-[var(--color-muted)]">Upload one, or start fresh in the editor. Uploading loads it into the editor first; save it from here (Snapshot or Save as new resume) and it will live in this list.</p>
          <div className="mt-4 flex justify-center gap-2">
            <button type="button" onClick={() => router.push("/upload")} className="btn-primary px-5 py-2.5 text-sm">Upload</button>
            <button onClick={() => void startBlank()} className="btn-secondary px-5 py-2.5 text-sm">Start blank</button>
          </div>
        </motion.div>
      ) : visibleAll.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="font-semibold">Nothing matches “{query}”.</p>
          <p className="mt-1 text-sm text-[var(--color-muted)]">Try a shorter search. Company or role is usually enough.</p>
          <button type="button" onClick={() => setQuery("")} className="btn-secondary mt-3 min-h-[44px] px-4 py-2 text-sm">Clear search</button>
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
              {previewFormat || d.formatId ? (
                <div className="mb-3">
                  <DocPreview resume={d.resume} formatId={d.formatId || previewFormat || "bridge"} themeId={d.themeId || "hrbridge"} label={`Preview of ${d.name}`} />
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
                        disabled={Boolean(actionBusy)}
                        onClick={() => { setOpenMenu(null); void downloadUnified(d); }}
                        className="menu-hover block w-full px-3 py-2 text-left text-sm font-semibold disabled:opacity-50"
                      >
                        {actionBusy ? "Working…" : "Download .docx"}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={Boolean(actionBusy)}
                        onClick={() => { setOpenMenu(null); void shareUnified(d); }}
                        className="menu-hover block w-full px-3 py-2 text-left text-sm font-semibold disabled:opacity-50"
                      >
                        {actionBusy ? "Working…" : "Share link"}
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
              <p className="mt-0.5 truncate text-xs text-[var(--color-muted)]">{[d.company, d.role].filter(Boolean).join(" · ") || "No target yet"} · {displayDate(d.updated_at)}</p>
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
            className="card max-h-[85dvh] w-full max-w-2xl space-y-3 overflow-auto p-6"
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
                    void (async () => {
                      try {
                        if (!navigator.clipboard) throw new Error("Clipboard unavailable");
                        await navigator.clipboard.writeText(`${coverResult.subject}\n\n${coverResult.greeting}\n\n${coverResult.body}\n\n${coverResult.sender}`);
                        setCoverCopied(true);
                        window.setTimeout(() => setCoverCopied(false), 2000);
                      } catch {
                        setCoverCopied(false);
                        setCoverError("Copy failed. Select the letter text above and copy it manually.");
                      }
                    })();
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
