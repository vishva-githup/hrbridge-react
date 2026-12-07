"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { api, getToken } from "@/lib/api";

/**
 * Footer links that need auth state: Studio + Tracker for everyone,
 * admin links only for admins. Server-rendered footer can't read the
 * token, so this tiny client island fills the gap.
 */
export function FooterNav() {
  const [admin, setAdmin] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setMounted(true);
      if (!getToken()) return;
      api.auth.me().then((u) => setAdmin(Boolean(u.is_admin))).catch(() => undefined);
    });
    return () => cancelAnimationFrame(id);
  }, []);

  if (!mounted || !getToken()) return null;

  return (
    <>
      <Link href="/studio" className="transition-colors hover:text-[var(--color-ink)]">Studio</Link>
      <Link href="/tracker" className="transition-colors hover:text-[var(--color-ink)]">Tracker</Link>
      {admin ? (
        <>
          <Link href="/admin" className="transition-colors hover:text-[var(--color-ink)]">Admin portal</Link>
          <Link href="/settings" className="transition-colors hover:text-[var(--color-ink)]">AI Settings</Link>
        </>
      ) : null}
    </>
  );
}
