"use client";

/* =====================================================================
   HR BRIDGE LINK  (merge glue)          Belongs to: PART 2 - Resume Studio
   ---------------------------------------------------------------------
   WHAT THIS FILE DOES
   A slim bar shown at the top of the Editor and Format-gallery pages
   ONLY while the candidate is applying to an HR Bridge job:

       Applying to HR Bridge   Business Development  [STS_2]
       [Back to HR Bridge]  [Send application]

   If the candidate opened the Studio normally (not from a job), the bar
   renders nothing, so the Studio looks exactly like before.
   ===================================================================== */

import { useEffect, useState } from "react";

import { Icon } from "@/components/Icon";
import type { Resume } from "@/lib/api";
import { readApplyContext, type ApplyContext } from "@/lib/hrbridge-link/context";

import { SendApplicationPanel } from "./SendApplicationPanel";

export function ApplyBar({
  resume, formatId, themeId, formatName, jd, targetPages = null, pageSize = "A4", hiddenSections = [], atsScore = null,
}: {
  resume: Resume | null;
  formatId: string;
  themeId: string;
  formatName?: string;
  jd?: string;
  targetPages?: number | null;
  pageSize?: string;
  hiddenSections?: string[];
  atsScore?: number | null;
}) {
  const [context, setContext] = useState<ApplyContext | null>(null);
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);

  // localStorage does not exist while the server renders, so it is read one frame after mount.
  useEffect(() => {
    const id = requestAnimationFrame(() => setContext(readApplyContext()));
    return () => cancelAnimationFrame(id);
  }, []);

  if (!context) return null;
  const hasResume = Boolean(resume?.name?.trim() || (resume?.experience?.length ?? 0) > 0 || (resume?.skills?.length ?? 0) > 0);

  return (
    <>
      <section
        aria-label="Applying to an HR Bridge job"
        className="no-print card mb-5 flex flex-wrap items-center justify-between gap-3 p-4"
        style={{ borderColor: "var(--color-pine)", borderWidth: 2 }}
      >
        <div className="min-w-0">
          <p className="eyebrow">Applying to HR Bridge</p>
          <p className="mt-1 text-base font-bold">
            {context.jobRole || "General application"}
            {context.jobCode ? <span className="chip ml-2 border border-[var(--color-line)] bg-white align-middle">{context.jobCode}</span> : null}
            {sent ? <span className="chip ml-2 align-middle" style={{ background: "var(--color-pine)", color: "#fff" }}><Icon name="check" /> Sent</span> : null}
          </p>
          <p className="mt-0.5 text-sm text-[var(--color-ink-soft)]">
            Tune your resume against this job, then send it to the HR Bridge team in one click.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={context.backUrl} className="btn-secondary px-4 py-2 text-sm">Back to HR Bridge</a>
          <button
            type="button"
            onClick={() => setOpen(true)}
            disabled={!hasResume}
            title={hasResume ? undefined : "Add your details first. There is nothing to send yet."}
            className="btn-primary px-5 py-2.5 text-sm disabled:opacity-50"
          >
            {sent ? "Send again" : "Send application"} <Icon name="arrow_forward" />
          </button>
        </div>
      </section>

      {open && resume ? (
        <SendApplicationPanel
          context={context}
          resume={resume}
          formatId={formatId}
          themeId={themeId}
          formatName={formatName ?? ""}
          jd={jd ?? ""}
          targetPages={targetPages}
          pageSize={pageSize}
          hiddenSections={hiddenSections}
          atsScore={atsScore}
          onClose={() => setOpen(false)}
          onSent={() => setSent(true)}
        />
      ) : null}
    </>
  );
}
