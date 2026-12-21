"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { api, bindWorkspaceToUser, getToken, loadLocal, setToken } from "@/lib/api";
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
      // Only a dead token clears. A transient network failure proves
      // nothing: keep the session and head to the destination, whose own
      // gate applies the same rule.
      (err: unknown) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : "";
        if (/sign in|unauthorized|401|403/i.test(msg)) setToken("");
        else router.replace(next);
      },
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
      if (!setToken(res.token) || !getToken()) {
        setError("Your browser is blocking saved sign-in storage (private mode?). Allow storage for this site, then sign in again. Your account was not changed.");
        return;
      }
      const bound = bindWorkspaceToUser(res.user.id);
      if (!bound.ok) {
        setError(bound.error ?? "Signed in, but this browser workspace could not be bound to your account.");
        return;
      }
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
      const settled = await Promise.allSettled([api.profile.get(), api.library.list()]);
      const profile = settled[0].status === "fulfilled" ? settled[0].value : null;
      const library = settled[1].status === "fulfilled" ? settled[1].value : [];
      const uncertain = settled.some((s) => s.status === "rejected");
      const hasServerContent =
        (library?.length ?? 0) > 0 ||
        Boolean(profile && (profile.phone?.trim() || profile.location?.trim() || profile.summary?.trim() ||
          (profile.skills?.length ?? 0) > 0 || (profile.experience?.length ?? 0) > 0));
      // A failed probe proves nothing about emptiness: uncertain users land
      // on the dashboard, never intake as if brand new.
      router.push(hasServerContent || uncertain ? next : "/upload");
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
          No account yet? <Link href={params.get("next") ? `/signup?next=${encodeURIComponent(next)}` : "/signup"} className="font-semibold underline underline-offset-2">Create one</Link>
        </p>
        <p className="text-center text-xs leading-relaxed text-[var(--color-muted)]">
          Forgot your password? Ask the site administrator for a reset link, then <Link href="/reset-password" className="font-semibold underline underline-offset-2">set a new password here</Link>.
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
