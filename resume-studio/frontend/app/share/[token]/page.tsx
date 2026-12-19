"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";

import { api, type Resume } from "@/lib/api";

/** Public share view: renders a snapshot snapshot without editing. */
export default function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [data, setData] = useState<{ resume: Resume; format_id: string; theme_id: string; views: number; html?: string; protected?: boolean } | null>(null);
  const [html, setHtml] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const shared = await api.sharedGet(token);
        if (!active) return;
        setData(shared);
        // Server-rendered HTML arrives with the snapshot: public recipients
        // must never need an authenticated render call of their own.
        if (shared.html) {
          setHtml(shared.html);
        } else {
          setError("This share could not be rendered. Ask the sender for a new link.");
        }
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : "Share link not found";
        // The backend answers a wrong/missing password with the same 404
        // shape; its detail names the password case, which gets a prompt.
        if (/wrong password/i.test(msg)) setNeedsPassword(true);
        else setError(msg);
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);

  const unlock = async () => {
    if (unlockBusy) return;
    setUnlockBusy(true);
    setUnlockError(null);
    try {
      let shared;
      try {
        shared = await api.sharedUnlock(token, password);
      } catch {
        shared = await api.sharedGet(token, password);
      }
      if (!shared.html) throw new Error("This share could not be rendered. Try again or ask the sender for a new link.");
      setData(shared);
      setHtml(shared.html);
      setNeedsPassword(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not unlock this link";
      setUnlockError(/wrong password/i.test(msg) ? "Wrong password. Try again." : msg);
    } finally {
      setUnlockBusy(false);
    }
  };

  if (needsPassword) {
    return (
      <div className="card mx-auto max-w-md space-y-3 p-6">
        <p className="font-semibold">This resume is password-protected.</p>
        <p className="text-sm text-[var(--color-muted)]">Enter the password the sender set for this link to view it.</p>
        <form onSubmit={(e) => { e.preventDefault(); void unlock(); }} className="space-y-3">
          <label className="block">
            <span className="text-xs font-semibold text-[var(--color-muted)]">Share password</span>
            <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="current-password" className="field-input mt-1" />
          </label>
          {unlockError ? <p role="alert" className="text-xs text-[var(--color-ember-deep)]">{unlockError}</p> : null}
          <button type="submit" disabled={unlockBusy || !password} className="btn-primary min-h-[44px] w-full px-5 py-2.5 text-sm disabled:opacity-50">
            {unlockBusy ? "Unlocking…" : "Unlock resume"}
          </button>
        </form>
        <Link href="/" className="inline-block text-xs font-semibold underline underline-offset-2">Make your own resume instead</Link>
      </div>
    );
  }

  if (error) {
    return (
      <div className="card space-y-3 p-6">
        <p className="font-semibold">This share link didn&apos;t open.</p>
        <p className="text-sm text-[var(--color-muted)]">{error}</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/" className="btn-primary inline-block px-5 py-2.5 text-sm">Make your own resume</Link>
          <Link href="/dashboard" className="btn-secondary inline-block px-5 py-2.5 text-sm">Open library</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center gap-3">
        <p className="chip" style={{ background: "var(--color-pine-deep)", color: "#fff" }}>HRBridge shared resume {data ? `· ${data.views} views` : ""}</p>
        <Link href="/" className="btn-secondary ml-auto px-4 py-2 text-sm">Make your own</Link>
        <button onClick={() => window.print()} disabled={!html} className="btn-secondary px-4 py-2 text-sm disabled:opacity-50">Print / PDF</button>
      </div>
      <section className="card overflow-hidden">
        <div className="bg-white p-5 sm:p-10">
          {html ? <div dangerouslySetInnerHTML={{ __html: html }} /> : <div className="h-96 animate-pulse rounded-xl bg-neutral-100" />}
        </div>
      </section>
    </div>
  );
}
