"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { api, getToken, setToken } from "@/lib/api";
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
      await api.auth.signup(name.trim(), email.trim(), password);
      router.push(`/login?fresh=1&next=${encodeURIComponent(next)}`);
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
          One account, many resumes. A tailored copy per job, reopenable any time. Passwords are salted + hashed; only a token hash ever leaves your browser.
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
          Already registered? <Link href="/login" className="font-semibold underline underline-offset-2">Sign in</Link>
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
