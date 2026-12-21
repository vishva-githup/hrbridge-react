"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import {
  api,
  blankResumeFromProfile,
  getToken,
  loadLocal,
  clearEditorDocumentId,
  normalizeResume,
  saveEditorUiPrefs,
  saveLocal,
  type FormatRecipe,
  type Profile,
  type Resume,
} from "@/lib/api";
import { useRequireAuth } from "@/components/RequireAuth";
import { PageHeader } from "@/components/PageHeader";
import { hasResumeContent } from "@/lib/sample";

/**
 * Load a resume: the single upload entry on the site. File, pasted text,
 * or backup restore, plus the target company/role/job post. Loading opens
 * the design step; scoring stays a separate click on the score page.
 * ?flow=apply requires a job post before loading; other paths keep it
 * optional. ?need=resume explains why the user landed here.
 */
export default function UploadPage() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const authed = useRequireAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileSettled, setProfileSettled] = useState(false);
  const [profileFailed, setProfileFailed] = useState(false);

  const [flow, setFlow] = useState<"apply" | "improve" | "create" | null>(null);
  const [startFile, setStartFile] = useState<File | null>(null);
  const [startPasted, setStartPasted] = useState("");
  const [startBusy, setStartBusy] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [startRecovery, setStartRecovery] = useState<string | null>(null);
  const [startJd, setStartJd] = useState(() => (typeof window === "undefined" ? "" : (loadLocal().jd ?? "")));
  const [startCompany, setStartCompany] = useState(() => (typeof window === "undefined" ? "" : (loadLocal().company ?? "")));
  const [startRole, setStartRole] = useState(() => (typeof window === "undefined" ? "" : (loadLocal().role ?? "")));
  const [needResume, setNeedResume] = useState(false);
  const [importText, setImportText] = useState("");
  const [importName, setImportName] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importDone, setImportDone] = useState<string | null>(null);

  const startFileRef = useRef<HTMLInputElement>(null);
  // Whichever input the user touched last wins (file vs pasted text): a
  // file chosen after pasting must not be silently ignored, and vice versa.
  const lastInputRef = useRef<"file" | "paste">("file");

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (!getToken()) return;
    let active = true;
    void api.profile.get()
      .then((p) => { if (!active) return; setProfile(p); setProfileSettled(true); })
      .catch(() => { if (!active) return; setProfileFailed(true); setProfileSettled(true); });
    return () => {
      active = false;
    };
  }, []);

  // ?flow=apply|improve|create carries the guided path from the dashboard
  // picker; ?need=resume lands here from the editor when a step needs one.
  // (rAF, not sync setState: the lint rule bans setState in effect bodies.)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        if (new URLSearchParams(window.location.search).get("need") === "resume") setNeedResume(true);
        const f = new URLSearchParams(window.location.search).get("flow");
        if (f === "apply" || f === "improve" || f === "create") setFlow(f);
      } catch {
        /* ignore */
      }
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const current = mounted ? loadLocal() : null;

  const startBlank = (company = "", role = "", jd = "") => {
    if (!profileSettled) return;
    if (current?.resume && hasResumeContent(current.resume)) {
      if (!window.confirm("Start blank replaces your currently loaded resume with a blank one. Resumes saved to Dashboard are untouched. Continue?")) return;
    }
    const res = saveLocal(blankResumeFromProfile(profile), jd, company, role);
    if (!res.ok) {
      setStartError(res.error ?? "A blank resume could not be prepared on this device.");
      return;
    }
    clearEditorDocumentId();
    router.push(flow ? `/builder?flow=${flow}` : "/builder");
  };

  const importDesign = async (file: File | null) => {
    if (importBusy) return;
    setImportError(null);
    setImportDone(null);
    try {
      const raw = file ? await file.text() : importText;
      if (!raw.trim()) {
        setImportError("Paste a design recipe or choose a JSON file first.");
        return;
      }
      let recipe: unknown;
      try {
        recipe = JSON.parse(raw);
      } catch {
        setImportError("That file is not valid JSON. Check the brackets and try again.");
        return;
      }
      setImportBusy(true);
      const out = await api.submitCustomFormat({
        name: importName.trim() || "Imported design",
        best_for: "Community import",
        description: "Imported from the upload page.",
        recipe: recipe as FormatRecipe,
        public: false,
      });
      setImportText("");
      setImportName("");
      setImportDone(`Design saved privately. Preview it in the design gallery${out?.id ? ` (${out.id})` : ""}.`);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "That design could not be saved. The recipe may use unsupported blocks.");
    } finally {
      setImportBusy(false);
    }
  };

  const startUpload = async (pastedText?: string) => {
    if (startBusy) return;
    if (!startFile && !(pastedText ?? startPasted).trim()) return;
    if (flow === "apply" && startJd.trim().length < 80) {
      setStartError("Applying for a specific job needs the full job post (80+ characters) so it can be scored honestly. Paste it above to continue.");
      return;
    }
    setStartBusy(true);
    setStartError(null);
    setStartRecovery(null);
    // The most recently touched input wins; the other is ignored openly
    // (the file chip still shows what was chosen last).
    const pasteText = (pastedText ?? startPasted).trim();
    const usePaste = pastedText !== undefined ? pasteText.length > 0 : lastInputRef.current === "paste" && pasteText.length > 0;
    const pasted = usePaste ? pasteText : "";
    const usedFile = pasted ? null : startFile;
    try {
      const uploaded = pasted ? await api.parseText(pasted) : await api.upload(startFile as File);
      const resume = normalizeResume(uploaded.resume);
      if (!hasResumeContent(resume)) {
        setStartError("That did not parse into a resume we can use (no experience, education, skills, or contact found). Your current resume was kept. Try the Word version, or paste the resume text directly.");
        return;
      }
      if (current?.resume && hasResumeContent(current.resume)) {
        if (!window.confirm("Loading this resume replaces the resume currently loaded in your editor (saved copies in Dashboard are untouched). Continue?")) return;
      }
      const saved = saveLocal(resume, startJd, startCompany, startRole);
      if (!saved.ok) {
        setStartError(saved.error ?? "This resume could not be saved on this device.");
        return;
      }
      clearEditorDocumentId();
      setStartFile(null);
      setStartPasted("");
      // Upload only loads; it does not count as an edit. Design comes
      // before editing now, so the format step opens next.
      router.push(flow ? `/builder?flow=${flow}` : "/builder");
      return;
    } catch (err) {
      const raw = err instanceof Error ? err.message : "Upload failed";
      if (usedFile?.name.toLowerCase().endsWith(".pdf")) {
        try {
          const diag = await api.diagnosePdf(usedFile);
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
      const parsed = JSON.parse(await backup.text()) as { resume?: Resume; jd?: string; company?: string; role?: string; formatId?: string; themeId?: string; pageSize?: string; hiddenSections?: string[]; targetPages?: number | null };
      if (!parsed.resume) throw new Error("That's not a resume backup. It has no resume in it.");
      const resume = normalizeResume(parsed.resume);
      if (!hasResumeContent(resume)) {
        throw new Error("That backup's resume is empty. Your current resume was kept.");
      }
      const jd = typeof parsed.jd === "string" ? parsed.jd : startJd;
      if (flow === "apply" && jd.trim().length < 80) {
        throw new Error("Restoring in the apply path needs the full job post (80+ characters). Add it above, then restore again.");
      }
      if (current?.resume && hasResumeContent(current.resume)) {
        if (!window.confirm("Restoring this backup replaces the resume currently loaded in your editor (saved copies in Dashboard are untouched). Continue?")) return;
      }
      const company = typeof parsed.company === "string" ? parsed.company : startCompany;
      const role = typeof parsed.role === "string" ? parsed.role : startRole;
      const saved = saveLocal(resume, jd, company, role);
      if (!saved.ok) throw new Error(saved.error ?? "This backup could not be saved on this device.");
      clearEditorDocumentId();
      // Restore the backup's design choices too, not just its content.
      saveEditorUiPrefs({
        ...(typeof parsed.formatId === "string" && parsed.formatId ? { formatId: parsed.formatId } : {}),
        ...(typeof parsed.themeId === "string" && parsed.themeId ? { themeId: parsed.themeId } : {}),
        ...(typeof parsed.pageSize === "string" && parsed.pageSize ? { pageSize: parsed.pageSize } : {}),
        ...(Array.isArray(parsed.hiddenSections) ? { hiddenSections: parsed.hiddenSections.filter((s): s is string => typeof s === "string") } : {}),
        ...(parsed.targetPages === null || typeof parsed.targetPages === "number" ? { targetPages: parsed.targetPages } : {}),
      });
      setStartJd(jd);
      setStartCompany(company);
      setStartRole(role);
      setStartError(null);
      // Restoring lands on the design step like a fresh upload — silently
      // staying on a page whose primary button ignores the backup was a
      // dead end (and "Start blank" would have overwritten the restore).
      router.push(flow ? `/builder?flow=${flow}` : "/builder");
    } catch (err) {
      setStartError(err instanceof Error ? err.message : "Could not read that backup file.");
    }
  };

  if (!mounted || !authed) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading upload">
        <div className="card h-32 animate-pulse" />
        <div className="card h-64 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader
        eyebrow="Start"
        title="Load your resume"
        description="Load a file or paste text, set the target, and continue to the design step. Scoring stays a separate click on the score page."
        accent="pine"
        actions={
          <Link href="/dashboard" className="btn-secondary px-5 py-2.5 text-sm">Back to resumes</Link>
        }
      />

      {flow === "apply" ? (
        <p role="status" className="rounded-xl bg-[var(--color-paper)] p-2.5 text-xs leading-relaxed">
          <strong>Applying for a specific job.</strong> Your resume and the job post are both required on this path.
        </p>
      ) : flow === "improve" ? (
        <p role="status" className="rounded-xl bg-[var(--color-paper)] p-2.5 text-xs leading-relaxed">
          <strong>Improving an existing resume.</strong> The job post is optional — add it later to check the score.
        </p>
      ) : null}

      <section aria-label="Start a resume" className="card scroll-mt-32 p-5">
        <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">New resume in</h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--color-muted)]">
          Everything here happens on this page: load or paste a resume and set the target. Scoring runs on the <Link href="/score" className="font-semibold underline underline-offset-2">score page</Link>, edits happen in the <Link href="/editor" className="font-semibold underline underline-offset-2">live editor</Link>.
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
              lastInputRef.current = "file";
              setStartFile(e.target.files?.[0] ?? null);
              setStartError(null);
              e.target.value = "";
            }}
          />
          {startFile ? (
            <>
              <span className="chip mr-2" style={{ background: "var(--color-pine)", color: "#fff" }}>Ready</span>
              <span className="font-semibold">{startFile.name}</span>
              <button
                type="button"
                onClick={(e) => { e.preventDefault(); setStartFile(null); }}
                className="ml-2 min-h-[44px] px-2 text-xs font-semibold text-[var(--color-ember-deep)] underline underline-offset-2"
              >
                Clear file
              </button>
            </>
          ) : <span className="text-[var(--color-muted)]">Choose a <strong className="text-[var(--color-ink)]">PDF or Word</strong> file</span>}
        </label>
        <details className="mt-2 text-sm">
          <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-xs font-semibold underline underline-offset-4">Paste text or restore a backup instead</summary>
          <textarea value={startPasted} onChange={(e) => { lastInputRef.current = "paste"; setStartPasted(e.target.value); }} rows={4} aria-label="Paste resume text" placeholder="Paste resume text here…" className="field-input mt-2" />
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
          <label htmlFor="tile-jd" className="text-xs font-semibold text-[var(--color-muted)]">Job post <span className="font-normal">{flow === "apply" ? "(required for this path)" : "(optional, drives score + fit)"}</span></label>
          <textarea id="tile-jd" value={startJd} onChange={(e) => setStartJd(e.target.value)} rows={3} placeholder="Paste the job post…" className="field-input mt-1" />
        </div>
        {startError ? <p role="alert" className="mt-2 text-xs text-[var(--color-ember-deep)]">{startError}</p> : null}
        {startRecovery ? <p role="alert" className="mt-2 rounded-xl bg-[var(--color-paper)] p-2.5 text-xs leading-relaxed">{startRecovery} Export a fresh copy from Word or Google Docs, or paste the text above.</p> : null}
        {flow === "apply" && startJd.trim().length < 80 ? (
          <p role="status" className="mt-2 rounded-xl bg-[var(--color-paper)] p-2.5 text-xs">Applying for a specific job requires the full job post (80+ characters) so it can be scored. Paste it above to continue.</p>
        ) : null}
        {profileFailed ? (
          <p role="alert" className="mt-2 text-xs text-[var(--color-ember-deep)]">Your saved profile could not be loaded. Start blank will begin empty; uploading or pasting a resume still works.</p>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <button type="submit" disabled={(!startFile && !startPasted.trim()) || startBusy || (flow === "apply" && startJd.trim().length < 80)} className="btn-primary inline-flex min-h-[44px] min-w-[176px] items-center justify-center px-5 py-2.5 text-sm disabled:opacity-50">
            {startBusy ? "Reading…" : "Load into workspace"}
          </button>
          <button type="button" disabled={!profileSettled || (flow === "apply" && startJd.trim().length < 80)} title={!profileSettled ? "Loading your saved profile first…" : flow === "apply" && startJd.trim().length < 80 ? "Applying for a specific job requires the full job post first" : undefined} onClick={() => startBlank(startCompany, startRole, startJd)} className="btn-secondary inline-flex min-h-[44px] min-w-[176px] items-center justify-center px-5 py-2.5 text-sm disabled:opacity-50">{profileSettled ? "Start blank" : "Loading profile…"}</button>
        </div>
        <p className="mt-2 text-xs text-[var(--color-muted)]">Loading opens the design step first. Scoring is always a separate click on the score page.</p>
        </form>
        <details className="mt-3 text-sm">
          <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-xs font-semibold underline underline-offset-4">Import a community design</summary>
          <p className="mt-2 text-xs text-[var(--color-muted)]">Paste a design recipe or upload its JSON file. Recipes are validated before saving. Raw HTML is never accepted. Imports stay private unless you choose to share them.</p>
          <input value={importName} onChange={(e) => setImportName(e.target.value)} placeholder="Design name (optional)" aria-label="Imported design name" className="field-input mt-2" />
          <textarea value={importText} onChange={(e) => { setImportText(e.target.value); setImportError(null); setImportDone(null); }} rows={4} aria-label="Paste design recipe JSON" placeholder='Paste the recipe JSON here, e.g. {"layout": "classic", ...}' className="field-input mt-2" />
          <label className="mt-2 block cursor-pointer text-xs font-semibold underline underline-offset-4">
            or choose a recipe file (.json)
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => { void importDesign(e.target.files?.[0] ?? null); e.target.value = ""; }}
            />
          </label>
          {importError ? <p role="alert" className="mt-2 text-xs text-[var(--color-ember-deep)]">{importError}</p> : null}
          {importDone ? <p role="status" className="mt-2 rounded-xl bg-[var(--color-paper)] p-2.5 text-xs">{importDone} <Link href="/builder" className="font-semibold underline underline-offset-2">Preview it in the design gallery</Link>.</p> : null}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => void importDesign(null)} disabled={importBusy || !importText.trim()} className="btn-secondary px-4 py-2 text-sm disabled:opacity-50">
              {importBusy ? "Validating…" : "Validate and save privately"}
            </button>
          </div>
        </details>
      </section>
    </div>
  );
}
