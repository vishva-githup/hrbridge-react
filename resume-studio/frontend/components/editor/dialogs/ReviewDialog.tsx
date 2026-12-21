"use client";
import Link from "next/link";

import {
  api,
  KNOWN_NETWORKS,
  normalizeResume,
  profileUrl,
  SECTION_LABELS,
  snapshotVersion,
  type ATSScore,
  type FormatInfo,
} from "@/lib/api";
import { Icon } from "@/components/Icon";
import { DownloadMenu } from "@/components/DownloadMenu";
import { FormatSwatches } from "@/components/FormatSwatches";
import { ShareRow } from "@/components/ShareRow";
import { Field } from "@/components/editor/Field";

const inputCls = "field-input";

interface ReviewDialogProps {
  [key: string]: any;
  visibleScore: ATSScore | null;
  formats: FormatInfo[];
  hiddenSections: string[];
}

export function ReviewDialog(p: ReviewDialogProps) {
  const { createShare, error, exportJSON, flashSectionNode, formatId, formats, hiddenSections, jd, notice, pageSize, planDroppedCount, previewRef, reduceMotion, renderOrder, resume, rewrites, role, score, scoreColor, scoreError, scoreStale, sectionOrder, setError, setMenuSection, setNotice, setSharePassword, setShareUrl, setShowReview, sharePassword, shareProtected, shareUrl, targetPages, themeId, visibleScore } = p;
  return (
<div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Review and export">
  <button type="button" aria-label="Close review and export" onClick={() => setShowReview(false)} className="absolute inset-0 cursor-default bg-[var(--color-ink)] opacity-40" />
  <div className="relative max-h-[85dvh] w-full max-w-lg overflow-auto rounded-[20px] bg-white p-5 shadow-xl">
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
  );
}
