"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { api, loadLocal, saveLocal, type CareerGraph, type CareerVoice, type IntakeQuestion, type Resume } from "@/lib/api";
import { hasResumeContent } from "@/lib/sample";
import { Icon } from "@/components/Icon";
import { AuthGateFallback, useRequireAuth } from "@/components/RequireAuth";
import { PageHeader } from "@/components/PageHeader";

/**
 * Your career, as data: deep intake questions, the knowledge graph every
 * future resume assembles from, your voice profile, work-trail evidence,
 * hidden strengths, and the gap map against the jobs you want.
 */
export default function CareerPage() {
  const [input] = useState(() => (typeof window === "undefined" ? null : loadLocal()));
  const resume = (input?.resume ?? null) as Resume | null;
  const [jdText, setJdText] = useState(input?.jd ?? "");
  const jdReady = jdText.trim().length >= 80;
  const [graphFailed, setGraphFailed] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [graph, setGraph] = useState<CareerGraph | null>(null);
  const [voice, setVoice] = useState<CareerVoice | null>(null);
  const [questions, setQuestions] = useState<IntakeQuestion[] | null>(null);
  const [trails, setTrails] = useState<Array<{ network: string; handle: string; url: string; repos: Array<{ name: string; language: string; stars: number; url: string }>; checklist: string[]; note: string }> | null>(null);
  const [strengths, setStrengths] = useState<Array<{ signal: string; where: string; framing: string; why: string }> | null>(null);
  const [gaps, setGaps] = useState<{ addressable: Array<{ gap: string; evidence: string }>; bridge: Array<{ gap: string; project_idea: string }>; never_claim: Array<{ gap: string; why: string }>; winning_sample: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const authed = useRequireAuth();

  useEffect(() => {
    if (!authed || !resume) return;
    let active = true;
    void api.career.graph(resume)
      .then((r) => {
        if (!active) return;
        setGraph(r.graph);
        setVoice(r.voice);
        setGraphFailed(false);
      })
      .catch(() => active && setGraphFailed(true));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed, retryKey]);

  if (!authed) return <AuthGateFallback />;

  if (!resume || !hasResumeContent(resume)) {
    return (
      <div className="card space-y-3 p-6">
        <p className="font-semibold">No resume loaded yet.</p>
        <p className="text-sm text-[var(--color-muted)]">Career intelligence reads the resume currently loaded in your editor. Upload one, or pick a saved resume on the Score page and open it in the editor first.</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/upload" className="btn-primary inline-block px-5 py-2.5 text-sm">Start with an upload</Link>
          <Link href="/score" className="btn-secondary inline-block px-5 py-2.5 text-sm">Pick a saved resume on Score</Link>
        </div>
      </div>
    );
  }

  const run = async (key: string, call: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await call();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Know yourself"
        title="Career intelligence"
        description="Everything downstream assembles from evidence here. Never rewritten from scratch, never invented."
        accent="pine"
      />
      {error ? <p role="alert" className="text-sm text-[var(--color-ember-deep)]">{error}</p> : null}

      <section className="card p-5" aria-label="Resume and job post used">
        <p className="text-sm">
          Analysing <strong>{resume.name?.replace(/<[^>]*>/g, "").trim() || "your resume"}</strong>
          {input?.company || input?.role ? <> for <strong>{[input?.company, input?.role].filter(Boolean).join(" · ")}</strong></> : null}.
        </p>
        <label className="mt-3 block">
          <span className="text-xs font-semibold text-[var(--color-muted)]">Job post for the gap map (paste or replace the full post here)</span>
          <textarea
            value={jdText}
            onChange={(e) => { setJdText(e.target.value); setGaps(null); }}
            onBlur={() => { if (resume) saveLocal(resume, jdText, input?.company ?? "", input?.role ?? ""); }}
            rows={4}
            placeholder="Paste the full job post. The gap map scores against exactly this text."
            className="field-input mt-1"
          />
        </label>
        {!jdReady ? (
          <p className="mt-1 text-xs font-semibold text-[var(--color-marigold-deep)]">
            {jdText.trim() ? "This looks too short for a reliable gap map. Paste the full job post." : "No job post loaded. Paste one above to enable the gap map."}
          </p>
        ) : null}
      </section>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Career analyses">
        <button onClick={() => void run("intake", async () => setQuestions((await api.career.intake(resume)).questions))} disabled={busy !== null} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50">
          {busy === "intake" ? "…" : "Deep intake"}
        </button>
        <button onClick={() => void run("trail", async () => setTrails((await api.career.workTrail(resume)).trails))} disabled={busy !== null} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50">
          {busy === "trail" ? "…" : "Work-trail mining"}
        </button>
        <button onClick={() => void run("strengths", async () => setStrengths((await api.career.hiddenStrengths(resume)).strengths))} disabled={busy !== null} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50">
          {busy === "strengths" ? "…" : "Hidden strengths"}
        </button>
        <button onClick={() => void run("gaps", async () => { const g = await api.career.gaps(resume, jdText, input?.company ?? "", input?.role ?? ""); setGaps({ ...g.gaps, winning_sample: g.winning_sample }); })} disabled={busy !== null || !jdReady} title={jdReady ? undefined : "Paste a full job post above first"} className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50">
          {busy === "gaps" ? "…" : "Gap map vs this JD"}
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="card p-5" aria-label="Knowledge graph">
          <h2 className="font-bold">Knowledge graph</h2>
          {!graph ? (
            graphFailed ? (
              <div className="mt-1">
                <p className="text-sm text-[var(--color-ember-deep)]">Couldn&apos;t build the knowledge graph and voice profile.</p>
                <button type="button" onClick={() => { setGraphFailed(false); setRetryKey((k) => k + 1); }} className="btn-secondary mt-2 min-h-[44px] px-4 py-2 text-xs">Try again</button>
              </div>
            ) : (
              <p className="mt-1 text-sm text-[var(--color-muted)]">Building from your resume…</p>
            )
          ) : (
            <div className="mt-2 space-y-2 text-[13px]">
              <p><strong>{graph.experiences.length}</strong> roles · <strong>{graph.skills.length}</strong> skills · <strong>{graph.stories.length}</strong> stories · <strong>{graph.metrics.length}</strong> metrics</p>
              <div>
                <p className="text-xs font-bold tracking-wide text-[var(--color-muted)] uppercase">Skills with proof</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {graph.skills.filter((s) => s.count > 0).slice(0, 12).map((s) => (
                    <span key={s.name} className="chip border border-[var(--color-line)] bg-white" title={`evidence: ${s.evidence.join(", ")}`}>{s.name} ×{s.count}</span>
                  ))}
                  {graph.skills.every((s) => s.count === 0) ? <span className="text-xs text-[var(--color-ink-soft)]">No skill appears in any bullet yet. Mirror them in.</span> : null}
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="card p-5" aria-label="Voice profile">
          <h2 className="font-bold">Your voice</h2>
          {!voice ? (
            graphFailed ? (
              <p className="mt-1 text-sm text-[var(--color-ember-deep)]">Voice profile unavailable. Use Try again on the knowledge graph.</p>
            ) : (
              <p className="mt-1 text-sm text-[var(--color-muted)]">Learning how you write…</p>
            )
          ) : (
            <div className="mt-2 text-[13px]">
              <p>Avg bullet <strong>{voice.avg_words} words</strong> · <strong>{Math.round(voice.metric_density * 100)}%</strong> carry a metric · <strong>{voice.top_verbs.slice(0, 3).map((v) => v.verb).join(", ") || "none"}</strong> open most lines.</p>
              <p className="mt-1 text-xs text-[var(--color-muted)]">{voice.guidance}</p>
            </div>
          )}
        </section>
      </div>

      {questions ? (
        <section className="card p-5" aria-label="Deep intake">
          <h2 className="font-bold">Deep intake: questions worth answering in your resume</h2>
          <p className="mt-1 text-xs text-[var(--color-muted)]">There is no answer box here on purpose: answer by adding the specifics to your bullets in the <Link href="/editor" className="font-semibold underline underline-offset-2">editor</Link>, then re-run this to see what is left.</p>
          <ul className="mt-2 space-y-2 text-[13px]">
            {questions.map((q, i) => (
              <li key={i} className="rounded-xl bg-[var(--color-paper)] p-2.5">
                <strong>{q.question}</strong>
                <span className="block text-xs text-[var(--color-muted)]">{q.why} <em>({q.target})</em></span>
              </li>
            ))}
            {questions.length === 0 ? <li className="text-[var(--color-ink-soft)]">Nothing vague left. Rare. Ship it.</li> : null}
          </ul>
        </section>
      ) : null}

      {strengths ? (
        <section className="card p-5" aria-label="Hidden strengths">
          <h2 className="font-bold">Hidden strengths</h2>
          <ul className="mt-2 space-y-2 text-[13px]">
            {strengths.map((s, i) => (
              <li key={i} className="rounded-xl bg-[var(--color-paper)] p-2.5">
                <strong>{s.signal}</strong> <span className="text-[var(--color-muted)]">· {s.where}</span>
                <span className="block">{s.framing}</span>
                <span className="block text-xs text-[var(--color-muted)]">{s.why}</span>
              </li>
            ))}
            {strengths.length === 0 ? <li className="text-[var(--color-ink-soft)]">No transferable patterns detected in this resume.</li> : null}
          </ul>
        </section>
      ) : null}

      {trails ? (
        <section className="card p-5" aria-label="Work trail">
          <h2 className="font-bold">Work trail: evidence you forgot</h2>
          {trails.length === 0 ? <p className="mt-1 text-sm text-[var(--color-ink-soft)]">No proof profiles on this resume. Add GitHub/LinkedIn in the editor.</p> : null}
          <ul className="mt-2 space-y-2 text-[13px]">
            {trails.map((t, i) => (
              <li key={i} className="rounded-xl bg-[var(--color-paper)] p-2.5">
                <strong>
                  {t.url ? (
                    <a href={t.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">{t.network}{t.handle ? `: ${t.handle}` : ""}</a>
                  ) : (
                    <>{t.network}{t.handle ? `: ${t.handle}` : ""}</>
                  )}
                </strong>
                {t.note ? <span className="block text-xs">{t.note}</span> : null}
                {t.repos.slice(0, 5).map((r) => (
                  r.url ? (
                    <a key={r.url || r.name} href={r.url} target="_blank" rel="noreferrer" className="mr-1 mt-1 inline-block text-xs underline underline-offset-2">
                      <Icon name="star" fill />{r.stars} {r.name}{r.language ? ` (${r.language})` : ""}
                    </a>
                  ) : (
                    <span key={r.url || r.name} className="mr-1 mt-1 inline-block text-xs">
                      <Icon name="star" fill />{r.stars} {r.name}{r.language ? ` (${r.language})` : ""}
                    </span>
                  )
                ))}
                {t.checklist.map((c, j) => <span key={j} className="block text-xs text-[var(--color-muted)]"><Icon name="arrow_forward" /> {c}</span>)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {gaps ? (
        <section className="card p-5" aria-label="Gap map">
          <h2 className="font-bold">Gap map <span className="text-xs font-normal text-[var(--color-muted)]">({gaps.winning_sample} peer stories behind it)</span></h2>
          <div className="mt-2 grid gap-3 text-[13px] md:grid-cols-3">
            <div className="rounded-xl bg-[var(--color-paper)] p-3">
              <h3 className="text-xs font-bold tracking-wide uppercase">Address now</h3>
              <ul className="mt-1 space-y-1">
                {gaps.addressable.map((g, i) => <li key={i}><strong>{g.gap}</strong> <span className="block text-xs text-[var(--color-muted)]">{g.evidence}</span></li>)}
                {gaps.addressable.length === 0 ? <li className="text-[var(--color-ink-soft)]">Nothing provable missing.</li> : null}
              </ul>
            </div>
            <div className="rounded-xl bg-[var(--color-paper)] p-3">
              <h3 className="text-xs font-bold tracking-wide uppercase">Bridge with a project</h3>
              <ul className="mt-1 space-y-1">
                {gaps.bridge.map((g, i) => <li key={i}><strong>{g.gap}</strong> <span className="block text-xs text-[var(--color-muted)]">{g.project_idea}</span></li>)}
                {gaps.bridge.length === 0 ? <li className="text-[var(--color-ink-soft)]">No quick bridges needed.</li> : null}
              </ul>
            </div>
            <div className="rounded-xl bg-[var(--color-paper)] p-3">
              <h3 className="text-xs font-bold tracking-wide uppercase">Never claim</h3>
              <ul className="mt-1 space-y-1">
                {gaps.never_claim.map((g, i) => <li key={i}><strong>{g.gap}</strong> <span className="block text-xs text-[var(--color-muted)]">{g.why}</span></li>)}
                {gaps.never_claim.length === 0 ? <li className="text-[var(--color-ink-soft)]">No traps.</li> : null}
              </ul>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
