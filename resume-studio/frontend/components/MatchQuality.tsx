"use client";

import { useState } from "react";
import Link from "next/link";

import { api, type RankedBullet, type Resume } from "@/lib/api";
import { Icon } from "@/components/Icon";

interface ScreeningRound {
  round: string;
  passed: boolean;
  detail: string;
}

interface ClaimFlag {
  target: string;
  kind: string;
  text: string;
  fix: string;
}

interface InterviewCard {
  id: string;
  bullet: string;
  needs_prep: boolean;
  questions: Array<{ q: string; why: string }>;
}

/**
 * Match & quality workbench: evidence-ranked picks, variants, positioning,
 * section strategy, coherence, claim checks, simulated screening and
 * interview prep — each finding cites its basis so every change is
 * accepted or rejected, never silently applied.
 */
export function MatchQuality({ resume, jd, role = "", company = "" }: { resume: Resume; jd: string; role?: string; company?: string }) {
  const [ranked, setRanked] = useState<RankedBullet[] | null>(null);
  const [statement, setStatement] = useState<{ statement: string; basis: string[]; overlap_skills: string[] } | null>(null);
  const [strategy, setStrategy] = useState<{ order: string[]; reasons: string[] } | null>(null);
  const [coherence, setCoherence] = useState<{ verdict: string; dilute: Array<{ id: string; title: string; company: string; why: string }>; stray_skills: Array<{ skill: string; note: string }> } | null>(null);
  const [claims, setClaims] = useState<{ checked: number; flags: ClaimFlag[]; verdict: string } | null>(null);
  const [screening, setScreening] = useState<{ rounds: ScreeningRound[]; passed: boolean; verdict: string } | null>(null);
  const [interview, setInterview] = useState<{ cards: InterviewCard[]; verdict: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (key: string, call: () => Promise<unknown>, apply: (v: never) => void) => {
    setBusy(key);
    setError(null);
    try {
      apply((await call()) as never);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Match & quality</h2>
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => void run("rank", () => api.match.rank(resume, jd, role, company).then((r) => r.ranked.slice(0, 8)), setRanked)} disabled={busy !== null} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50">
            {busy === "rank" ? "…" : "Rank bullets"}
          </button>
          <button onClick={() => void run("statement", () => api.match.positioning(resume, jd, role), setStatement)} disabled={busy !== null} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50">
            {busy === "statement" ? "…" : "Positioning"}
          </button>
          <button onClick={() => void run("strategy", () => api.match.strategy(resume, role, jd).then((s) => ({ order: s.order, reasons: s.reasons })), setStrategy)} disabled={busy !== null} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50">
            {busy === "strategy" ? "…" : "Section order"}
          </button>
          <button onClick={() => void run("coherence", () => api.match.coherence(resume, role, jd).then((c) => ({ verdict: c.verdict, dilute: c.dilute, stray_skills: c.stray_skills })), setCoherence)} disabled={busy !== null} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50">
            {busy === "coherence" ? "…" : "Story check"}
          </button>
          <button onClick={() => void run("claims", () => api.quality.claims(resume), setClaims)} disabled={busy !== null} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50">
            {busy === "claims" ? "…" : "Verify claims"}
          </button>
          <button onClick={() => void run("screen", () => api.quality.screening(resume, jd), setScreening)} disabled={busy !== null} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50">
            {busy === "screen" ? "…" : "Simulate screening"}
          </button>
          <Link href="/interview" className="btn-secondary px-3 py-1.5 text-xs">
            Company interview prep
          </Link>
        </div>
      </div>
      {error ? <p role="alert" className="text-sm text-[var(--color-ember-deep)]">{error}</p> : null}

      {ranked ? (
        <section className="card p-5" aria-label="Evidence-ranked bullets">
          <h3 className="font-bold">Best evidence first <span className="text-xs font-normal text-[var(--color-muted)]">scored against {ranked.length} bullets</span></h3>
          <ol className="mt-2 space-y-1.5 text-[13px]">
            {ranked.map((r, i) => (
              <li key={r.id} className="rounded-xl bg-[var(--color-paper)] p-2.5">
                <span className="mr-2 font-bold tabular-nums">#{i + 1}</span>{r.text}
                {r.requirements.length > 0 ? <span className="block text-xs text-[var(--color-muted)]">proves: {r.requirements.join(", ")}</span> : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {statement ? (
        <section className="card p-5" aria-label="Positioning statement">
          <h3 className="font-bold">Positioning</h3>
          <p className="mt-1 text-sm">{statement.statement}</p>
          {statement.overlap_skills.length > 0 ? <p className="mt-1 text-xs text-[var(--color-muted)]">Grounded in: {statement.overlap_skills.join(", ")}</p> : null}
        </section>
      ) : null}

      {strategy ? (
        <section className="card p-5" aria-label="Section strategy">
          <h3 className="font-bold">Section order: {strategy.order.join(" → ")}</h3>
          <ul className="mt-1 space-y-1 text-[13px] text-[var(--color-muted)]">
            {strategy.reasons.map((r, i) => <li key={i}>• {r}</li>)}
          </ul>
        </section>
      ) : null}

      {coherence ? (
        <section className="card p-5" aria-label="Narrative coherence">
          <h3 className="font-bold">One story?</h3>
          <p className="mt-1 text-sm">{coherence.verdict}</p>
          {coherence.dilute.length > 0 ? (
            <ul className="mt-2 space-y-1 text-[13px]">
              {coherence.dilute.map((d) => (
                <li key={d.id}>⚠ <strong>{d.title}{d.company ? ` @ ${d.company}` : ""}</strong>: {d.why}</li>
              ))}
            </ul>
          ) : null}
          {coherence.stray_skills.length > 0 ? (
            <p className="mt-2 text-xs text-[var(--color-muted)]">Stray skills: {coherence.stray_skills.map((s) => s.skill).join(", ")}</p>
          ) : null}
        </section>
      ) : null}

      {claims ? (
        <section className="card p-5" aria-label="Claim verification">
          <h3 className="font-bold">Claim check <span className="text-xs font-normal text-[var(--color-muted)]">{claims.checked} bullets scanned</span></h3>
          <p className="mt-1 text-sm">{claims.verdict}</p>
          {claims.flags.length > 0 ? (
            <ul className="mt-2 space-y-2 text-[13px]">
              {claims.flags.map((f, i) => (
                <li key={i} className="rounded-xl border-2 border-[var(--color-ember)] bg-white p-2.5 text-[var(--color-ember-deep)]">
                  <strong>{f.target}</strong>: &quot;{f.text}&quot;
                  <span className="block text-xs">Fix: {f.fix}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {screening ? (
        <section className="card p-5" aria-label="Simulated screening">
          <h3 className="font-bold">
            Simulated screening: {screening.passed ? <span className="text-[var(--color-pine-deep)]">PASS</span> : <span className="text-[var(--color-ember-deep)]">FAIL</span>}
          </h3>
          <ul className="mt-2 space-y-2 text-[13px]">
            {screening.rounds.map((r) => (
              <li key={r.round} className="rounded-xl bg-[var(--color-paper)] p-2.5">
                <strong>{r.passed ? <Icon name="check" /> : <Icon name="close" />} {r.round}</strong>
                <span className="block text-xs text-[var(--color-muted)]">{r.detail}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-[var(--color-muted)]">{screening.verdict} Fix, re-run, watch it pass.</p>
        </section>
      ) : null}

    </div>
  );
}
