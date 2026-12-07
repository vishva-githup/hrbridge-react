"use client";

/* =====================================================================
   HR BRIDGE LINK  (merge glue)          Belongs to: PART 2 - Resume Studio
   ---------------------------------------------------------------------
   THIS IS A NEW PAGE:   /apply
   It is the doorway between the two parts of the project.

   The HR Bridge website sends the candidate here when they click
   "Build my resume" on a job:
        /apply?code=STS_2&role=Business%20Development&jd=...&back=...

   What this page does, in order:
     1. Remembers which job it is        (lib/hrbridge-link/context.ts)
     2. Makes sure the candidate is signed in. If not, they go to the
        Studio's normal signup / login and come straight back here.
     3. Lets them choose how to start: from scratch, upload an old resume,
        or continue the resume they already have.
     4. Puts the job description + role into the Studio, then opens the
        normal /editor. From there the Studio works as always, plus the
        "Send application" bar (components/hrbridge-link/ApplyBar.tsx).
   ===================================================================== */

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/PageHeader";
import { api, blankResume, getToken, loadLocal, normalizeResume, saveLocal, setToken, type Resume, type User } from "@/lib/api";
import {
  contextFromParams, readApplyContext, safeBackUrl, saveApplyContext, type ApplyContext,
} from "@/lib/hrbridge-link/context";
import { hasResumeContent } from "@/lib/sample";

/** The company name the Studio shows for these applications. */
const COMPANY = "HR Bridge";

function ApplyStart() {
  const router = useRouter();
  const params = useSearchParams();
  const [context, setContext] = useState<ApplyContext | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [hasCurrent, setHasCurrent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    const id = requestAnimationFrame(() => {
      // 1) Which job? From the address, or from what was remembered last time.
      const fromAddress = contextFromParams(params);
      if (fromAddress) saveApplyContext(fromAddress);
      setContext(fromAddress ?? readApplyContext() ?? { jobCode: "", jobRole: "", jd: "", backUrl: safeBackUrl(null) });

      // 2) Signed in? If not, sign up / log in first. The job stays remembered.
      if (!getToken()) {
        router.replace(`/signup?next=${encodeURIComponent("/apply")}`);
        return;
      }
      void api.auth.me().then((u) => active && setUser(u)).catch(() => {
        setToken("");
        router.replace(`/login?next=${encodeURIComponent("/apply")}`);
      });
      setHasCurrent(hasResumeContent(loadLocal().resume));
    });
    return () => {
      active = false;
      cancelAnimationFrame(id);
    };
  }, [params, router]);

  if (!context || !user) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Preparing your application">
        <div className="card h-32 animate-pulse" />
        <div className="card h-64 animate-pulse" />
      </div>
    );
  }

  // 3) Put the job into the Studio and open the editor.
  const begin = (resume: Resume) => {
    saveLocal(resume, context.jd, COMPANY, context.jobRole);
    router.push("/editor");
  };

  const fromScratch = () => {
    const base = blankResume();
    begin({ ...base, name: user.name, email: user.email });
  };

  const fromCurrent = () => {
    const local = loadLocal();
    if (local.resume) begin(local.resume);
  };

  const fromUpload = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const uploaded = await api.upload(file);
      begin(normalizeResume(uploaded.resume));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed. Try a PDF or Word (.docx) file.");
      setBusy(false);
    }
  };

  const role = context.jobRole || "this job";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Apply with HR Bridge"
        title={<>Apply to {role}</>}
        description="Build a resume that reads well to the screening software for this exact job, then send it to the HR Bridge team without leaving the Studio."
        step="Step 1 of 3 · Start"
        accent="pine"
        actions={<a href={context.backUrl} className="btn-secondary px-4 py-2 text-sm">Back to HR Bridge</a>}
      />

      {context.jobRole || context.jobCode ? (
        <section className="card space-y-2 p-5" aria-label="The job you are applying to">
          <p className="eyebrow">The job</p>
          <p className="text-lg font-bold">
            {context.jobRole}
            {context.jobCode ? <span className="chip ml-2 border border-[var(--color-line)] bg-white align-middle">{context.jobCode}</span> : null}
          </p>
          {context.jd ? (
            <details className="text-sm text-[var(--color-ink-soft)]">
              <summary className="cursor-pointer font-semibold text-[var(--color-pine-deep)]">Job description (used to score your resume)</summary>
              <p className="mt-2 max-w-3xl whitespace-pre-line leading-relaxed">{context.jd}</p>
            </details>
          ) : null}
        </section>
      ) : null}

      {error ? (
        <div role="alert" className="rounded-xl border-2 border-[var(--color-ember)] bg-white px-4 py-3 text-sm text-[var(--color-ember-deep)]">{error}</div>
      ) : null}

      <h2 className="font-[family-name:var(--font-display)] text-xl font-bold">How do you want to start?</h2>
      <div className="grid gap-4 md:grid-cols-3">
        <section className="card flex flex-col gap-3 p-5">
          <p className="eyebrow">Option 1</p>
          <h3 className="text-lg font-bold">Build from scratch</h3>
          <p className="flex-1 text-sm text-[var(--color-ink-soft)]">Fill a clean form and watch the resume and the ATS score update as you type.</p>
          <button type="button" onClick={fromScratch} disabled={busy} className="btn-primary px-5 py-2.5 text-sm">
            Start blank resume <Icon name="arrow_forward" />
          </button>
        </section>

        <section className="card flex flex-col gap-3 p-5">
          <p className="eyebrow">Option 2</p>
          <h3 className="text-lg font-bold">Upload my old resume</h3>
          <p className="flex-1 text-sm text-[var(--color-ink-soft)]">PDF or Word (.docx). We read it, then you tailor it to this job in the editor.</p>
          <input
            ref={fileRef} type="file" accept=".pdf,.docx,.txt" className="sr-only" aria-label="Choose your resume file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void fromUpload(file);
            }}
          />
          <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="btn-primary px-5 py-2.5 text-sm">
            {busy ? "Reading your resume…" : <>Upload resume <Icon name="arrow_forward" /></>}
          </button>
        </section>

        <section className="card flex flex-col gap-3 p-5">
          <p className="eyebrow">Option 3</p>
          <h3 className="text-lg font-bold">Use my current resume</h3>
          <p className="flex-1 text-sm text-[var(--color-ink-soft)]">
            {hasCurrent ? "Carry on with the resume already open in this browser and tailor it to this job." : "No resume is open in this browser yet. Pick option 1 or 2."}
          </p>
          <button type="button" onClick={fromCurrent} disabled={busy || !hasCurrent} className="btn-secondary px-5 py-2.5 text-sm disabled:opacity-50">
            Continue with it <Icon name="arrow_forward" />
          </button>
        </section>
      </div>

      <ol className="grid gap-2 text-sm text-[var(--color-ink-soft)] sm:grid-cols-3" aria-label="What happens next">
        <li><strong>1. Start</strong>: choose how to begin.</li>
        <li><strong>2. Edit and score</strong>: improve the resume until the ATS score for this job is strong.</li>
        <li><strong>3. Send</strong>: one click sends it to HR Bridge and you get a confirmation email.</li>
      </ol>
    </div>
  );
}

export default function ApplyPage() {
  return (
    <Suspense>
      <ApplyStart />
    </Suspense>
  );
}
