"use client";

import { useEffect, useState } from "react";

import { AdminTabs } from "@/components/AdminTabs";
import { PageHeader } from "@/components/PageHeader";
import { api, type AdminOverview, type User } from "@/lib/api";

/**
 * Admin overview: workspace health at a glance. Admins only — everyone
 * else gets a locked door, never a stack trace.
 */
export default function AdminOverviewPage() {
  const [me, setMe] = useState<User | null>(null);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    void api.auth.me()
      .then((u) => {
        if (!active) return;
        setMe(u);
        if (!u.is_admin) {
          setError("Admins only. This portal manages keys, users, and the job board.");
          return;
        }
        return api.admin.overview().then((o) => { if (active) { setOverview(o); setError(null); } });
      })
      .catch((err: unknown) => active && setError(err instanceof Error ? err.message : "Could not load admin overview"));
    return () => {
      active = false;
    };
  }, [tick]);

  if ((error && !me) || (me && !me.is_admin)) {
    return (
      <div className="mx-auto max-w-xl space-y-5">
        <AdminTabs />
        <div className="card space-y-2 p-6 text-center" role="alert">
          <p className="font-bold">🔒 {error ?? "Admins only."}</p>
          <p className="text-sm text-[var(--color-muted)]">If you run this workspace, sign in with the admin account.</p>
        </div>
      </div>
    );
  }

  const stats: Array<[string, number | undefined]> = overview ? [
    ["Accounts", overview.users],
    ["Admins", overview.admins],
    ["Signups · 7d", overview.signups_7d],
    ["Saved resumes", overview.resumes],
    ["Community stories", overview.community_posts],
    ["Custom formats", overview.custom_formats],
    ["Active job posts", overview.job_posts],
    ["Feedback events", overview.feedback_events],
    ["API calls · 24h", overview.requests_24h],
  ] : [];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Admin portal"
        title="Workspace overview"
        description="Usage, providers, and platform health across the workspace."
        accent="ink"
      />
      <AdminTabs />
      {error && me?.is_admin && !overview ? (
        <div role="alert" className="card flex flex-wrap items-center justify-between gap-2 p-4">
          <span className="text-sm text-[var(--color-ember-deep)]">{error}</span>
          <button type="button" onClick={() => { setError(null); setTick((t) => t + 1); }} className="btn-secondary min-h-[44px] shrink-0 px-4 py-2 text-sm">Try again</button>
        </div>
      ) : null}
      {!overview ? (
        <div className="card h-40 animate-pulse" aria-busy="true" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {stats.map(([label, value]) => (
              <div key={label} className="card p-5">
                <p className="font-[family-name:var(--font-display)] text-3xl font-bold tabular-nums">{value ?? "n/a"}</p>
                <p className="mt-1 text-xs font-semibold tracking-wide text-[var(--color-muted)] uppercase">{label}</p>
              </div>
            ))}
          </div>
          <section className="card p-5" aria-label="AI providers">
            <h2 className="font-bold">AI providers</h2>
            <ul className="mt-2 space-y-1.5 text-sm">
              {overview.providers.map((p) => (
                <li key={p.provider} className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{p.provider}</span>
                  <span className="chip" style={p.enabled ? { background: "var(--color-pine)", color: "#fff" } : { background: "#fff", color: "var(--color-muted)" }}>
                    {p.enabled ? "on" : "off"}
                  </span>
                  {!p.configured && p.enabled ? <span className="chip" style={{ background: "var(--color-ember)", color: "#fff" }}>no key</span> : null}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
