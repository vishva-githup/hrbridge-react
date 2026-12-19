"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { api, bindWorkspaceToUser, getToken, loadLocal, setToken } from "@/lib/api";
import { hasResumeContent } from "@/lib/sample";
import { Icon } from "@/components/Icon";

function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const rawNext = params.get("next") || "/dashboard";
  // Internal paths only — never let ?next= bounce to an external site.
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";
  const [name, setName] = useState("");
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
      const res = await api.auth.signup(name.trim(), email.trim(), password);
      // Signup returns a session token: sign the user straight in instead
      // of bouncing them through the login form they just filled.
      if (!setToken(res.token) || !getToken()) {
        setError("Your browser is blocking saved sign-in storage (private mode?). Allow storage for this site, then sign in. Your account was created; sign in with the same email and password.");
        return;
      }
      const bound = bindWorkspaceToUser(res.user.id);
      if (!bound.ok) {
        setError(bound.error ?? "Your account was created, but this browser workspace could not be bound to it.");
        return;
      }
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
      setError(err instanceof Error ? err.message : "Sign up failed");
    } finally {
      setBusy(false);
    }
  };

  const ready = name.trim().length > 0 && email.trim().length > 3 && password.length >= 8;

  return (
    <div className="mx-auto max-w-md space-y-5">
      <div>
        <p className="chip" style={{ background: "var(--color-pine-deep)", color: "#fff" }}>HRBridge account</p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight sm:text-3xl">Save every resume</h1>
        <p className="mt-1 text-sm text-[var(--color-muted)]">
          One account, many resumes you explicitly save. Your password is sent to the server over your connection and stored only as a salted hash.
        </p>
      </div>
      {error ? (
        <div role="alert" className="rounded-2xl border-2 border-[var(--color-ember)] bg-white px-4 py-3 text-sm text-[var(--color-ember-deep)]">{error}</div>
      ) : null}
      <form
        className="card space-y-3 p-5 sm:p-6"
        aria-label="Sign up form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && ready) void submit();
        }}
      >
        <div>
          <label htmlFor="signup-name" className="text-xs font-semibold text-[var(--color-muted)]">Your name</label>
          <input
            id="signup-name" value={name} onChange={(e) => setName(e.target.value)}
            placeholder="Asha Sharma" autoComplete="name" className="field-input mt-1"
          />
        </div>
        <div>
          <label htmlFor="signup-email" className="text-xs font-semibold text-[var(--color-muted)]">Email</label>
          <input
            id="signup-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com" autoComplete="email" autoCapitalize="none" autoCorrect="off" enterKeyHint="next" className="field-input mt-1"
          />
        </div>
        <div>
          <label htmlFor="signup-password" className="text-xs font-semibold text-[var(--color-muted)]">Password <span className="font-normal">(8+ characters)</span></label>
          <input
            id="signup-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••" autoComplete="new-password" enterKeyHint="go" className="field-input mt-1"
          />
        </div>
        <button type="submit" disabled={busy || !ready} className="btn-primary w-full px-6 py-3 text-sm">
          {busy ? "Creating…" : <>Create account <Icon name="arrow_forward" /></>}
        </button>
        <p className="text-center text-sm text-[var(--color-muted)]">
          Already registered? <Link href={params.get("next") ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="font-semibold underline underline-offset-2">Sign in</Link>
        </p>
        <p className="text-center text-xs leading-relaxed text-[var(--color-muted)]">
          Forgot your password? Self-service reset is not available yet. Contact the site administrator for help.
        </p>
      </form>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  );
}
