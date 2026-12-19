"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { api, saveAISettings, selectedAIProvider, setToken, type AIProvider, type User } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/PageHeader";

/**
 * Settings: your account first (email + password, self-service), then the
 * workspace AI choice. API keys live on the server, managed by the
 * workspace admin — this page never sees, asks for, or stores a key.
 */
export default function SettingsPage() {
  const router = useRouter();
  const [me, setMe] = useState<User | null>(null);
  const [failed, setFailed] = useState(false);
  const [providers, setProviders] = useState<AIProvider[]>([]);
  const [providersError, setProvidersError] = useState<string | null>(null);
  const [provider, setProvider] = useState(() => {
    if (typeof window === "undefined") return "auto";
    return selectedAIProvider();
  });
  const [saved, setSaved] = useState(false);

  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailMsg, setEmailMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const [currentPw, setCurrentPw] = useState("");
  const [nextPw, setNextPw] = useState("");
  const [nextPw2, setNextPw2] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const [newName, setNewName] = useState("");
  const [nameBusy, setNameBusy] = useState(false);
  const [nameMsg, setNameMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const [deletePw, setDeletePw] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteMsg, setDeleteMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const submitName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setNameMsg({ kind: "err", text: "Enter a name first. Spaces alone are not a name." });
      return;
    }
    setNameBusy(true);
    setNameMsg(null);
    try {
      const out = await api.auth.changeName(newName.trim());
      setMe((m) => (m ? { ...m, name: out.name } : m));
      setNewName("");
      setNameMsg({ kind: "ok", text: "Name updated." });
      window.dispatchEvent(new Event("hrbridge:user-changed"));
    } catch (err) {
      setNameMsg({ kind: "err", text: err instanceof Error ? err.message : "Could not change name." });
    } finally {
      setNameBusy(false);
    }
  };

  const loadProviders = async () => {
    try {
      const r = await api.providers();
      setProviders(r.providers);
      setProvidersError(null);
      // A stored provider that no longer exists must not ride along hidden:
      // the select would show one thing while Save persists another.
      setProvider((prev) => (prev === "auto" || r.providers.some((p) => p.id === prev) ? prev : "auto"));
    } catch (err) {
      setProvidersError(err instanceof Error ? err.message : "Workspace providers could not be loaded.");
    }
  };

  useEffect(() => {
    let active = true;
    void api.auth.me()
      .then((u) => {
        if (!active) return;
        setMe(u);
        // Providers are optional garnish on this page: their failure shows
        // inline in the Workspace AI section, never as a sign-in dead end.
        if (u.is_admin) void loadProviders();
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);

  const active = providers.find((p) => p.id === provider);

  const save = () => {
    saveAISettings({ provider, model: "" });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const submitEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailBusy(true);
    setEmailMsg(null);
    try {
      const out = await api.auth.changeEmail(newEmail.trim(), emailPassword);
      setMe((m) => (m ? { ...m, email: out.email } : m));
      setNewEmail("");
      setEmailPassword("");
      setEmailMsg({ kind: "ok", text: `Email changed to ${out.email}. Use it next time you sign in.` });
      window.dispatchEvent(new Event("hrbridge:user-changed"));
    } catch (err) {
      setEmailMsg({ kind: "err", text: err instanceof Error ? err.message : "Could not change email." });
    } finally {
      setEmailBusy(false);
    }
  };

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nextPw !== nextPw2) {
      setPwMsg({ kind: "err", text: "The two new passwords do not match." });
      return;
    }
    setPwBusy(true);
    setPwMsg(null);
    try {
      await api.auth.changePassword(currentPw, nextPw);
      setPwMsg({ kind: "ok", text: "Password changed. Signing you out everywhere. Sign in again." });
      setCurrentPw("");
      setNextPw("");
      setNextPw2("");
      setTimeout(() => {
        setToken("");
        router.push("/login?next=/settings");
      }, 1500);
    } catch (err) {
      setPwMsg({ kind: "err", text: err instanceof Error ? err.message : "Could not change password." });
      setPwBusy(false);
    }
  };

  const submitDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletePw) {
      setDeleteMsg({ kind: "err", text: "Enter your password to confirm deletion." });
      return;
    }
    setDeleteBusy(true);
    setDeleteMsg(null);
    try {
      await api.auth.deleteAccount(deletePw);
      setToken("");
      router.replace("/");
    } catch (err) {
      setDeleteMsg({ kind: "err", text: err instanceof Error ? err.message : "Could not delete the account. Nothing was changed." });
      setDeleteBusy(false);
    }
  };

  if (failed) {
    return (
      <div className="mx-auto max-w-xl space-y-5">
        <div className="card space-y-2 p-6 text-center" role="alert">
          <p className="font-bold">Sign in to manage settings</p>
          <p className="text-sm text-[var(--color-muted)]">Your account, your keys to change.</p>
          <Link href="/login?next=/settings" className="btn-primary mt-2 inline-block px-5 py-2.5 text-sm">Sign in</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader
        eyebrow="Workspace"
        title="Settings"
        description="Your account first, the workspace assistant second. Nothing secret ever touches this browser."
        accent="pine"
      />

      <section className="card p-5 sm:p-6" aria-label="Your account">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Your account</h2>
          {me?.is_admin ? (
            <span className="chip" style={{ background: "var(--color-ember)", color: "#fff" }}>Admin</span>
          ) : null}
        </div>
        <p className="mt-1 text-sm">Signed in as <strong>{me?.name ?? me?.email ?? "…"}</strong>{me?.name ? <span className="text-[var(--color-muted)]"> · {me.email}</span> : null}</p>

        <div className="mt-5 grid gap-x-8 gap-y-6 md:grid-cols-2">
        <form onSubmit={(e) => void submitName(e)} className="space-y-2">
          <h3 className="font-[family-name:var(--font-display)] text-lg font-bold">Display name</h3>
          <span aria-hidden="true" className="block h-[3px] w-10 rounded-full" style={{ background: "var(--color-pine)" }} />
          <label className="block">
            <span className="text-xs font-semibold text-[var(--color-muted)]">Name shown across the studio</span>
            <input value={newName} onChange={(e) => setNewName(e.target.value)} type="text" required maxLength={120} autoComplete="name" placeholder={me?.name ?? ""} className="field-input mt-1" />
          </label>
          <button type="submit" disabled={nameBusy} className="btn-primary px-4 py-2 text-sm disabled:opacity-50">
            {nameBusy ? "Changing…" : "Change name"}
          </button>
          {nameMsg ? <p role={nameMsg.kind === "err" ? "alert" : "status"} className={`text-sm ${nameMsg.kind === "err" ? "text-[var(--color-ember-deep)]" : "font-semibold text-[var(--color-pine-deep)]"}`}>{nameMsg.kind === "err" ? null : <Icon name="check" />}{nameMsg.text}</p> : null}
        </form>

        <form onSubmit={(e) => void submitEmail(e)} className="space-y-2 border-t border-[var(--color-line)] pt-5 md:border-t-0 md:pt-0">
          <h3 className="font-[family-name:var(--font-display)] text-lg font-bold">Change email</h3>
          <span aria-hidden="true" className="block h-[3px] w-10 rounded-full" style={{ background: "var(--color-pine)" }} />
          <label className="block">
            <span className="text-xs font-semibold text-[var(--color-muted)]">New email</span>
            <input value={newEmail} onChange={(e) => setNewEmail(e.target.value)} type="email" required autoComplete="email" className="field-input mt-1" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-[var(--color-muted)]">Current password (to confirm it&apos;s you)</span>
            <input value={emailPassword} onChange={(e) => setEmailPassword(e.target.value)} type="password" required autoComplete="current-password" className="field-input mt-1" />
          </label>
          <button type="submit" disabled={emailBusy} className="btn-primary px-4 py-2 text-sm disabled:opacity-50">
            {emailBusy ? "Changing…" : "Change email"}
          </button>
          {emailMsg ? <p role={emailMsg.kind === "err" ? "alert" : "status"} className={`text-sm ${emailMsg.kind === "err" ? "text-[var(--color-ember-deep)]" : "font-semibold text-[var(--color-pine-deep)]"}`}>{emailMsg.kind === "err" ? null : <Icon name="check" />}{emailMsg.text}</p> : null}
        </form>

        <form onSubmit={(e) => void submitPassword(e)} className="space-y-2 border-t border-[var(--color-line)] pt-5 md:col-span-2">
          <h3 className="font-[family-name:var(--font-display)] text-lg font-bold">Change password</h3>
          <span aria-hidden="true" className="block h-[3px] w-10 rounded-full" style={{ background: "var(--color-pine)" }} />
          <div className="grid gap-x-8 gap-y-2 md:grid-cols-2">
          <label className="block">
            <span className="text-xs font-semibold text-[var(--color-muted)]">Current password</span>
            <input value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} type="password" required autoComplete="current-password" className="field-input mt-1" />
          </label>
          <div className="grid gap-2 sm:grid-cols-2 md:col-span-1">
            <label className="block">
              <span className="text-xs font-semibold text-[var(--color-muted)]">New password (8+ characters)</span>
              <input value={nextPw} onChange={(e) => setNextPw(e.target.value)} type="password" required minLength={8} autoComplete="new-password" className="field-input mt-1" />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--color-muted)]">Repeat new password</span>
              <input value={nextPw2} onChange={(e) => setNextPw2(e.target.value)} type="password" required minLength={8} autoComplete="new-password" className="field-input mt-1" />
            </label>
          </div>
          </div>
          <button type="submit" disabled={pwBusy} className="btn-primary px-4 py-2 text-sm disabled:opacity-50">
            {pwBusy ? "Changing…" : "Change password"}
          </button>
          {pwMsg ? <p role={pwMsg.kind === "err" ? "alert" : "status"} className={`text-sm ${pwMsg.kind === "err" ? "text-[var(--color-ember-deep)]" : "font-semibold text-[var(--color-pine-deep)]"}`}>{pwMsg.kind === "err" ? null : <Icon name="check" />}{pwMsg.text}</p> : null}
        </form>
        </div>
      </section>

      <section className="card space-y-3 p-5 sm:p-6" aria-label="Delete account">
        <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[var(--color-ember-deep)]">Delete account</h2>
        <p className="text-sm leading-relaxed text-[var(--color-muted)]">
          Permanently deletes your account and every resume saved to it on our servers, plus your profile, career graph,
          and community stories. This cannot be undone. Resume copies stored only on this device stay on this device;
          remove them from the Dashboard if you want them gone too.
        </p>
        {!confirmDelete ? (
          <button type="button" onClick={() => setConfirmDelete(true)} className="btn-secondary min-h-[44px] px-4 py-2 text-sm text-[var(--color-ember-deep)]">
            Delete my account…
          </button>
        ) : (
          <form onSubmit={(e) => void submitDeleteAccount(e)} className="space-y-3 rounded-xl border-2 border-[var(--color-ember)] p-4">
            <p className="text-sm font-semibold" role="alert">Are you sure? Enter your password to erase the account for {me?.email ?? "this account"}.</p>
            <label className="block max-w-sm">
              <span className="text-xs font-semibold text-[var(--color-muted)]">Current password</span>
              <input value={deletePw} onChange={(e) => setDeletePw(e.target.value)} type="password" required autoComplete="current-password" className="field-input mt-1" />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={deleteBusy || !deletePw} className="btn-primary min-h-[44px] bg-[var(--color-ember)] px-4 py-2 text-sm disabled:opacity-50">
                {deleteBusy ? "Deleting…" : "Delete account permanently"}
              </button>
              <button type="button" onClick={() => { setConfirmDelete(false); setDeletePw(""); setDeleteMsg(null); }} disabled={deleteBusy} className="btn-secondary min-h-[44px] px-4 py-2 text-sm">Keep my account</button>
            </div>
            {deleteMsg ? <p role={deleteMsg.kind === "err" ? "alert" : "status"} className={`text-sm ${deleteMsg.kind === "err" ? "text-[var(--color-ember-deep)]" : "font-semibold text-[var(--color-pine-deep)]"}`}>{deleteMsg.text}</p> : null}
          </form>
        )}
      </section>

      {me?.is_admin ? (
        <section className="card space-y-3 p-5" aria-label="Workspace AI">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Workspace AI</h2>
          {providersError ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] px-3 py-2 text-xs text-[var(--color-ember-deep)]">
              <span>Provider list unavailable: {providersError}</span>
              <button type="button" onClick={() => void loadProviders()} className="btn-secondary min-h-[44px] shrink-0 px-3 py-1.5 text-xs">Try again</button>
            </div>
          ) : null}
          <label className="block">
            <span className="text-xs font-semibold text-[var(--color-muted)]">Assistant</span>
            <select value={provider} onChange={(e) => setProvider(e.target.value)} className="field-input mt-1">
              {providers.some((p) => p.id === "auto") ? null : (
                <option value="auto">Automatic (workspace default)</option>
              )}
              {providers.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </label>
          {active && active.id !== "none" ? (
            <p className="text-xs text-[var(--color-muted)]">
              Served by the workspace key for {active.label}
              {active.default_model ? ` · model ${active.default_model}` : ""}.{" "}
            <Link href="/admin" className="font-semibold underline underline-offset-2">Manage keys in the admin portal</Link>.
            </p>
          ) : (
            <p className="text-sm text-[var(--color-muted)]">Built-in rules rewrite bullets, draft summaries, and rank fixes with zero network calls and zero keys.</p>
          )}
          <div className="flex gap-2">
            <button onClick={save} className="btn-primary px-5 py-2.5 text-sm">Save preference</button>
            <Link href="/editor" className="btn-secondary px-5 py-2.5 text-sm">Back to editor</Link>
          </div>
          {saved ? <p className="text-sm font-semibold text-[var(--color-pine-deep)]"><Icon name="check" /> Saved. The copilot will use it on the next ask.</p> : null}
        </section>
      ) : null}
    </div>
  );
}
