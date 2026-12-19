"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { api, getToken, loadLocal, peekFormatChoice, type FormatInfo, type ThemeInfo } from "@/lib/api";
import { AuthGateFallback, useRequireAuth } from "@/components/RequireAuth";
import { PageHeader } from "@/components/PageHeader";
import { useRovingRadio } from "@/components/useRovingRadio";

const OUTCOMES = [
  { id: "hired", label: "Got hired" },
  { id: "offer", label: "Got an offer" },
  { id: "interview", label: "Reached interviews" },
  { id: "screening", label: "Passed screening" },
];

/**
 * Publish a hiring story. The server redacts the resume snapshot
 * (name, email, phone, location, links) before anything goes public —
 * readers learn from the changes, never from anyone's identity.
 */
export default function ShareStoryPage() {
  const router = useRouter();
  const [local] = useState(() => (typeof window === "undefined" ? null : loadLocal()));
  const [company, setCompany] = useState(() => local?.company ?? "");
  const [role, setRole] = useState(() => local?.role ?? "");
  const [outcome, setOutcome] = useState("interview");
  const [story, setStory] = useState("");
  const [changesText, setChangesText] = useState("");
  const [tipsText, setTipsText] = useState("");
  const [includeResume, setIncludeResume] = useState(true);
  const [includeJd, setIncludeJd] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formats, setFormats] = useState<FormatInfo[]>([]);
  const [themes, setThemes] = useState<ThemeInfo[]>([]);
  const [listsFailed, setListsFailed] = useState(false);
  const [listsTick, setListsTick] = useState(0);
  const [formatId, setFormatId] = useState(() => peekFormatChoice() ?? "bridge");
  const [themeId, setThemeId] = useState("hrbridge");
  const [outcomeGroupRef, onOutcomeKeys, outcomeTabIndex] = useRovingRadio(
    OUTCOMES.map((o) => o.id),
    (id) => setOutcome(id),
  );
  const authed = useRequireAuth();

  useEffect(() => {
    if (!authed) return;
    let active = true;
    void (async () => {
      const [fR, tR] = await Promise.allSettled([api.formats(), api.themes()]);
      if (!active) return;
      let failed = false;
      if (fR.status === "fulfilled") {
        setFormats(fR.value.formats);
        const peeked = peekFormatChoice();
        if (peeked && fR.value.formats.some((format) => format.id === peeked)) {
          setFormatId(peeked);
        } else {
          // Keep state and the visible option in agreement: an unknown
          // default must sync to a real format instead of publishing blind.
          setFormatId((prev) => (fR.value.formats.some((format) => format.id === prev) ? prev : (fR.value.formats[0]?.id ?? "")));
        }
      } else failed = true;
      if (tR.status === "fulfilled") {
        setThemes(tR.value.themes);
        setThemeId((prev) => (tR.value.themes.some((theme) => theme.id === prev) ? prev : (tR.value.themes[0]?.id ?? "")));
      } else failed = true;
      setListsFailed(failed);
    })();
    return () => {
      active = false;
    };
  }, [authed, listsTick]);

  const signedIn = typeof window !== "undefined" && Boolean(getToken());

  const publish = async () => {
    setBusy(true);
    setError(null);
    try {
      const changes = changesText.split("\n").map((s) => s.trim()).filter(Boolean);
      const tips = tipsText.split("\n").map((s) => s.trim()).filter(Boolean);
      const out = await api.community.publish({
        company,
        role,
        job_description: includeJd ? (local?.jd ?? "") : "",
        include_jd: includeJd,
        outcome,
        story: story.trim(),
        changes,
        tips,
        resume: includeResume && local?.resume ? local.resume : {},
        format_id: formats.some((f) => f.id === formatId) ? formatId : "",
        theme_id: themes.some((t) => t.id === themeId) ? themeId : "",
      });
      router.push("/community");
      void out;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Publish failed");
    } finally {
      setBusy(false);
    }
  };

  const changes = changesText.split("\n").map((s) => s.trim()).filter(Boolean);
  const valid =
    company.trim().length > 0 &&
    role.trim().length > 0 &&
    story.trim().length >= 40 &&
    changes.length > 0;

  if (!authed) return <AuthGateFallback />;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader
        eyebrow="Pay it forward"
        title="Share what got you hired"
        description="Company, role, what you changed, what happened next. Your name shows as first-name only and your resume publishes redacted. Contact details never leave the server in readable form."
        accent="rose"
      />

      {!signedIn ? (
        <div className="card space-y-2 p-5" role="note">
          <p className="text-sm font-semibold">Sign in to publish.</p>
          <p className="text-sm text-[var(--color-muted)]">
            Stories are tied to your account so only you can delete them. Reading needs a free account too.
          </p>
          <div className="flex gap-2">
            <Link href="/login" className="btn-primary px-4 py-2 text-sm">Log in</Link>
            <Link href="/signup" className="btn-secondary px-4 py-2 text-sm">Sign up</Link>
          </div>
        </div>
      ) : null}

      <section className="card space-y-4 p-5 sm:p-6">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-semibold">
            Company *
            <input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Google" className="field-input mt-1" />
          </label>
          <label className="block text-xs font-semibold">
            Role *
            <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Product Analyst" className="field-input mt-1" />
          </label>
        </div>
        <fieldset>
          <legend className="text-xs font-semibold">Farthest you got *</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Outcome" tabIndex={-1} ref={outcomeGroupRef} onKeyDown={onOutcomeKeys}>
            {OUTCOMES.map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={outcome === o.id}
                tabIndex={outcomeTabIndex(o.id, outcome)}
                onClick={() => setOutcome(o.id)}
                className="chip transition-colors"
                style={outcome === o.id ? { background: "var(--color-ink)", color: "#fff" } : { background: "#fff", color: "var(--color-ink)" }}
              >
                {o.label}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="block text-xs font-semibold">
          Your story * <span className="font-normal text-[var(--color-muted)]">(40+ characters. What did you actually change?)</span>
          <textarea
            value={story}
            onChange={(e) => setStory(e.target.value)}
            rows={5}
            placeholder="I mirrored the JD's exact verbs in every bullet, moved skills above experience, and cut the summary to two lines…"
            className="field-input mt-1"
          />
          <span className="mt-1 block text-right font-normal tabular-nums text-[var(--color-muted)]">{story.trim().length}/40 minimum</span>
        </label>
        <label className="block text-xs font-semibold">
          Concrete changes * <span className="font-normal text-[var(--color-muted)]">(one per line, at least one)</span>
          <textarea
            value={changesText}
            onChange={(e) => setChangesText(e.target.value)}
            rows={3}
            placeholder={"Mirrored the JD verbs in every bullet\nMoved skills block above experience"}
            className="field-input mt-1"
          />
        </label>
        <label className="block text-xs font-semibold">
          Advice for the next candidate <span className="font-normal text-[var(--color-muted)]">(one per line, optional)</span>
          <textarea
            value={tipsText}
            onChange={(e) => setTipsText(e.target.value)}
            rows={2}
            placeholder="Put the metric first in every bullet"
            className="field-input mt-1"
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-semibold">
            Format this snapshot used
            {formats.length > 0 ? (
              <select value={formatId} onChange={(e) => setFormatId(e.target.value)} className="field-input mt-1">
                {formats.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            ) : (
              <span className="mt-1 block text-xs text-[var(--color-muted)]">Unavailable right now. Your story can still publish without a format.</span>
            )}
          </label>
          <label className="block text-xs font-semibold">
            Theme
            {themes.length > 0 ? (
              <select value={themeId} onChange={(e) => setThemeId(e.target.value)} className="field-input mt-1">
                {themes.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            ) : (
              <span className="mt-1 block text-xs text-[var(--color-muted)]">Unavailable right now.</span>
            )}
          </label>
        </div>
        {listsFailed ? (
          <p role="alert" className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-ember-deep)]">
            <span>Format/theme lists could not be loaded. Publishing still works without them.</span>
            <button type="button" onClick={() => setListsTick((t) => t + 1)} className="btn-secondary min-h-[44px] px-3 py-1.5 text-xs">Try again</button>
          </p>
        ) : null}
        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            checked={includeResume}
            onChange={(e) => setIncludeResume(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            <strong>Attach my current resume snapshot</strong> (recommended). It publishes redacted.
            Skills and structure stay, name/email/phone/location/links are stripped.
          </span>
        </label>
        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            checked={includeJd}
            onChange={(e) => setIncludeJd(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            <strong>Include the job post</strong> from your working copy. Untick
            it to publish the story without the JD text.
          </span>
        </label>
        {error ? <p role="alert" className="text-sm text-[var(--color-ember-deep)]">{error}</p> : null}
        <div className="flex flex-wrap gap-2">
          <button onClick={() => void publish()} disabled={busy || !valid || !signedIn} className="btn-primary px-5 py-2.5 text-sm disabled:opacity-50">
            {busy ? "Publishing…" : "Publish story"}
          </button>
          <Link href="/community" className="btn-secondary px-5 py-2.5 text-sm">Back to stories</Link>
        </div>
        {!valid ? (
          <p className="text-xs text-[var(--color-muted)]">
            To publish: company + role, a 40+ character story, and at least one concrete change.
          </p>
        ) : null}
      </section>
    </div>
  );
}
