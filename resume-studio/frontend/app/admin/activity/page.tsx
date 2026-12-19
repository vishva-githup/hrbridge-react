"use client";

import { useCallback, useEffect, useState } from "react";

import { AdminTabs } from "@/components/AdminTabs";
import { PageHeader } from "@/components/PageHeader";
import { api, type AdminEvent, type AdminRequest, type User } from "@/lib/api";

export default function AdminActivityPage() {
  const [me, setMe] = useState<User | null>(null);
  const [events, setEvents] = useState<AdminEvent[]>([]);
  const [requests, setRequests] = useState<AdminRequest[]>([]);
  const [kind, setKind] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [eventsTotal, setEventsTotal] = useState(0);
  const [requestsTotal, setRequestsTotal] = useState(0);
  const [loadedOnce, setLoadedOnce] = useState(false);

  const load = useCallback(async (k: string) => {
    try {
      const [e, r] = await Promise.all([
        api.admin.events({ kind: k || undefined, limit: 60 }),
        api.admin.requests({ limit: 60 }),
      ]);
      setEvents(e.events);
      setEventsTotal(e.total ?? e.events.length);
      setRequests(r.requests);
      setRequestsTotal(r.total ?? r.requests.length);
      setLoadedOnce(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Load failed");
    }
  }, []);

  useEffect(() => {
    let active = true;
    void api.auth.me()
      .then((u) => {
        if (!active) return;
        setMe(u);
        if (!u.is_admin) {
          setError("Admins only.");
          return;
        }
        return load("");
      })
      .catch((err: unknown) => active && setError(err instanceof Error ? err.message : "Load failed"));
    return () => {
      active = false;
    };
  }, [load]);

  if ((error && !me) || (me && !me.is_admin)) {
    return (
      <div className="mx-auto max-w-xl space-y-5">
        <AdminTabs />
        <div className="card p-6 text-center" role="alert"><p className="font-bold">🔒 {error ?? "Admins only."}</p></div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Admin portal"
        title="User actions"
        description="Every accept, dismiss, keyword add, and format pick, plus raw API traffic. This is how the workspace actually gets used."
        accent="ink"
      />
      <AdminTabs />
      <section className="card flex flex-wrap gap-2 p-4" aria-label="Filter events">
        <input
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void load(kind); }}
          placeholder="Filter by kind: keyword_added, rewrite_accepted…"
          enterKeyHint="search"
          className="field-input max-w-xs"
        />
        <button onClick={() => void load(kind)} className="btn-secondary px-4 py-2 text-sm">Filter</button>
        <button onClick={() => { setKind(""); void load(""); }} className="btn-secondary px-4 py-2 text-sm">Clear</button>
      </section>
      {error ? (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-[var(--color-ember-deep)]">
          <span>{error}</span>
          {!loadedOnce ? <button type="button" onClick={() => { setError(null); void load(kind); }} className="btn-secondary min-h-[44px] px-3 py-1.5 text-xs">Try again</button> : null}
        </p>
      ) : null}
      {!loadedOnce && !error ? (
        <div className="grid gap-5 lg:grid-cols-2" aria-busy="true" aria-label="Loading activity">
          <div className="card h-48 animate-pulse" />
          <div className="card h-48 animate-pulse" />
        </div>
      ) : null}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-5" aria-label="Feedback events">
          <h2 className="font-bold">Feedback events · {eventsTotal}{eventsTotal > events.length ? <span className="text-xs font-normal text-[var(--color-muted)]"> (showing latest {events.length})</span> : null}</h2>
          <ul className="mt-2 max-h-96 space-y-2 overflow-auto text-[13px]">
            {events.map((e) => (
              <li key={e.id} className="rounded-xl bg-[var(--color-paper)] p-2.5">
                <span className="font-semibold">{e.kind}</span>
                {e.key ? <span className="text-[var(--color-muted)]"> · {e.key}</span> : null}
                <span className="block text-xs text-[var(--color-muted)]">
                  {e.email ?? e.user_id} · {e.value} · {e.created_at ? new Date(e.created_at * 1000).toLocaleString() : ""}
                </span>
              </li>
            ))}
            {loadedOnce && events.length === 0 ? <li className="text-xs text-[var(--color-muted)]">No events yet.</li> : null}
          </ul>
        </section>
        <section className="card p-5" aria-label="API requests">
          <h2 className="font-bold">API traffic · {requestsTotal}{requestsTotal > requests.length ? <span className="text-xs font-normal text-[var(--color-muted)]"> (showing latest {requests.length})</span> : null}</h2>
          <ul className="mt-2 max-h-96 space-y-2 overflow-auto text-[13px] tabular-nums">
            {requests.map((r) => (
              <li key={r.id} className="rounded-xl bg-[var(--color-paper)] p-2.5">
                <span className="font-semibold">{r.method}</span> {r.path}
                <span className="block text-xs text-[var(--color-muted)]">
                  {r.status} · {r.ms}ms · {r.email ?? r.user_id} · {r.created_at ? new Date(r.created_at * 1000).toLocaleString() : ""}
                </span>
              </li>
            ))}
            {loadedOnce && requests.length === 0 ? <li className="text-xs text-[var(--color-muted)]">No traffic logged yet.</li> : null}
          </ul>
        </section>
      </div>
    </div>
  );
}
