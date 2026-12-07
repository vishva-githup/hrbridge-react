"use client";

import { useState } from "react";

import { api, type AIReview, type Resume } from "@/lib/api";
import { Icon } from "@/components/Icon";

const AREA_LABEL: Record<string, string> = {
  format: "Format",
  content: "Content quality",
  relevance: "Job relevance",
  quality: "Writing quality",
};

const SEVERITY_STYLE: Record<string, { background: string; color: string; label: string }> = {
  high: { background: "var(--color-ember)", color: "#fff", label: "High priority" },
  medium: { background: "var(--color-marigold-deep)", color: "#fff", label: "Worth fixing" },
  low: { background: "var(--color-pine)", color: "#fff", label: "Polish" },
};

/**
 * AI-assisted ATS review: the deterministic engine's checks, re-examined
 * with AI judgment. Findings say what to change and how to think about it —
 * never rewritten prose. The user always supplies the words and numbers.
 */
export function AiReviewPanel({
  resume, jd, company, role = "",
}: {
  resume: Resume; jd: string; company: string; role?: string;
}) {
  const [review, setReview] = useState<AIReview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = () => {
    setBusy(true);
    setError(null);
    void api.aiReview(resume, jd, company, role)
      .then((r) => setReview(r))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "AI review failed"))
      .finally(() => setBusy(false));
  };

  return (
    <section className="card p-6 sm:p-8" aria-label="AI-assisted ATS review">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">AI second opinion</h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--color-muted)]">
            Same checks the engine runs: format, content, relevance, quality, re-examined by AI for this exact job.
            Guidance only: it tells you <em>what to change and why</em>, never rewrites your lines. Your facts stay yours.
          </p>
        </div>
        <button onClick={run} disabled={busy} className="btn-primary shrink-0 px-5 py-2.5 text-sm disabled:opacity-50">
          {busy ? "Reviewing…" : review ? "Re-run AI review" : "Get AI change review"}
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-[var(--color-ember-deep)]">{error}</p>
      ) : null}
      {review ? (
        <div className="mt-4">
          <p className="text-xs text-[var(--color-muted)]">
            {review.mode === "ai" ? "AI judgment grounded in engine score" : "Built-in engine review (no AI key)"} · engine {review.engine_score}/100
            {" · "}{review.note}
          </p>
          {review.findings.length === 0 ? (
            <p className="mt-3 text-sm font-semibold text-[var(--color-pine-deep)]"><Icon name="check" /> Nothing to flag. This reads clean for the job.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {review.findings.map((f, i) => {
                const sev = SEVERITY_STYLE[f.severity] ?? SEVERITY_STYLE.medium;
                return (
                  <li key={i} className="rounded-xl border border-[var(--color-line)] p-4">
                    <p className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="chip font-bold" style={{ background: sev.background, color: sev.color }}>{sev.label}</span>
                      <span className="chip border border-[var(--color-line)] bg-white">{AREA_LABEL[f.area] ?? f.area}</span>
                      {f.location ? <span className="font-semibold text-[var(--color-muted)]">{f.location}</span> : null}
                    </p>
                    <p className="mt-2 text-sm"><strong>Issue: </strong>{f.issue}</p>
                    <p className="mt-1 text-sm"><strong>What to change: </strong>{f.change_basis}</p>
                    {f.why ? <p className="mt-1 text-xs text-[var(--color-muted)]"><strong>Why it matters: </strong>{f.why}</p> : null}
                  </li>
                );
              })}
            </ul>
          )}
          {review.community && review.community.length > 0 ? (
            <div className="mt-3 rounded-xl border border-[var(--color-line)] bg-white p-4">
              <p className="text-xs font-bold tracking-wide text-[var(--color-muted)] uppercase">Peer-proven for this screen</p>
              <ul className="mt-2 space-y-2 text-[13px]">
                {review.community.slice(0, 3).map((peer) => (
                  <li key={peer.id}>
                    <span className="font-semibold">
                      {peer.role || "A peer"}{peer.company ? ` · ${peer.company}` : ""}
                    </span>
                    {peer.outcome_label ? <span className="text-[var(--color-muted)]">: {peer.outcome_label}</span> : null}
                    <span className="block text-xs text-[var(--color-muted)]">
                      {(peer.changes[0] ?? "")}{peer.tips[0] ? ` · ${peer.tips[0]}` : ""}
                      {peer.votes > 0 ? (<> · <Icon name="favorite" fill /> {peer.votes}</>) : null}
                    </span>
                  </li>
                ))}
              </ul>
              <a href="/community" className="mt-2 inline-block text-xs font-semibold underline underline-offset-2">
                Browse hiring stories <Icon name="arrow_forward" />
              </a>
            </div>
          ) : null}
          <p className="mt-3 text-xs text-[var(--color-ink-soft)]">
            Apply these in the <a href="/editor" className="font-semibold underline underline-offset-2">live editor</a>. Every change re-scores instantly.
          </p>
        </div>
      ) : null}
    </section>
  );
}
