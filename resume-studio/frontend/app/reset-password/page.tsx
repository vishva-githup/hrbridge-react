"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { api } from "@/lib/api";
import { Icon } from "@/components/Icon";

function ResetForm() {
  const params = useSearchParams();
  const [token, setToken] = useState(() => params.get("token") || "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (password.length < 8) {
      setError("Passwords need at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.auth.resetPassword(token.trim(), password);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-5">
      <div>
        <p className="chip" style={{ background: "var(--color-pine-deep)", color: "#fff" }}>HRBridge account</p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight sm:text-3xl">Set a new password</h1>
        <p className="mt-1 text-sm text-[var(--color-muted)]">Reset links are issued by the site administrator, work once, and expire after one hour.</p>
      </div>
      {done ? (
        <div className="card space-y-3 p-5 text-center sm:p-6" role="status">
          <p className="font-semibold">Password updated. All old sign-ins were signed out.</p>
          <Link href="/login" className="btn-primary inline-flex min-h-[44px] px-5 py-2.5 text-sm">Sign in <Icon name="arrow_forward" /></Link>
        </div>
      ) : (
        <>
          {error ? (
            <div role="alert" className="rounded-2xl border-2 border-[var(--color-ember)] bg-white px-4 py-3 text-sm text-[var(--color-ember-deep)]">{error}</div>
          ) : null}
          <form
            className="card space-y-3 p-5 sm:p-6"
            aria-label="Reset password form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy && token.trim() && password) void submit();
            }}
          >
            <div>
              <label htmlFor="reset-token" className="text-xs font-semibold text-[var(--color-muted)]">Reset link code</label>
              <input
                id="reset-token" type="text" value={token} onChange={(e) => setToken(e.target.value)}
                placeholder="Paste the code from your reset link" autoComplete="off" enterKeyHint="next" className="field-input mt-1"
              />
            </div>
            <div>
              <label htmlFor="reset-password" className="text-xs font-semibold text-[var(--color-muted)]">New password</label>
              <input
                id="reset-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters" autoComplete="new-password" enterKeyHint="next" className="field-input mt-1"
              />
            </div>
            <div>
              <label htmlFor="reset-confirm" className="text-xs font-semibold text-[var(--color-muted)]">Confirm new password</label>
              <input
                id="reset-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)}
                placeholder="Type it again" autoComplete="new-password" enterKeyHint="go" className="field-input mt-1"
              />
            </div>
            <button type="submit" disabled={busy || !token.trim() || !password} className="btn-primary w-full px-6 py-3 text-sm">
              {busy ? "Updating…" : "Set new password"}
            </button>
            <p className="text-center text-sm text-[var(--color-muted)]">
              No reset link? Ask the site administrator for one, then <Link href="/login" className="font-semibold underline underline-offset-2">sign in</Link> once it arrives.
            </p>
          </form>
        </>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
