"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { api, getToken, loadLocal, setToken } from "@/lib/api";
import { hasResumeContent } from "@/lib/sample";
import { Icon } from "@/components/Icon";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const rawNext = params.get("next") || "/dashboard";
  // Internal paths only — never let ?next= bounce to an external site.
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Already signed in? Don't show a form that can only loop — go where you meant to.
  // The token is verified, not just present: a dead token clears and stays put.
  useEffect(() => {
    if (!getToken()) return;
    let active = true;
    void api.auth.me().then(
      () => active && router.replace(next),
      () => active && setToken(""),
    );
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only redirect
  }, []);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.auth.login(email.trim(), password);
      setToken(res.token);
      // Guided entry: an explicit destination always wins. Otherwise blank
      // users (nothing on this device, nothing on the account) start at the
      // intake — about you, the job, then score — instead of an empty shelf.
      if (params.get("next")) {
        router.push(next);
        return;
      }
      if (hasResumeContent(loadLocal().resume)) {
        router.push(next);
        return;
      }
      try {
        const [profile, library] = await Promise.all([api.profile.get(), api.library.list()]);
        const hasServerContent =
          (library?.length ?? 0) > 0 ||
          Boolean(profile && (profile.phone?.trim() || profile.location?.trim() || profile.summary?.trim() ||
            (profile.skills?.length ?? 0) > 0 || (profile.experience?.length ?? 0) > 0));
        router.push(hasServerContent ? next : "/dashboard#start");
      } catch {
        router.push("/dashboard#start");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-5">
      <div>
        <p className="chip" style={{ background: "var(--color-pine-deep)", color: "#fff" }}>HRBridge account</p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight sm:text-3xl">Welcome back</h1>
        <p className="mt-1 text-sm text-[var(--color-muted)]">Sign in to open every resume you saved. One per job, on any device.</p>
      </div>
      {params.get("fresh") ? (
        <p className="rounded-2xl border-2 border-[var(--color-pine)] bg-white px-4 py-3 text-sm text-[var(--color-pine-deep)]">Account created. Sign in to continue.</p>
      ) : null}
      {error ? (
        <div role="alert" className="rounded-2xl border-2 border-[var(--color-ember)] bg-white px-4 py-3 text-sm text-[var(--color-ember-deep)]">{error}</div>
      ) : null}
      <form
        className="card space-y-3 p-5 sm:p-6"
        aria-label="Sign in form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && email.trim() && password) void submit();
        }}
      >
        <div>
          <label htmlFor="login-email" className="text-xs font-semibold text-[var(--color-muted)]">Email</label>
          <input
            id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com" autoComplete="email" autoCapitalize="none" autoCorrect="off" enterKeyHint="next" className="field-input mt-1"
          />
        </div>
        <div>
          <label htmlFor="login-password" className="text-xs font-semibold text-[var(--color-muted)]">Password</label>
          <input
            id="login-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••" autoComplete="current-password" enterKeyHint="go" className="field-input mt-1"
          />
        </div>
        <button type="submit" disabled={busy || !email.trim() || !password} className="btn-primary w-full px-6 py-3 text-sm">
          {busy ? "Signing in…" : <>Sign in <Icon name="arrow_forward" /></>}
        </button>
        <p className="text-center text-sm text-[var(--color-muted)]">
          No account yet? <Link href="/signup" className="font-semibold underline underline-offset-2">Create one</Link>
        </p>
      </form>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
