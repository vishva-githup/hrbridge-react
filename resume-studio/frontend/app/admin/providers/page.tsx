"use client";

import { useEffect, useState } from "react";

import { AdminTabs } from "@/components/AdminTabs";
import { PageHeader } from "@/components/PageHeader";
import { api, type AdminProvider, type User } from "@/lib/api";
import { Icon } from "@/components/Icon";

export default function AdminProvidersPage() {
  const [me, setMe] = useState<User | null>(null);
  const [providers, setProviders] = useState<AdminProvider[]>([]);
  const [drafts, setDrafts] = useState<Record<string, { api_key: string; model: string; base_url: string; enabled: boolean }>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [tick, setTick] = useState(0);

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
        return api.admin.providers().then((r) => {
          if (!active) return;
          setProviders(r.providers);
          const d: Record<string, { api_key: string; model: string; base_url: string; enabled: boolean }> = {};
          for (const p of r.providers) d[p.provider] = { api_key: "", model: p.model, base_url: p.base_url, enabled: p.enabled };
          setDrafts(d);
          setLoadedOnce(true);
          setError(null);
        });
      })
      .catch((err: unknown) => active && setError(err instanceof Error ? err.message : "Load failed"));
    return () => {
      active = false;
    };
  }, [tick]);

  const save = async (provider: string, clearKey = false) => {
    const d = drafts[provider];
    if (!d || saving[provider]) return;
    if (clearKey && !window.confirm(`Clear the stored API key for ${provider}? Users will fall back to built-in rules until a new key is saved.`)) return;
    setSaving((s) => ({ ...s, [provider]: true }));
    setError(null);
    setSaved(null);
    try {
      const out = await api.admin.updateProvider(provider, {
        api_key: clearKey ? null : d.api_key === "" ? undefined : d.api_key,
        model: d.model,
        base_url: d.base_url,
        enabled: d.enabled,
      });
      setProviders((current) => current.map((p) => (p.provider === provider ? out : p)));
      setDrafts((current) => ({ ...current, [provider]: { ...d, api_key: "" } }));
      setSaved(provider);
      setTimeout(() => setSaved(null), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving((s) => ({ ...s, [provider]: false }));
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
        title="AI providers"
        description="Server-held keys. Users never see them. A blank key field keeps the stored key; untick enabled to fall every user back to built-in rules for that provider."
        accent="ink"
      />
      <AdminTabs />
      {error ? (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-[var(--color-ember-deep)]">
          <span>{error}</span>
          {!loadedOnce ? <button type="button" onClick={() => { setError(null); setTick((t) => t + 1); }} className="btn-secondary min-h-[44px] px-3 py-1.5 text-xs">Try again</button> : null}
        </p>
      ) : null}
      {saved ? <p role="status" className="text-sm font-semibold text-[var(--color-pine-deep)]"><Icon name="check" /> {saved} saved.</p> : null}
      {!loadedOnce && !error ? (
        <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Loading providers">
          <div className="card h-48 animate-pulse" />
          <div className="card h-48 animate-pulse" />
        </div>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        {providers.map((p) => {
          const d = drafts[p.provider] ?? { api_key: "", model: "", base_url: "", enabled: false };
          return (
            <section key={p.provider} className="card space-y-3 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-bold">{p.provider}</h2>
                <span className="chip" style={p.enabled ? { background: "var(--color-pine)", color: "#fff" } : { background: "#fff", color: "var(--color-muted)" }}>
                  {p.enabled ? "enabled" : "disabled"}
                </span>
                {p.configured ? (
                  <span className="chip font-mono" style={{ background: "var(--color-pine-deep)", color: "#fff" }}>{p.key_hint || "key set"}</span>
                ) : (
                  <span className="chip" style={{ background: "var(--color-ember)", color: "#fff" }}>no key</span>
                )}
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={d.enabled}
                  onChange={(e) => setDrafts({ ...drafts, [p.provider]: { ...d, enabled: e.target.checked } })}
                />
                Enabled for all users
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-[var(--color-muted)]">API key (blank keeps stored)</span>
                <input
                  type="password" value={d.api_key} autoComplete="off"
                  onChange={(e) => setDrafts({ ...drafts, [p.provider]: { ...d, api_key: e.target.value } })}
                  placeholder={p.configured ? "•••• (type to replace)" : "paste key"}
                  className="field-input mt-1"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-semibold text-[var(--color-muted)]">Model</span>
                  <input
                    value={d.model} autoComplete="off"
                    onChange={(e) => setDrafts({ ...drafts, [p.provider]: { ...d, model: e.target.value } })}
                    placeholder="default"
                    className="field-input mt-1"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[var(--color-muted)]">Base URL</span>
                  <input
                    value={d.base_url} autoComplete="off"
                    onChange={(e) => setDrafts({ ...drafts, [p.provider]: { ...d, base_url: e.target.value } })}
                    placeholder="default"
                    className="field-input mt-1"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => void save(p.provider)} disabled={Boolean(saving[p.provider])} className="btn-primary px-4 py-2 text-sm disabled:opacity-50">{saving[p.provider] ? "Saving…" : `Save ${p.provider}`}</button>
                {p.configured ? (
                  <button onClick={() => void save(p.provider, true)} disabled={Boolean(saving[p.provider])} className="btn-secondary px-4 py-2 text-sm text-[var(--color-ember-deep)] disabled:opacity-50">Clear stored key</button>
                ) : null}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
