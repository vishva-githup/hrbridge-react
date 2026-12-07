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

  const load = useCallback(async (k: string) => {
    const [e, r] = await Promise.all([
      api.admin.events({ kind: k || undefined, limit: 60 }),
      api.admin.requests({ limit: 60 }),
    ]);
    setEvents(e.events);
    setRequests(r.requests);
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
        return load("").catch((err: unknown) => active && setError(err instanceof Error ? err.message : "Load failed"));
      })
      .catch((err: unknown) => active && setError(err instanceof Error ? err.message : "Load failed"));
    return () => {
      active = false;
    };
  }, [load]);

  if (error || (me && !me.is_admin)) {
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
          onKeyDown={(e) => { if (e.key === "Enter") void load(kind).catch(() => undefined); }}
          placeholder="Filter by kind: keyword_added, rewrite_accepted…"
          enterKeyHint="search"
          className="field-input max-w-xs"
        />
        <button onClick={() => void load(kind).catch(() => undefined)} className="btn-secondary px-4 py-2 text-sm">Filter</button>
        <button onClick={() => { setKind(""); void load("").catch(() => undefined); }} className="btn-secondary px-4 py-2 text-sm">Clear</button>
      </section>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-5" aria-label="Feedback events">
          <h2 className="font-bold">Feedback events · {events.length}</h2>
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
            {events.length === 0 ? <li className="text-xs text-[var(--color-muted)]">No events yet.</li> : null}
          </ul>
        </section>
        <section className="card p-5" aria-label="API requests">
          <h2 className="font-bold">API traffic · {requests.length}</h2>
          <ul className="mt-2 max-h-96 space-y-2 overflow-auto text-[13px] tabular-nums">
            {requests.map((r) => (
              <li key={r.id} className="rounded-xl bg-[var(--color-paper)] p-2.5">
                <span className="font-semibold">{r.method}</span> {r.path}
                <span className="block text-xs text-[var(--color-muted)]">
                  {r.status} · {r.ms}ms · {r.email ?? r.user_id} · {r.created_at ? new Date(r.created_at * 1000).toLocaleString() : ""}
                </span>
              </li>
            ))}
            {requests.length === 0 ? <li className="text-xs text-[var(--color-muted)]">No traffic logged yet.</li> : null}
          </ul>
        </section>
      </div>
    </div>
  );
}
