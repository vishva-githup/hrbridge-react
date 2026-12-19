"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { motion, useReducedMotion, useSpring, useTransform } from "motion/react";
import type { ATSScore, ParserViewResponse, Resume, TailorCheckResponse } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { CountUp } from "@/components/bits/CountUp";
import { AiReviewPanel } from "@/components/AiReviewPanel";
import { AiWritingPanel } from "@/components/AiWritingPanel";
import { FixList } from "@/components/FixList";

const VERDICT = {
  strong: { label: "Strong match", color: "var(--color-pine)", blurb: "Looking good. This clears the bar for this job. Tidy the leftovers below, then ship it with confidence." },
  fair: { label: "Fair match", color: "var(--color-marigold-deep)", blurb: "You're close. The missing keywords below are the easiest points you'll earn. Add what's true, then rescore." },
  needs_work: { label: "Needs work", color: "var(--color-ember)", blurb: "This one isn't ready to send yet, but every point below is fixable. Work the list top-down, then rescore and watch it move." },
} as const;

function Gauge({ score, color }: { score: number; color: string }) {
  const ticks = Array.from({ length: 40 });
  const reduceMotion = useReducedMotion();
  const sprung = useSpring(score, { bounce: 0, duration: 0.9 });
  useEffect(() => {
    sprung.set(score);
  }, [score, sprung]);
  const dash = useTransform(sprung, (v) => `${(v / 100) * 326.7} 326.7`);
  return (
    <div className="relative h-40 w-40 shrink-0" role="img" aria-label={`ATS score ${score} out of 100`}>
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle cx="60" cy="60" r="52" fill="none" stroke="#DCE3EC" strokeWidth="10" />
        {reduceMotion ? (
          <circle
            cx="60"
            cy="60"
            r="52"
            fill="none"
            stroke={color}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={`${(score / 100) * 326.7} 326.7`}
          />
        ) : (
          <motion.circle
            cx="60"
            cy="60"
            r="52"
            fill="none"
            stroke={color}
            strokeWidth="10"
            strokeLinecap="round"
            style={{ strokeDasharray: dash }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <CountUp
          value={score}
          className="font-[family-name:var(--font-display)] text-4xl font-bold"
        />
        <span className="text-[11px] font-semibold tracking-widest text-[var(--color-muted)] uppercase">/ 100</span>
      </div>
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        {ticks.map((_, i) => {
          const angle = (i / ticks.length) * 360;
          const lit = i / ticks.length <= score / 100;
          return (
            <span
              key={i}
              className="absolute top-1/2 left-1/2 h-1.5 w-[2px] rounded-full"
              style={{
                background: lit ? color : "transparent",
                transform: `rotate(${angle}deg) translateY(-58px)`,
                transformOrigin: "0 0",
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

/**
 * The score results: verdict hero, decision banner, matched chips, AI
 * panels, the single fix list, and the progressive-disclosure details.
 * Rendered on the dashboard (and nowhere else) — one page, not two.
 */
export function ScoreResults({
  input,
  result,
  tailor,
  parser,
  onChanged,
  onEditLive,
  onOpenFormats,
}: {
  input: { resume: Resume; jd: string; company: string; role: string };
  result: ATSScore;
  tailor: TailorCheckResponse | null;
  parser: ParserViewResponse | null;
  onChanged: (next?: Resume) => void;
  /** When provided, these run (saving the scored document first) instead of
   * plain links that would open whatever working copy happens to be local. */
  onEditLive?: () => void;
  onOpenFormats?: () => void;
}) {
  const verdict = VERDICT[result.verdict];
  const totalKw = result.matched_keywords.length + result.missing_keywords.length;
  const decision =
    result.verdict === "strong"
      ? {
          label: "Good to send",
          color: "var(--color-pine)",
          text: "This clears the bar for this job. Tidy the leftovers below, then send it with confidence.",
          cta: null as React.ReactNode,
        }
      : result.verdict === "fair"
        ? {
            label: "Fix first, then send",
            color: "var(--color-marigold-deep)",
            text: `You're close. ${result.missing_keywords.length + result.missing_skills.length} terms are still missing. Add what's true from the fix list, and the score updates on its own.`,
            cta: null as React.ReactNode,
          }
        : {
            label: "Don't send this one yet",
            color: "var(--color-ember)",
            text: totalKw > 0
              ? `Only ${result.matched_keywords.length} of ${totalKw} job keywords appear. This reads as a different role. Work the fix list below, or target a role closer to your titles.`
              : "This reads as a different role for this job. Work the fix list below, or target a role closer to your titles.",
            cta: (
              <Link href="/jobs" className="btn-secondary shrink-0 px-4 py-2 text-sm">
                Find a closer role
              </Link>
            ),
          };

  return (
    <div className="space-y-5">
      <div role="status" className="card flex flex-wrap items-center gap-3 p-4 sm:p-5" style={{ borderLeft: `6px solid ${decision.color}` }}>
        <p className="min-w-0 flex-1 text-sm leading-relaxed">
          <strong style={{ color: decision.color }}>{decision.label}:</strong>{" "}
          <span className="text-[var(--color-ink)]">{decision.text}</span>
        </p>
        {decision.cta}
      </div>
      <section className="card flex flex-col gap-6 p-6 sm:flex-row sm:items-center sm:p-8" style={{ borderTop: `6px solid ${verdict.color}` }} aria-label="Score verdict">
        <Gauge score={result.score} color={verdict.color} />
        <div className="min-w-0">
          <p className="eyebrow">ATS verdict</p>
          <p className="chip mt-3" style={{ background: `${verdict.color}1a`, color: verdict.color }}>
            {verdict.label}
          </p>
          <h2 className="mt-2 font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight sm:text-3xl">{verdict.label} for this job</h2>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-[var(--color-muted)]">{verdict.blurb}</p>
          <div className="no-print mt-4 flex flex-wrap gap-2">
            {onEditLive ? (
              <button type="button" onClick={onEditLive} className="btn-primary px-5 py-2 text-sm">Edit live <Icon name="arrow_forward" /></button>
            ) : (
              <Link href="/editor" className="btn-primary px-5 py-2.5 text-sm">Edit live <Icon name="arrow_forward" /></Link>
            )}
            {onOpenFormats ? (
              <button type="button" onClick={onOpenFormats} className="btn-secondary px-5 py-2 text-sm">Skip to formats</button>
            ) : (
              <Link href="/builder" className="btn-secondary px-5 py-2.5 text-sm">Skip to formats</Link>
            )}
          </div>
        </div>
      </section>

      <section className="card p-6 sm:p-8" aria-label="What matched">
        <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">
          Working for you <span className="text-[var(--color-muted)]">({result.matched_keywords.length + result.matched_skills.length})</span>
        </h2>
        <p className="mt-1 text-xs text-[var(--color-muted)]">Keep every one of these through every edit. They carry the score. Anything missing lives in the fix list below, with one-click adds.</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {result.matched_skills.map((s, i) => (
            <span key={`s-${s}-${i}`} className="chip" style={{ background: "var(--color-pine)", color: "#fff" }}>{s} <Icon name="star" fill /></span>
          ))}
          {result.matched_keywords.slice(0, 30).map((kw, i) => (
            <span key={`kw-${kw}-${i}`} className="chip border border-[var(--color-line)] bg-white text-[var(--color-ink)]">{kw}</span>
          ))}
          {result.matched_keywords.length + result.matched_skills.length === 0 ? (
            <span className="text-xs font-semibold text-[var(--color-ember-deep)]">No job terms matched yet. Everything the post asks for is in the fix list below.</span>
          ) : null}
        </div>
      </section>

      <AiReviewPanel resume={input.resume as Resume} jd={input.jd} company={input.company} role={input.role} />

      <AiWritingPanel resume={input.resume as Resume} />

      <FixList
        resume={input.resume as Resume}
        jd={input.jd}
        company={input.company}
        role={input.role}
        missingSkills={result.missing_skills}
        missingKeywords={result.missing_keywords}
        dimensions={result.dimensions}
        onChanged={onChanged}
      />

      {!tailor ? (
        <p className="text-xs text-[var(--color-muted)]">Requirement-by-requirement check unavailable for this score run. The fix list above still applies.</p>
      ) : null}

      {tailor && tailor.requirements.length > 0 ? (
        <details className="card p-6 sm:p-8">
          <summary className="cursor-pointer font-[family-name:var(--font-display)] text-lg font-bold">
            Requirement-by-requirement fit <span className="chip ml-1 align-middle font-bold tabular-nums" style={{ background: "var(--color-pine)", color: "#fff" }}>{tailor.coverage}% covered</span>
          </summary>
          <div className="acc-body">
            <div>
          <p className="mt-1 text-xs text-[var(--color-muted)]">
            {tailor.counts.matched} matched · {tailor.counts.partial} partial · {tailor.counts.missing} missing. Each line shows the resume evidence, not a black-box score.
          </p>
          <ul className="mt-4 space-y-3">
            {tailor.requirements.slice(0, 12).map((req, i) => (
              <li key={i} className="rounded-xl border border-[var(--color-line)] p-3 text-sm">
                <p className="flex items-start gap-2">
                  <span aria-hidden="true" className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                    style={req.status === "matched" ? { background: "var(--color-pine)", color: "#fff" } : req.status === "partial" ? { background: "var(--color-marigold-deep)", color: "#fff" } : { background: "var(--color-ember)", color: "#fff" }}>
                    {req.status === "matched" ? <Icon name="check" /> : req.status === "partial" ? <Icon name="remove" /> : <Icon name="close" />}
                  </span>
                  <span>{req.text}</span>
                </p>
                {req.evidence ? (
                  <p className="mt-1.5 ml-7 text-xs text-[var(--color-muted)]"><span className="font-semibold text-[var(--color-ink)]">Evidence: </span>{req.evidence}</p>
                ) : (
                  <p className="mt-1.5 ml-7 text-xs text-[var(--color-ember-deep)]">No evidence in the resume. Add it honestly or expect this question live.</p>
                )}
              </li>
            ))}
          </ul>
            </div>
          </div>
        </details>
      ) : null}

      {parser ? (
        <details className="card p-6 sm:p-8">
          <summary className="cursor-pointer font-[family-name:var(--font-display)] text-lg font-bold">
            How the ATS reads you <span className="ml-1 text-xs font-normal text-[var(--color-muted)]">{parser.words} words{parser.one_page ? " · fits one page" : " · over one page"}</span>
          </summary>
          <div className="acc-body">
            <div>
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                Sections detected: {parser.sections.join(", ") || "none"}. This is the plain text the parser scores. What you see here is exactly what the machine reads. Tables, graphics and rails never survive this step; if a skill you typed is missing below, it lives in an unscored corner of the layout.
              </p>
              <pre className="mt-3 max-h-64 overflow-auto rounded-xl bg-[var(--color-paper)] p-4 text-xs leading-relaxed whitespace-pre-wrap">{parser.text}</pre>
            </div>
          </div>
        </details>
      ) : null}

      {!parser ? (
        <p className="text-xs text-[var(--color-muted)]">Parser view unavailable for this score run.</p>
      ) : null}

      <div className="safe-bottom no-print sticky bottom-4 flex flex-wrap gap-2">
        {onEditLive ? (
          <button type="button" onClick={onEditLive} className="btn-primary flex-1 px-6 py-3.5 text-center text-sm sm:flex-none sm:px-8">
            Edit live <Icon name="arrow_forward" />
          </button>
        ) : (
          <Link href="/editor" className="btn-primary flex-1 px-6 py-3.5 text-center text-sm sm:flex-none sm:px-8">
            Edit live <Icon name="arrow_forward" />
          </Link>
        )}
        {onOpenFormats ? (
          <button type="button" onClick={onOpenFormats} className="btn-secondary px-6 py-3.5 text-center text-sm sm:px-8">
            Pick a format
          </button>
        ) : (
          <Link href="/builder" className="btn-secondary px-6 py-3.5 text-center text-sm sm:px-8">
            Pick a format
          </Link>
        )}
      </div>
    </div>
  );
}
