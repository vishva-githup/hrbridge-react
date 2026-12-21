"use client";
import Link from "next/link";

import {
  api,
  KNOWN_NETWORKS,
  normalizeResume,
  profileUrl,
  SECTION_LABELS,
  snapshotVersion,
  type TailorApplyResponse,
} from "@/lib/api";
import { Icon } from "@/components/Icon";
import { DownloadMenu } from "@/components/DownloadMenu";
import { FormatSwatches } from "@/components/FormatSwatches";
import { ShareRow } from "@/components/ShareRow";
import { Field } from "@/components/editor/Field";

const inputCls = "field-input";

interface TailorDialogProps {
  [key: string]: any;
  tailor: TailorApplyResponse | null;
  tailorGroups: Array<{ key: string; items: Array<{ change: TailorApplyResponse["changes"][number]; i: number }> }>;
}

export function TailorDialog(p: TailorDialogProps) {
  const { editPath, error, jd, jumpToBulletText, patch, pushUndo, reduceMotion, resume, role, runTailor, score, setNotice, setShowTailor, setTailor, setTailorReopen, tailor, tailorGroups, tailoring } = p;
  return (
<div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Tailor to this job">
  <button type="button" aria-label="Close tailor results" onClick={() => setShowTailor(false)} className="absolute inset-0 cursor-default bg-[var(--color-ink)] opacity-40" />
  <div className="relative max-h-[85dvh] w-full max-w-lg overflow-auto rounded-[20px] bg-white p-5 shadow-xl">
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
  );
}
