"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { api, getToken, listLibrary, loadLocal, saveLocal, type LibraryDoc, type Resume, type ServerDoc } from "@/lib/api";
import { hasResumeContent } from "@/lib/sample";
import type { JdDecodeResponse, JDIntel } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { AuthGateFallback, useRequireAuth } from "@/components/RequireAuth";
import { PageHeader } from "@/components/PageHeader";

/**
 * Postings toolkit: role catalog ranked against the picked resume, pasted
 * posts scored head to head, JD decode, and posting intel. Cover letters
 * live on the dashboard resume cards; interview prep lives on /interview.
 */
export default function JobsPage() {
  const [stored] = useState(() => (typeof window === "undefined" ? null : loadLocal()));
  const [library, setLibrary] = useState<LibraryDoc[]>(() => (typeof window === "undefined" ? [] : listLibrary()));
  const [selKey, setSelKey] = useState<string>("working");
  const [serverDocs, setServerDocs] = useState<ServerDoc[]>([]);
  const [roles, setRoles] = useState<Array<Record<string, unknown>>>([]);
  const [rolesBusy, setRolesBusy] = useState(false);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [pastedResults, setPastedResults] = useState<Array<Record<string, unknown>>>([]);
  const [boardResults, setBoardResults] = useState<Array<Record<string, unknown>>>([]);
  const [pastJD, setPastJD] = useState("");
  const [pasted, setPasted] = useState<Array<{ title: string; text: string }>>([]);
  const [decode, setDecode] = useState<JdDecodeResponse | null>(null);
  const [intel, setIntel] = useState<JDIntel | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const authed = useRequireAuth();

  // Options: the in-progress copy, every resume saved to the account,
  // and every snapshot on this device. JD tools never wait on this
  // picker — only role ranking needs a resume.
  const options: { key: string; label: string; resume: Resume | null; jd: string; company: string; role: string }[] = [
    ...(stored?.resume && hasResumeContent(stored.resume) ? [{ key: "working", label: `In progress: ${stored.resume.name?.trim() || "Unnamed resume"}`, resume: stored.resume, jd: stored.jd ?? "", company: stored.company ?? "", role: stored.role ?? "" }] : []),
    ...serverDocs.map((d) => ({ key: `account-${d.id}`, label: `${d.name}${d.company ? ` · ${d.company}` : ""} (account)`, resume: d.resume, jd: d.job_description ?? "", company: d.company ?? "", role: d.role ?? "" })),
    ...library.map((d) => ({ key: `device-${d.id}`, label: `${d.name}${d.company ? ` · ${d.company}` : ""} (this device)`, resume: d.resume, jd: d.jd ?? "", company: d.company ?? "", role: d.role ?? "" })),
  ];
  const picked = options.find((o) => o.key === selKey) ?? options[0] ?? null;
  const resume = picked?.resume ?? null;
  const jd = picked?.jd ?? "";
  // One visible rule for Decode/Intel: a full pasted post wins; otherwise the
  // picked resume's saved post is used and labelled below. Short snippets
  // never produce numeric-looking results.
  const pastedReady = pastJD.trim().length >= 80;
  // A short paste is the user's explicit input: never silently substitute
  // the saved JD for it. Saved-JD fallback only when the box is empty.
  const effectiveJd = pastJD.trim() ? (pastedReady ? pastJD : "") : jd.trim().length >= 80 ? jd : "";
  const effectiveReady = effectiveJd.trim().length >= 80;

  useEffect(() => {
    if (!authed) return;
    let active = true;
    // Library docs live in localStorage; account docs on the server.
    // Refresh both on entry so the picker lists every saved resume.
    const id = requestAnimationFrame(() => active && setLibrary(listLibrary()));
    if (getToken()) {
      void api.library.list().then((list) => active && setServerDocs(Array.isArray(list) ? list : [])).catch(() => active && setLibraryError("Account resumes could not be loaded. Device resumes still work."));
    }
    if (!resume) return () => cancelAnimationFrame(id);
    const busyId = requestAnimationFrame(() => active && setRolesBusy(true));
    void api
      .jobsMatch(resume, [])
      .then((r) => {
        if (!active) return;
        setRoles(r.roles);
        setBoardResults(Array.isArray(r.posts) ? r.posts : []);
      })
      .catch((err: unknown) => active && setError(err instanceof Error ? err.message : "Jobs failed"))
      .finally(() => active && setRolesBusy(false));
    return () => {
      active = false;
      cancelAnimationFrame(id);
      cancelAnimationFrame(busyId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed, picked?.key]);

  if (!authed) return <AuthGateFallback />;

  const runPastJD = async () => {
    if (!pastJD.trim() || !resume || busy !== null) return;
    setBusy("posts");
    setError(null);
    try {
      const result = await api.jobsMatch(resume, [{ title: pasted[0]?.title || "Pasted post", description: pastJD, text: pastJD }]);
      setPastedResults(result.posts);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Post scoring failed");
    } finally {
      setBusy(null);
    }
  };

  const runIntel = async () => {
    if (!effectiveReady || busy !== null) return;
    setBusy("intel");
    setError(null);
    try {
      // Company tips describe the picked resume's poster only when its saved
      // JD is the one being analysed; a pasted post's poster is unknown here.
      setIntel(await api.jobsIntel(effectiveJd, pastedReady ? "" : (picked?.company ?? ""), pastedReady ? "" : (picked?.role ?? "")));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Intel failed");
    } finally {
      setBusy(null);
    }
  };

  const runDecode = async () => {
    if (!effectiveReady || busy !== null) return;
    setBusy("decode");
    setError(null);
    try {
      setDecode(await api.jdDecode(effectiveJd));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Decode failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Job hunt"
        title="Postings toolkit"
        description="Rank the roles you fit, score any pasted post, decode what it demands, and research the poster. Letters live on your resumes. Each card drafts its own."
        accent="pine"
      />
      {error ? <div role="alert" className="rounded-xl border-2 border-[var(--color-ember)] bg-white px-4 py-3 text-sm text-[var(--color-ember-deep)]">{error}</div> : null}

      <section className="card p-5 sm:p-6" aria-label="Choose the resume to rank with">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <label htmlFor="jobs-resume" className="text-xs font-semibold text-[var(--color-muted)]">Resume to rank roles with</label>
            {options.length > 0 ? (
              <select id="jobs-resume" value={picked?.key ?? ""} onChange={(e) => { setSelKey(e.target.value); setDecode(null); setIntel(null); setPastedResults([]); setBoardResults([]); setRoles([]); setError(null); }} className="field-input mt-1">
                {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
              </select>
            ) : (
              <p className="mt-1 text-sm text-[var(--color-muted)]">No resume yet. The JD tools below work anyway. <Link href="/upload" className="font-semibold underline underline-offset-4">Upload one</Link> to rank roles.</p>
            )}
          </div>
          {picked ? (
            <Link
              href="/editor"
              onClick={() => {
                // The editor edits the in-progress copy: hand it the picked
                // resume (and its JD/company/role) first, never an unrelated draft.
                if (picked.resume) saveLocal(picked.resume, picked.jd, picked.company, picked.role);
              }}
              className="btn-secondary shrink-0 px-4 py-2 text-sm"
            >
              Open in editor
            </Link>
          ) : null}
        </div>
        {libraryError ? <p role="alert" className="mt-2 text-xs text-[var(--color-ember-deep)]">{libraryError}</p> : null}
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Roles you fit, ranked</h2>
        <p className="mt-1 text-xs text-[var(--color-muted)]">Same matching machinery as the ATS scorer, plus the gap list per role.</p>
        {resume ? (
          rolesBusy && roles.length === 0 ? (
            <p role="status" className="mt-3 text-sm text-[var(--color-muted)]">Ranking roles for this resume…</p>
          ) : roles.length === 0 ? (
            <p className="mt-3 text-sm text-[var(--color-muted)]">No ranked roles returned for this resume yet.</p>
          ) : (
        <ol className="mt-3 space-y-2">
          {roles.slice(0, 8).map((role) => (
            <li key={String(role.key)} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--color-line)] p-3 text-sm">
              <span className="font-bold">{String(role.title)}</span>
              <span className="chip font-bold tabular-nums" style={{ background: "var(--color-pine)", color: "#fff" }}>{String(role.score)}</span>
              <span className="text-xs text-[var(--color-ink-soft)]">{String(role.verdict)}</span>
              {Array.isArray(role.missing_skills) && role.missing_skills.length > 0 ? (
                <span className="w-full text-xs text-[var(--color-ember-deep)]">Missing: {(role.missing_skills as string[]).slice(0, 4).join(", ")}</span>
              ) : null}
            </li>
          ))}
        </ol>
          )
        ) : (
          <p className="mt-3 text-sm text-[var(--color-muted)]">Pick a resume above to rank roles. The JD tools below don&apos;t need one.</p>
        )}
        {boardResults.length > 0 ? (
          <div className="mt-4 border-t border-[var(--color-line)] pt-4">
            <h3 className="text-sm font-bold">Active job posts, ranked for this resume</h3>
            <ul className="mt-2 space-y-2">
              {boardResults.slice(0, 5).map((post, i) => (
                <li key={i} className="rounded-xl bg-[var(--color-paper)] p-3 text-sm">
                  <span className="font-bold">{String(post.title ?? "Post")} · {String(post.score ?? "?")}</span>
                  <span className="ml-2 text-xs text-[var(--color-ink-soft)]">{String(post.verdict ?? "")}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="mt-4 border-t border-[var(--color-line)] pt-4">
          <h3 className="text-sm font-bold">Score a pasted post head to head</h3>
          {!resume ? (
            <p className="mt-1 text-xs text-[var(--color-muted)]">Head-to-head scoring needs a resume; decoding and intel don&apos;t.</p>
          ) : null}
          <form onSubmit={(e) => { e.preventDefault(); void runPastJD(); }}>
          <div className="mt-2 flex gap-2">
            <input value={pasted[0]?.title ?? ""} onChange={(e) => setPasted([{ title: e.target.value, text: pastJD }])} placeholder="Post title (optional)" className="field-input" />
          </div>
          <textarea value={pastJD} onChange={(e) => { setPastJD(e.target.value); setDecode(null); setIntel(null); setPastedResults([]); }} rows={4} placeholder="Paste another job post…" className="field-input mt-2" />
          {pastJD.trim() && !pastedReady ? (
            <p className="mt-1 text-xs font-semibold text-[var(--color-marigold-deep)]">This looks too short to score reliably. Paste the full job post.</p>
          ) : !pastJD.trim() && effectiveReady ? (
            <p className="mt-1 text-xs text-[var(--color-muted)]">Decode and Posting intel will use this resume&apos;s saved job post.</p>
          ) : !pastJD.trim() ? (
            <p className="mt-1 text-xs text-[var(--color-muted)]">Paste a full job post to score, decode, or research it.</p>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="submit" disabled={!pastedReady || !resume || busy !== null} className="btn-secondary px-4 py-2 text-sm disabled:opacity-50">
              {busy === "posts" ? "Scoring…" : "Score this post"}
            </button>
            <button
              type="button"
              onClick={() => void runDecode()}
              disabled={!effectiveReady || busy !== null}
              className="btn-secondary px-4 py-2 text-sm disabled:opacity-50"
            >
              {busy === "decode" ? "Reading…" : "Decode this JD"}
            </button>
            <button
              type="button"
              onClick={() => void runIntel()}
              disabled={!effectiveReady || busy !== null}
              className="btn-secondary px-4 py-2 text-sm disabled:opacity-50"
            >
              {busy === "intel" ? "Researching…" : "Posting intel"}
            </button>
          </div>
          </form>
          {pastedResults.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {pastedResults.slice(0, 3).map((post, i) => (
                <li key={i} className="rounded-xl bg-[var(--color-paper)] p-3 text-sm">
                  <span className="font-bold">{String(post.title ?? "Post")} · {String(post.score ?? "?")}</span>
                  <span className="ml-2 text-xs text-[var(--color-ink-soft)]">{String(post.verdict ?? "")}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>

      {decode ? (
        <section className="card p-5 sm:p-6" aria-label="Decoded job description">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">JD decoded: what they actually demand</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <h3 className="text-sm font-bold" style={{ color: "var(--color-ember)" }}>Must-haves ({decode.must_haves.length})</h3>
              <ul className="mt-1 space-y-1 text-[13px]">
                {decode.must_haves.map((m, i) => <li key={i}>• {m}</li>)}
                {decode.must_haves.length === 0 ? <li className="text-[var(--color-ink-soft)]">None stated outright.</li> : null}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-bold" style={{ color: "var(--color-marigold-deep)" }}>Nice-to-haves ({decode.nice_to_haves.length})</h3>
              <ul className="mt-1 space-y-1 text-[13px]">
                {decode.nice_to_haves.map((m, i) => <li key={i}>• {m}</li>)}
                {decode.nice_to_haves.length === 0 ? <li className="text-[var(--color-ink-soft)]">None stated.</li> : null}
              </ul>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
            {decode.logistics.years.length > 0 ? <span className="chip bg-black/5">Experience: {decode.logistics.years.join(", ")}</span> : null}
            {decode.logistics.degree ? <span className="chip bg-black/5">Degree: {decode.logistics.degree.slice(0, 60)}</span> : null}
            {decode.logistics.work_mode ? <span className="chip bg-black/5">Mode: {decode.logistics.work_mode}</span> : null}
            {decode.logistics.salary_hint ? <span className="chip font-bold" style={{ background: "var(--color-pine)", color: "#fff" }}>Salary posted: {decode.logistics.salary_hint}</span> : null}
          </div>
          {decode.red_flags.length > 0 ? (
            <ul className="mt-3 space-y-1">
              {decode.red_flags.map((flag) => (
                <li key={flag} className="text-xs text-[var(--color-muted)]">⚠ {flag}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {intel ? (
        <section className="card space-y-5 p-5 sm:p-6" aria-label="Posting intelligence">
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Posting intel: what they really want</h2>
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              Must-haves vs nice-to-haves vs boilerplate, the exact words to mirror, the seniority bar,
              and what will get you filtered. Every line cites the posting lines it came from.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <h3 className="text-sm font-bold" style={{ color: "var(--color-ember)" }}>
                Must-haves ({intel.counts.must})
              </h3>
              <ul className="mt-1 space-y-1.5 text-[13px]">
                {intel.requirements.filter((r) => r.kind === "must").slice(0, 8).map((r) => (
                  <li key={r.id}>
                    • {r.text}
                    <span className="ml-1 text-[11px] tabular-nums text-[var(--color-muted)]">
                      ×{r.count}{r.sources.length > 0 ? ` · L${r.sources.join(",L")}` : ""}
                    </span>
                  </li>
                ))}
                {intel.counts.must === 0 ? <li className="text-[var(--color-ink-soft)]">None stated outright.</li> : null}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-bold" style={{ color: "var(--color-marigold-deep)" }}>
                Nice-to-haves ({intel.counts.nice})
              </h3>
              <ul className="mt-1 space-y-1.5 text-[13px]">
                {intel.requirements.filter((r) => r.kind === "nice").slice(0, 8).map((r) => (
                  <li key={r.id}>• {r.text}</li>
                ))}
                {intel.counts.nice === 0 ? <li className="text-[var(--color-ink-soft)]">None stated.</li> : null}
              </ul>
              {intel.requirements.some((r) => r.kind === "implied") && (
                <div className="mt-3">
                  <h3 className="text-sm font-bold">Reading between the lines</h3>
                  <ul className="mt-1 space-y-1.5 text-[13px] text-[var(--color-muted)]">
                    {intel.requirements.filter((r) => r.kind === "implied").map((r) => (
                      <li key={r.id}><Icon name="arrow_forward" /> {r.text}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold">Mirror exactly these words</h3>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {intel.language_map.map((t) => (
                <span key={t.term} className="chip border border-[var(--color-line)] bg-white" title={`appears ${t.count}×`}>
                  {t.term} ×{t.count}
                </span>
              ))}
              {intel.language_map.length === 0 ? <span className="text-xs text-[var(--color-ink-soft)]">No distinctive vocabulary found.</span> : null}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl bg-[var(--color-paper)] p-3">
              <h3 className="text-sm font-bold">
                Seniority bar: {intel.level.level}
                <span className="ml-2 text-xs font-normal text-[var(--color-muted)]">({intel.level.confidence} confidence)</span>
              </h3>
              <p className="mt-1 text-xs text-[var(--color-muted)]">{intel.level.bar}</p>
              {intel.level.evidence.length > 0 ? (
                <ul className="mt-1 space-y-0.5 text-xs">
                  {intel.level.evidence.map((e, i) => <li key={i}>• {e}</li>)}
                </ul>
              ) : null}
            </div>
            <div className="rounded-xl bg-[var(--color-paper)] p-3">
              <h3 className="text-sm font-bold">Where you could get filtered</h3>
              <ul className="mt-1 space-y-1.5 text-xs">
                {intel.risks.map((r, i) => (
                  <li key={`${r.signal}-${i}`}>
                    <strong>{r.cue}</strong> <span className="text-[var(--color-muted)]">({r.where})</span>
                    <span className="block">{r.how_to_address}</span>
                  </li>
                ))}
                {intel.risks.length === 0 ? <li className="text-[var(--color-ink-soft)]">No hard gates detected.</li> : null}
              </ul>
            </div>
          </div>

          {intel.company.matched ? (
            <div>
              <h3 className="text-sm font-bold">How {intel.company.label} screens</h3>
              <ul className="mt-1 space-y-1 text-[13px]">
                {intel.company.tips.map((t, i) => <li key={i}><Icon name="auto_awesome" /> {t}</li>)}
              </ul>
            </div>
          ) : null}

          {intel.company_ai ? (
            <div className="rounded-xl border border-[var(--color-line)] bg-white p-3">
              <h3 className="text-sm font-bold">
                What {intel.company.label} cares about
                <span className="chip ml-2 font-normal" style={{ background: "#dbeafe", color: "#1d4ed8" }}>AI · {intel.company_ai.powered_by}</span>
              </h3>
              <ul className="mt-1.5 space-y-1.5 text-[13px]">
                {intel.company_ai.priorities.map((p, i) => (
                  <li key={i}>
                    <strong>{p.label}</strong>
                    {p.basis ? <span className="block text-xs text-[var(--color-muted)]">Basis: {p.basis}</span> : null}
                  </li>
                ))}
              </ul>
              {intel.company_ai.vocabulary.length > 0 ? (
                <p className="mt-2 text-xs text-[var(--color-muted)]">Speak their language: {intel.company_ai.vocabulary.join(" · ")}</p>
              ) : null}
              {intel.company_ai.mirror_advice.map((m, i) => <p key={i} className="mt-1 text-[13px]"><Icon name="arrow_forward" /> {m}</p>)}
              {intel.company_ai.watch_outs.length > 0 ? (
                <p className="mt-1 text-xs text-[var(--color-ember-deep)]">Watch out: {intel.company_ai.watch_outs.join(" · ")}</p>
              ) : null}
            </div>
          ) : null}

          {intel.team_ai ? (
            <div className="rounded-xl border border-[var(--color-line)] bg-white p-3">
              <h3 className="text-sm font-bold">
                What the team will probe
                <span className="chip ml-2 font-normal" style={{ background: "#dbeafe", color: "#1d4ed8" }}>AI · {intel.team_ai.powered_by}</span>
              </h3>
              <ul className="mt-1.5 space-y-1.5 text-[13px]">
                {intel.team_ai.questions_they_ask.map((q, i) => (
                  <li key={i}>
                    <strong>“{typeof q === "string" ? q : q.question}”</strong>
                    {typeof q !== "string" && q.why ? <span className="block text-xs text-[var(--color-muted)]">Why they ask: {q.why}</span> : null}
                  </li>
                ))}
              </ul>
              {intel.team_ai.research_leads.length > 0 ? (
                <p className="mt-2 text-xs text-[var(--color-muted)]">Verify at: {intel.team_ai.research_leads.join(" · ")}</p>
              ) : null}
            </div>
          ) : null}

          {intel.winning_profile.sample_size > 0 ? (
            <div>
              <h3 className="text-sm font-bold">
                Who actually gets hired here <span className="font-normal text-[var(--color-muted)]">({intel.winning_profile.sample_size} peer stories)</span>
              </h3>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {intel.winning_profile.typical_skills.slice(0, 10).map((s) => (
                  <span key={s.term} className="chip border border-[var(--color-line)] bg-white">{s.term} ×{s.count}</span>
                ))}
              </div>
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                Outcomes: {Object.entries(intel.winning_profile.outcomes).map(([k, v]) => `${k} ×${v}`).join(" · ") || "none yet"}
              </p>
            </div>
          ) : null}

          {intel.similar.postings.length > 0 ? (
            <div>
              <h3 className="text-sm font-bold">Same screen, other companies</h3>
              <ul className="mt-1 space-y-1.5 text-[13px]">
                {intel.similar.postings.slice(0, 4).map((p) => (
                  <li key={p.id}>
                    <strong>{p.role || "Peer story"}{p.company ? ` · ${p.company}` : ""}</strong>
                    {p.outcome ? <span className="text-[var(--color-muted)]"> · {p.outcome}</span> : null}
                    {p.changes[0] ? <span className="block text-xs text-[var(--color-muted)]">What worked: {p.changes[0]}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div>
            <h3 className="text-sm font-bold">Team research checklist</h3>
            <ul className="mt-1 space-y-1 text-[13px]">
              {intel.team_brief.checklist.map((c, i) => <li key={i}><Icon name="arrow_forward" /> {c}</li>)}
            </ul>
            {intel.team_brief.stack_terms.length > 0 ? (
              <p className="mt-1 text-xs text-[var(--color-muted)]">Stack to verify: {intel.team_brief.stack_terms.join(", ")}</p>
            ) : null}
          </div>
        </section>
      ) : null}

      <div className="no-print flex flex-wrap gap-2">
        <Link
          href="/editor"
          onClick={() => { if (picked?.resume) saveLocal(picked.resume, picked.jd, picked.company, picked.role); }}
          className="btn-primary px-5 py-2.5 text-sm"
        >
          ← Back to editor
        </Link>
        <Link
          href="/builder"
          onClick={() => { if (picked?.resume) saveLocal(picked.resume, picked.jd, picked.company, picked.role); }}
          className="btn-secondary px-5 py-2.5 text-sm"
        >
          Format gallery <Icon name="arrow_forward" />
        </Link>
      </div>
    </div>
  );
}
