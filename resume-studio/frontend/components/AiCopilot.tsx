"use client";

import { useEffect, useState } from "react";

import { api, selectedAIProvider, type AssistResponse, type Resume } from "@/lib/api";
import { Icon } from "@/components/Icon";

const TASKS = [
  { id: "review", label: "Review my match", outcome: "Finds gaps against your job post." },
  { id: "rewrite_bullets", label: "Strengthen bullets", outcome: "Suggests verbs and numbers. You accept each one." },
  { id: "summary", label: "Draft my summary", outcome: "Writes a 2-line summary from your resume." },
  { id: "cover", label: "Outline cover letter", outcome: "Builds an outline from your facts." },
];

/**
 * Docked AI copilot (assistant beside the resume, proposals you accept or
 * reject). Keys are server-held and admin-managed — this component never
 * sees, asks for, or stores one; without an enabled provider the server
 * returns built-in rule guidance so the panel never breaks.
 */
export function AiCopilot({
  resume,
  jd,
  company = "",
  role = "",
  onApplySummary,
  onApplyBullet,
  focusText = null,
  focusTask = null,
  bare = false,
  autoRun = false,
}: {
  resume: Resume;
  jd: string;
  company?: string;
  role?: string;
  onApplySummary?: (text: string) => void;
  onApplyBullet?: (original: string, rewrite: string) => void;
  focusText?: string | null;
  focusTask?: string | null;
  bare?: boolean;
  autoRun?: boolean;
}) {
  const [task, setTask] = useState(focusTask ?? "review");
  const [selection, setSelection] = useState(focusText ?? "");
  const [result, setResult] = useState<AssistResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A section mini menu can drop its text in as the question context, along
  // with the task it makes sense to run. rAF (not sync setState: the lint
  // rule bans setState in effect bodies).
  useEffect(() => {
    if (!focusText) return;
    const id = requestAnimationFrame(() => setSelection(focusText));
    return () => cancelAnimationFrame(id);
  }, [focusText]);
  useEffect(() => {
    if (!focusTask) return;
    const id = requestAnimationFrame(() => {
      setTask(focusTask);
      setResult(null);
    });
    return () => cancelAnimationFrame(id);
  }, [focusTask]);
  // Floating panel mode runs once on mount with the selection as context,
  // so the user never chases a separate card.
  useEffect(() => {
    if (!autoRun || !focusText) return;
    let active = true;
    void (async () => {
      setBusy(true);
      setError(null);
      try {
        const provider = typeof window === "undefined" ? "auto" : selectedAIProvider();
        const out = await api.assist({
          resume,
          job_description: jd,
          task: focusTask ?? task,
          selection: focusText,
          provider,
          company,
          role,
        });
        if (active) setResult(out);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Assistant failed");
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- panel mounts once per selection
  }, [autoRun]);

  const pickTask = (id: string) => {
    setTask(id);
    setResult(null);
  };

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const provider = typeof window === "undefined" ? "auto" : selectedAIProvider();
      const out = await api.assist({
        resume,
        job_description: jd,
        task,
        selection,
        provider,
        company,
        role,
      });
      setResult(out);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Assistant failed");
    } finally {
      setBusy(false);
    }
  };

  const shell = bare ? "p-4" : "card p-5";

  return (
    <section className={shell} aria-label="Ask the AI">
      {!bare ? (
        <>
          <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="What do you want help with">
            {TASKS.map((t) => (
              <button
                key={t.id}
                onClick={() => pickTask(t.id)}
                aria-pressed={task === t.id}
                className="chip transition-colors"
                style={task === t.id ? { background: "var(--color-ink)", color: "#fff" } : { background: "#fff", color: "var(--color-ink)" }}
              >
                {t.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-[var(--color-muted)]" role="status">
            {TASKS.find((t) => t.id === task)?.outcome}
          </p>
          <label htmlFor="ask-context" className="mt-2 block text-xs font-semibold text-[var(--color-muted)]">
            Optional context <span className="font-normal">(paste a bullet or paragraph to focus on, or leave empty for the whole resume)</span>
          </label>
          <textarea
            id="ask-context"
            value={selection}
            onChange={(e) => setSelection(e.target.value)}
            rows={2}
            placeholder="Paste a bullet or paragraph…"
            className="field-input mt-1"
          />
          <button onClick={run} disabled={busy} className="btn-primary mt-3 flex items-center gap-2 px-4 py-2 text-sm disabled:opacity-50">
            <Icon name="auto_awesome" /> {busy ? "Thinking…" : "Ask AI"}
          </button>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--color-muted)]">Suggestions only. Nothing is invented, and nothing changes until you accept it.</p>
        </>
      ) : null}
      {bare && busy && !result ? <p role="status" className="text-xs text-[var(--color-muted)]">Thinking…</p> : null}
      {error ? (
        <div role="alert" className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-[var(--color-ember-deep)]">
            {/500|failed to fetch|network/i.test(error) ? "Something went wrong. Please try again." : error}
          </p>
          {bare ? (
            <button type="button" onClick={() => void run()} disabled={busy} className="btn-secondary min-h-[44px] px-3 py-1.5 text-xs disabled:opacity-50">
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
      {result ? (
        <div role="status" className="notice-enter mt-3 space-y-2 text-sm">
          <p className="text-xs text-[var(--color-ink-soft)]">{result.mode === "ai" ? `AI (${result.provider ?? ""} ${result.model ?? ""})` : "Built-in guidance"}: {result.note}</p>
          {result.summary ? (
            <div className="rounded-xl bg-[var(--color-paper)] p-3">
              <p>{result.summary}</p>
              {onApplySummary && result.summary ? (
                <button onClick={() => onApplySummary(result.summary)} className="btn-primary mt-2 px-3 py-1 text-xs">Use as summary</button>
              ) : null}
            </div>
          ) : null}
          <ul className="space-y-2">
            {result.fixes.slice(0, 6).map((fix, i) => (
              <li key={i} className="rounded-xl bg-[var(--color-paper)] p-2.5 text-[13px]"><Icon name="auto_awesome" /> {fix}</li>
            ))}
          </ul>
          {result.community && result.community.length > 0 ? (
            <div className="rounded-xl border border-[var(--color-line)] bg-white p-2.5 text-[13px]">
              <p className="text-xs font-bold tracking-wide text-[var(--color-muted)] uppercase">Worked for peers</p>
              <ul className="mt-1.5 space-y-1.5">
                {result.community.slice(0, 2).map((peer) => (
                  <li key={peer.id}>
                    <span className="font-semibold">{peer.role || "A peer"}{peer.company ? ` · ${peer.company}` : ""}</span>
                    {peer.outcome_label ? <span className="text-[var(--color-muted)]">: {peer.outcome_label}</span> : null}
                    {(peer.tips[0] ?? peer.changes[0]) ? <span className="block"><Icon name="auto_awesome" /> {peer.tips[0] ?? peer.changes[0]}</span> : null}
                  </li>
                ))}
              </ul>
              <a href="/community" className="mt-1.5 inline-block text-xs font-semibold underline underline-offset-2">Read their stories <Icon name="arrow_forward" /></a>
            </div>
          ) : null}
          {result.bullets.slice(0, 4).map((b, i) => {
            const rewrite = (b.rewrite as string) || (b.text as string) || "";
            const original = (b.original as string) || "";
            if (!rewrite) return null;
            return (
              <div key={i} className="rounded-xl border border-[var(--color-line)] p-2.5 text-[13px]">
                <p><Icon name="arrow_forward" /> {rewrite}</p>
                {onApplyBullet && original ? (
                  <button onClick={() => onApplyBullet(original, rewrite)} className="btn-primary mt-1.5 px-2.5 py-1 text-xs">Apply</button>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
