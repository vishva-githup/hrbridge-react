"use client";

import { useCallback, useEffect, useState } from "react";

import { AdminTabs } from "@/components/AdminTabs";
import { PageHeader } from "@/components/PageHeader";
import { api, type AdminUser, type User } from "@/lib/api";

export default function AdminUsersPage() {
  const [me, setMe] = useState<User | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [resetLinks, setResetLinks] = useState<Record<string, string>>({});
  const [loadedOnce, setLoadedOnce] = useState(false);

  const load = useCallback(async (query: string) => {
    try {
      const out = await api.admin.users({ q: query || undefined, limit: 50, offset: 0 });
      setUsers(out.users);
      setTotal(out.total);
      setLoadedOnce(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Load failed");
    }
  }, []);

  const loadMore = async () => {
    try {
      const out = await api.admin.users({ q: q || undefined, limit: 50, offset: users.length });
      setUsers((prev) => {
        const seen = new Set(prev.map((u) => u.id));
        return [...prev, ...out.users.filter((u) => !seen.has(u.id))];
      });
      setTotal(out.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Load failed");
    }
  };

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

  const toggle = async (u: AdminUser) => {
    setBusy(u.id);
    setError(null);
    try {
      const out = await api.admin.setAdmin(u.id, !u.is_admin);
      setUsers((current) => current.map((x) => (x.id === u.id ? { ...x, is_admin: out.is_admin } : x)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusy(null);
    }
  };

  const makeResetLink = async (u: AdminUser) => {
    setBusy(u.id);
    setError(null);
    try {
      const out = await api.admin.createResetToken(u.id);
      setResetLinks((prev) => ({ ...prev, [u.id]: `${window.location.origin}/reset-password?token=${out.token}` }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create a reset link");
    } finally {
      setBusy(null);
    }
  };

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
        title={`Users · ${total}`}
        description="Everyone with an account on this workspace."
        accent="ink"
      />
      <AdminTabs />
      <section className="card flex flex-wrap gap-2 p-4" aria-label="Search users">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void load(q); }}
          type="search"
          enterKeyHint="search"
          placeholder="Search name or email…"
          className="field-input max-w-xs"
        />
        <button onClick={() => void load(q)} className="btn-secondary px-4 py-2 text-sm">Search</button>
      </section>
      {error ? (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-[var(--color-ember-deep)]">
          <span>{error}</span>
          {!loadedOnce ? <button type="button" onClick={() => { setError(null); void load(""); }} className="btn-secondary min-h-[44px] px-3 py-1.5 text-xs">Try again</button> : null}
        </p>
      ) : null}
      {!loadedOnce ? (
        <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Loading users">
          <div className="card h-32 animate-pulse" />
          <div className="card h-32 animate-pulse" />
        </div>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        {users.map((u) => (
          <article key={u.id} className="card flex flex-col p-5">
            <p className="flex flex-wrap items-center gap-1.5">
              {u.is_admin ? (
                <span className="chip font-bold" style={{ background: "var(--color-pine-deep)", color: "#fff" }}>admin</span>
              ) : (
                <span className="chip border border-[var(--color-line)] bg-white">user</span>
              )}
              <span className="ml-auto text-xs text-[var(--color-muted)]">
                {u.last_seen ? `active ${new Date(u.last_seen * 1000).toLocaleDateString()}` : "never seen"}
              </span>
            </p>
            <h2 className="mt-1 truncate font-bold">{u.name || "Unnamed"}</h2>
            <p className="truncate text-xs text-[var(--color-muted)]">{u.email}</p>
            <p className="mt-1 text-xs tabular-nums text-[var(--color-muted)]">
              {u.resumes} resumes · {u.posts} stories
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={() => void toggle(u)}
                disabled={busy === u.id || (me !== null && u.id === me.id)}
                title={me !== null && u.id === me.id ? "You cannot change your own access" : undefined}
                className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50"
              >
                {busy === u.id ? "…" : u.is_admin ? "Remove admin" : "Make admin"}
              </button>
              <button
                onClick={() => void makeResetLink(u)}
                disabled={busy === u.id}
                className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-50"
              >
                Password reset link
              </button>
            </div>
            {resetLinks[u.id] ? (
              <p className="mt-2 break-all text-xs text-[var(--color-muted)]">
                Give this private link to the user (valid 1 hour):{" "}
                <a href={resetLinks[u.id]} className="font-semibold underline underline-offset-2">{resetLinks[u.id]}</a>
              </p>
            ) : null}
          </article>
        ))}
      </div>
      {loadedOnce && users.length === 0 ? <p className="text-sm text-[var(--color-muted)]">No users match.</p> : null}
      {loadedOnce && users.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs text-[var(--color-muted)]">Showing {users.length} of {total}</p>
          {users.length < total ? (
            <button type="button" onClick={() => void loadMore()} className="btn-secondary min-h-[44px] px-4 py-2 text-sm">Load more users</button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
