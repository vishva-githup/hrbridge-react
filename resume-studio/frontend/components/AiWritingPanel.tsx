"use client";

import { useState } from "react";

import { api, type AIWritingResponse, type Resume } from "@/lib/api";
import { Icon } from "@/components/Icon";

const BAND_STYLE: Record<AIWritingResponse["band"], { background: string; color: string; label: string }> = {
  too_short: { background: "var(--color-muted)", color: "#fff", label: "Not enough to judge" },
  reads_human: { background: "var(--color-pine)", color: "#fff", label: "Reads human" },
  mixed: { background: "var(--color-marigold-deep)", color: "#fff", label: "Mixed signals" },
  reads_ai_assisted: { background: "var(--color-ember)", color: "#fff", label: "Reads AI-drafted" },
};

const SIGNAL_LABEL: Record<string, string> = {
  no_proof: "No specifics",
  cliche: "Cliche",
  generic_opener: "Weak opener",
  hedge: "Hedge word",
  bloated: "Bloated line",
  uniform_shape: "Uniform shape",
  model_tell: "Model tell",
};

const FAMILY_LABEL: Record<string, string> = {
  gpt: "GPT tell",
  claude: "Claude tell",
};

/**
 * AI-writing check: does the resume read as the candidate, or as a model?
 * No check can prove authorship, so this reports transparent bands with
 * reasons and verbatim lines — counts, never fake probabilities. Guidance
 * only: hints, never rewritten lines. Advisory: it never blocks export.
 */
export function AiWritingPanel({ resume }: { resume: Resume }) {
  const [result, setResult] = useState<AIWritingResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = () => {
    setBusy(true);
    setError(null);
    void api.aiWriting(resume)
      .then((r) => setResult(r))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "AI-writing check failed"))
      .finally(() => setBusy(false));
  };

  return (
    <section className="card p-6 sm:p-8" aria-label="AI-writing check">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Does this read as you?</h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--color-muted)]">
            Fingerprints AI drafts leave behind: vague verbs, zero-specific lines, cliches, hedge words, copy-paste shapes.
            Bands with reasons and your exact lines, never a fake percentage. Advisory only.
          </p>
        </div>
        <button onClick={run} disabled={busy} className="btn-primary shrink-0 px-5 py-2.5 text-sm disabled:opacity-50">
          {busy ? "Checking…" : result ? "Re-run the check" : "Check for AI writing"}
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-[var(--color-ember-deep)]">{error}</p>
      ) : null}
      {result ? (
        <div className="mt-4">
          <p className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="chip font-bold" style={{ background: BAND_STYLE[result.band].background, color: BAND_STYLE[result.band].color }}>
              {BAND_STYLE[result.band].label}
            </span>
            <span className="font-semibold text-[var(--color-muted)]">
              {result.counts.flagged} of {result.counts.checked} lines flagged
            </span>
            <span className="font-semibold text-[var(--color-muted)]">
              · {result.checker === "ai" ? "Judged by AI" : "Built-in rubric (no AI key)"}
            </span>
          </p>
          <p className="mt-2 text-sm font-semibold">{result.verdict}</p>
          {result.families && (result.families.gpt > 0 || result.families.claude > 0) ? (
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              Strongest cluster:{" "}
              {[
                result.families.gpt > 0 ? `GPT-style diction (${result.families.gpt})` : "",
                result.families.claude > 0 ? `Claude-style tics (${result.families.claude})` : "",
              ].filter(Boolean).join(" · ")}. Clusters, not proof.
            </p>
          ) : null}
          {result.note ? (
            <p className="mt-1 text-xs text-[var(--color-muted)]">{result.note}</p>
          ) : null}
          {result.flags.length === 0 ? (
            <p className="mt-3 text-sm font-semibold text-[var(--color-pine-deep)]"><Icon name="check" /> Nothing flagged. The specifics are doing the work.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {result.flags.map((f, i) => (
                <li key={i} className="rounded-xl border border-[var(--color-line)] p-4">
                  <p className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="chip border border-[var(--color-line)] bg-white">{SIGNAL_LABEL[f.signal] ?? f.signal}</span>
                    {(f.models ?? []).filter((m) => m === "gpt" || m === "claude").map((m) => (
                      <span key={m} className="chip font-bold" style={{ background: "var(--color-rose)", color: "#fff" }}>{FAMILY_LABEL[m]}</span>
                    ))}
                    {f.section ? <span className="font-semibold text-[var(--color-muted)]">{f.section}</span> : null}
                  </p>
                  <p className="mt-2 text-sm italic">“{f.quote}”</p>
                  <p className="mt-1 text-sm"><strong>Make it yours: </strong>{f.hint}</p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-[var(--color-ink-soft)]">
            Apply these in the <a href="/editor" className="font-semibold underline underline-offset-2">live editor</a>: guidance only, it never rewrites your lines or blocks export.
          </p>
        </div>
      ) : null}
    </section>
  );
}
