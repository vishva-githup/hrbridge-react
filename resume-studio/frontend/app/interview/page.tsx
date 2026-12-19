"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { api, loadLocal, type AnswerCheckResponse, type CompanyQuestion, type CompanyQuestionsResponse } from "@/lib/api";
import { AuthGateFallback, useRequireAuth } from "@/components/RequireAuth";
import { ComboBox } from "@/components/ComboBox";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/PageHeader";

const STATUS_STYLE: Record<string, { background: string; color: string }> = {
  pass: { background: "var(--color-pine)", color: "#fff" },
  warn: { background: "var(--color-marigold-deep)", color: "#fff" },
  fail: { background: "var(--color-ember)", color: "#fff" },
};

/**
 * Company interview prep: questions read from public pages (each one linked
 * to the page it came from), the standard questions for the role, and an
 * answer checker that only measures what the candidate wrote — never writes
 * the answer for them.
 */
export default function InterviewPage() {
  const authed = useRequireAuth();
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [jd, setJd] = useState("");
  const [result, setResult] = useState<CompanyQuestionsResponse | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checks, setChecks] = useState<Record<string, AnswerCheckResponse>>({});
  const [checkErrors, setCheckErrors] = useState<Record<string, string>>({});
  const [localResumeName, setLocalResumeName] = useState("");
  const [suggestionsFailed, setSuggestionsFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cachedCompanies, setCachedCompanies] = useState<string[]>([]);
  const [cachedRoles, setCachedRoles] = useState<string[]>([]);
  const [catalogRoles, setCatalogRoles] = useState<string[]>([]);
  const [knownCompanies, setKnownCompanies] = useState<string[]>([]);
  // Monotonic search id: a slow earlier search/check must never write its
  // results into a newer target's question cards (ids repeat as q1, q2…).
  const findReqRef = useRef(0);

  // Dropdowns from the question cache: companies and roles people
  // actually asked about, plus the known-company playbook list.
  useEffect(() => {
    if (!authed) return;
    let active = true;
    void api.interview.companies().then((r) => {
      if (!active) return;
      setCachedCompanies(r.companies);
      setCachedRoles(r.roles);
      setCatalogRoles(r.catalog_roles ?? []);
    }).catch(() => active && setSuggestionsFailed(true));
    void api.companies().then((r) => {
      if (!active) return;
      setKnownCompanies(r.companies.map((c) => c.label));
    }).catch(() => active && setSuggestionsFailed(true));
    return () => {
      active = false;
    };
  }, [authed]);

  // Prefill from the resume the candidate is already working on.
  useEffect(() => {
    if (!authed) return;
    const id = requestAnimationFrame(() => {
      const local = loadLocal();
      if (!local) return;
      setCompany((value) => value || local.company || "");
      setRole((value) => value || local.role || "");
      setJd((value) => value || local.jd || "");
      setLocalResumeName(local.resume?.name?.replace(/<[^>]*>/g, "").trim() || "");
    });
    return () => cancelAnimationFrame(id);
  }, [authed]);

  const find = async () => {
    // Guard inside the action itself: ComboBox Enter calls find() directly,
    // bypassing the button's disabled state.
    if (busy) return;
    if (!company.trim() && !role.trim()) {
      setError("Type a company or a role first, then press Find questions.");
      return;
    }
    const reqId = ++findReqRef.current;
    setBusy(true);
    setError(null);
    // A new search owns the page: previous target's questions, answers,
    // and reports are cleared up front, never left under new inputs.
    setResult(null);
    setAnswers({});
    setChecks({});
    setCheckErrors({});
    setChecking(null);
    try {
      const local = loadLocal();
      const response = await api.interview.companyQuestions({
        company: company.trim(),
        role: role.trim(),
        job_description: jd.trim(),
        resume: local?.resume ?? null,
      });
      if (reqId !== findReqRef.current) return;
      setResult(response);
    } catch (err) {
      if (reqId !== findReqRef.current) return;
      setError(err instanceof Error ? err.message : "Could not fetch questions");
    } finally {
      if (reqId === findReqRef.current) setBusy(false);
    }
  };

  const check = async (question: CompanyQuestion) => {
    const answer = answers[question.id] ?? "";
    if (!answer.trim() || checking) return;
    const reqId = findReqRef.current;
    setChecking(question.id);
    setError(null);
    setCheckErrors((prev) => ({ ...prev, [question.id]: "" }));
    try {
      const local = loadLocal();
      const response = await api.interview.checkAnswer({
        question: question.question,
        answer,
        job_description: jd.trim(),
        company: company.trim(),
        role: role.trim(),
        resume: local?.resume ?? null,
      });
      if (reqId !== findReqRef.current) return;
      setChecks((previous) => ({ ...previous, [question.id]: response }));
    } catch (err) {
      if (reqId !== findReqRef.current) return;
      setCheckErrors((prev) => ({ ...prev, [question.id]: err instanceof Error ? err.message : "Could not check the answer" }));
    } finally {
      if (reqId === findReqRef.current) setChecking(null);
    }
  };

  if (!authed) return <AuthGateFallback />;

  const questions = result?.questions ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Company interview prep"
        title="Prepare for the room you are actually in"
        description="Type the company you are aiming at. We read the questions people say they were asked, link every one to its source, then check your answer against a fixed rubric: structure, proof, ownership, fit."
        accent="pine"
      />

      <section className="card space-y-3 p-5 sm:p-6" aria-label="Find questions">
        <div className="grid gap-3 sm:grid-cols-2">
          <ComboBox
            id="interview-company"
            label="Company"
            value={company}
            onChange={setCompany}
            options={Array.from(new Set([...cachedCompanies, ...knownCompanies]))}
            placeholder="Infosys, Amazon, Zerodha…"
            onEnter={() => void find()}
          />
          <ComboBox
            id="interview-role"
            label="Role"
            value={role}
            onChange={setRole}
            options={Array.from(new Set([...cachedRoles, ...catalogRoles]))}
            placeholder="Data analyst, SDE…"
            onEnter={() => void find()}
          />
        </div>
        <label className="block">
          <span className="text-xs font-semibold text-[var(--color-muted)]">Job post (optional, makes every answer sharper)</span>
          <textarea
            value={jd}
            onChange={(e) => setJd(e.target.value)}
            rows={3}
            placeholder="Paste the job description here…"
            className="field-input mt-1"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={() => void find()} disabled={busy || !company.trim() && !role.trim()} className="btn-primary px-5 py-2.5 text-sm">
            {busy ? "Reading public pages…" : "Find questions"}
          </button>
          <p className="text-xs text-[var(--color-muted)]">
            Takes about 15 seconds the first time. Answers are cached for a week. Type a company, a role, or both.
            {localResumeName ? <> Using your in-progress resume <strong className="text-[var(--color-ink)]">{localResumeName}</strong> to personalise questions and checks.</> : null}
            {suggestionsFailed ? " Company/role suggestions are unavailable right now; typing still works." : null}
          </p>
        </div>
        {error ? <p role="alert" className="text-sm text-[var(--color-ember-deep)]">{error}</p> : null}
      </section>

      {result ? (
        <section className="space-y-3" aria-label="Questions">
          <div className="card flex flex-wrap items-center gap-3 p-4">
            <p className="min-w-0 flex-1 text-sm">
              Questions for <strong>{result.company || company || "this company"}{result.role ? ` · ${result.role}` : ""}</strong>:{" "}
              <strong>{result.web_count}</strong> question{result.web_count === 1 ? "" : "s"} read from public pages
              {result.pattern_count > 0 ? <> and <strong>{result.pattern_count}</strong> standard for this role</> : null}.
            </p>
            {result.sources.length > 0 ? (
              <details className="w-full sm:w-auto">
                <summary className="cursor-pointer text-sm font-semibold underline underline-offset-4">
                  {result.sources.length} source{result.sources.length === 1 ? "" : "s"}
                </summary>
                <ul className="mt-2 space-y-1 text-sm">
                  {result.sources.map((source) => (
                    <li key={source.url}>
                      <a href={source.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                        {source.title || source.site}
                      </a>{" "}
                      <span className="text-[var(--color-muted)]">· {source.questions} question{source.questions === 1 ? "" : "s"}</span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>

          {questions.length === 0 ? (
            <div className="card p-5 text-sm text-[var(--color-muted)]">
              No questions came back for that company and role yet. Try the full company name (spelling as people search it), or search by role alone for the standard set.
            </div>
          ) : null}

          {questions.map((question) => {
            const report = checks[question.id];
            return (
              <article key={question.id} className="card p-5 sm:p-6">
                <div className="flex flex-wrap items-start gap-3">
                  <p className="min-w-0 flex-1 font-[family-name:var(--font-display)] text-lg font-semibold">
                    {question.question}
                  </p>
                  {question.origin === "web" ? (
                    <span className="chip shrink-0" style={{ background: "var(--color-pine)", color: "#fff" }}>
                      From {question.source_site || "the web"}
                    </span>
                  ) : (
                    <span className="chip shrink-0" style={{ background: "var(--color-ink)", color: "#fff" }}>
                      Standard for this role
                    </span>
                  )}
                </div>
                <p className="mt-2 text-sm text-[var(--color-ink-soft)]">{question.why}</p>
                <p className="mt-1 text-sm font-semibold text-[var(--color-pine-deep)]">How to answer: {question.angle}</p>
                {question.source_url ? (
                  <a
                    href={question.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-block text-xs text-[var(--color-muted)] underline underline-offset-2"
                  >
                    Read the source page <Icon name="arrow_forward" />
                  </a>
                ) : null}

                <div className="mt-4">
                  <label className="block">
                    <span className="text-xs font-semibold text-[var(--color-muted)]">Your answer (type it as you would say it)</span>
                    <textarea
                      value={answers[question.id] ?? ""}
                      onChange={(e) => {
                        setAnswers((previous) => ({ ...previous, [question.id]: e.target.value }));
                        // Editing after a check makes that report stale.
                        setChecks((previous) => { if (!(question.id in previous)) return previous; const next = { ...previous }; delete next[question.id]; return next; });
                        setCheckErrors((previous) => ({ ...previous, [question.id]: "" }));
                      }}
                      rows={4}
                      placeholder="Situation → what you owned → what you did → the number it moved."
                      className="field-input mt-1"
                    />
                  </label>
                  <button
                    onClick={() => void check(question)}
                    disabled={checking !== null || !(answers[question.id] ?? "").trim()}
                    className="btn-secondary mt-2 px-4 py-2 text-sm"
                  >
                    {checking === question.id ? "Checking…" : "Check my answer"}
                  </button>
                  {checkErrors[question.id] ? (
                    <p role="alert" className="mt-2 text-sm text-[var(--color-ember-deep)]">{checkErrors[question.id]}</p>
                  ) : null}
                </div>

                {report ? (
                  <div className="mt-4 rounded-2xl border-2 border-[var(--color-ink)] bg-[var(--color-paper)] p-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        className="rounded-full px-3 py-1 text-sm font-bold tabular-nums"
                        style={STATUS_STYLE[report.score >= 80 ? "pass" : report.score >= 60 ? "warn" : "fail"]}
                      >
                        {report.score}/100
                      </span>
                      <p className="font-semibold">{report.verdict}</p>
                      <span
                        className="ml-auto rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide"
                        style={report.checker === "ai"
                          ? { background: "var(--color-ember)", color: "#fff" }
                          : { background: "var(--color-ink)", color: "#fff" }}
                      >
                        {report.checker === "ai" ? "Judged by AI" : "Built-in rubric"}
                      </span>
                    </div>
                    <ul className="mt-3 space-y-1.5 text-sm">
                      {report.checks.map((item) => (
                        <li key={item.label} className="flex flex-wrap items-baseline gap-2">
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase"
                            style={STATUS_STYLE[item.status]}
                          >
                            {item.status === "pass" ? "Good" : item.status === "warn" ? "Fix" : "Missing"}
                          </span>
                          <span className="font-semibold">{item.label}:</span>
                          <span className="text-[var(--color-ink-soft)]">{item.detail}</span>
                        </li>
                      ))}
                    </ul>
                    {report.strengths.length > 0 ? (
                      <div className="mt-3">
                        <p className="text-xs font-bold uppercase tracking-wide text-[var(--color-muted)]">What worked</p>
                        <ul className="mt-1 space-y-1 text-sm">
                          {report.strengths.map((item) => <li key={item}>{item}</li>)}
                        </ul>
                      </div>
                    ) : null}
                    {report.next_steps.length > 0 ? (
                      <div className="mt-3">
                        <p className="text-xs font-bold uppercase tracking-wide text-[var(--color-muted)]">Do this next</p>
                        <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
                          {report.next_steps.map((step) => <li key={step}>{step}</li>)}
                        </ol>
                      </div>
                    ) : null}
                    {report.own_facts.length > 0 ? (
                      <div className="mt-3">
                        <p className="text-xs font-bold uppercase tracking-wide text-[var(--color-muted)]">Your own facts to reuse</p>
                        <ul className="mt-1 space-y-1 text-sm">
                          {report.own_facts.map((fact) => <li key={fact}>“{fact}”</li>)}
                        </ul>
                      </div>
                    ) : null}
                    {report.outline.length > 0 ? (
                      <div className="mt-3">
                        <p className="text-xs font-bold uppercase tracking-wide text-[var(--color-muted)]">Beats this answer needs</p>
                        <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
                          {report.outline.map((beat) => <li key={beat}>{beat}</li>)}
                        </ol>
                      </div>
                    ) : null}
                    <p className="mt-3 text-xs text-[var(--color-muted)]">
                      {report.note
                        ? `${report.note} It never writes the answer for you. It only judges the words you typed.`
                        : "The checker never writes the answer for you. It only measures yours against your own resume and the job post."}
                    </p>
                  </div>
                ) : null}
              </article>
            );
          })}
        </section>
      ) : (
        <section className="card p-6" aria-label="How this works">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">What happens when you press Find questions</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed">
            <li>We search public interview guides for the company and role you typed.</li>
            <li>We read the pages, pull the real questions, and keep the source link with every one.</li>
            <li>Questions we could not find on the page are marked as the standard ones for the role. Never dressed up as findings.</li>
            <li>You type your answer. The AI reads it against your own resume and the job post, then says what holds up and what does not. Without an AI key, the built-in rubric does the same measuring with fixed rules.</li>
          </ol>
          <p className="mt-3 text-sm text-[var(--color-muted)]">
            Nothing is invented: no employers, dates, metrics or answers are ever made up for you, and the facts quoted back are taken word for word from your resume.
          </p>
        </section>
      )}

      <div className="no-print flex flex-wrap gap-2">
        <Link href="/jobs" className="btn-secondary px-5 py-2.5 text-sm">← Jobs & cover letters</Link>
        <Link href="/editor" className="btn-primary px-5 py-2.5 text-sm">Open the editor <Icon name="arrow_forward" /></Link>
      </div>
    </div>
  );
}
